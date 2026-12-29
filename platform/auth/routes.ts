import { randomBytes, randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL, isoUint8Array } from "@simplewebauthn/server/helpers";
import { generateCodeVerifier, generateState } from "arctic";
import { canUse, safeNext, type AppRegistry } from "./apps.ts";
import type { GoogleAuth } from "./google.ts";
import { hostCookie, html, json, redirect, type Req, type Res } from "./http.ts";
import { errorPage, homePage, signInPage } from "./pages.ts";
import { pwaFile } from "./pwa.ts";
import { hashToken as hash, SESSION_COOKIE, SESSION_COOKIE_FULL, userFromCookies } from "./sessions.ts";
import { ConflictError, type Store, type User } from "./store.ts";

export interface Config {
  /** Where the service is served, e.g. https://app.chrispwill.com */
  origin: string;
  /** WebAuthn relying party ID, e.g. chrispwill.com. Changing it invalidates every passkey. */
  rpId: string;
  rpName: string;
}

export interface Deps {
  store: Store;
  google: GoogleAuth;
  apps: AppRegistry;
  config: Config;
  now?: () => number; // ms
  log?: (msg: string, data?: Record<string, unknown>) => void;
}

const SESSION_SECONDS = 30 * 24 * 60 * 60;
const FLOW_SECONDS = 5 * 60;
const OAUTH_COOKIE = "oauth";

const token = () => isoBase64URL.fromBuffer(randomBytes(32));
const nonce = () => randomBytes(16).toString("base64");

export function createApp(deps: Deps) {
  const { store, google, apps, config } = deps;
  const now = deps.now ?? Date.now;
  const nowSeconds = () => Math.floor(now() / 1000);
  const log = deps.log ?? ((msg, data) => console.log(JSON.stringify({ msg, ...data })));

  const currentUser = (req: Req): Promise<User | null> => userFromCookies(store, req.cookies, nowSeconds());

  async function startSession(userId: string): Promise<string> {
    const raw = token();
    await store.putSession(hash(raw), { userId, expiresAt: nowSeconds() + SESSION_SECONDS });
    return hostCookie(SESSION_COOKIE, raw, { maxAge: SESSION_SECONDS });
  }

  function parseJson<T>(req: Req): T | null {
    try {
      return JSON.parse(req.body ?? "") as T;
    } catch {
      return null;
    }
  }

  function page(status: number, render: (n: string) => string, cookies: string[] = []) {
    const n = nonce();
    return html(status, render(n), n, cookies);
  }

  // ---- Google ---------------------------------------------------------------

  async function googleStart(req: Req): Promise<Res> {
    const state = generateState();
    const codeVerifier = generateCodeVerifier();
    await store.putFlow(state, {
      kind: "google",
      codeVerifier,
      next: safeNext(req.query.next, config.origin)?.path,
      expiresAt: nowSeconds() + FLOW_SECONDS,
    });
    const url = await google.authorizationUrl(state, codeVerifier);
    // Binds the round trip to this browser, so nobody can finish a sign-in they started elsewhere.
    return redirect(url, [hostCookie(OAUTH_COOKIE, state, { maxAge: FLOW_SECONDS })]);
  }

  async function googleCallback(req: Req): Promise<Res> {
    const clearOauth = hostCookie(OAUTH_COOKIE, "", { maxAge: 0 });
    const { state, code, error } = req.query;
    if (error) return page(400, (n) => errorPage(n, "Google sign-in was cancelled."), [clearOauth]);
    if (!state || !code || req.cookies[`__Host-${OAUTH_COOKIE}`] !== state) {
      return page(400, (n) => errorPage(n, "That sign-in link has expired. Please try again."), [clearOauth]);
    }
    const flow = await store.takeFlow(state);
    if (!flow || flow.kind !== "google" || !flow.codeVerifier || flow.expiresAt <= nowSeconds()) {
      return page(400, (n) => errorPage(n, "That sign-in link has expired. Please try again."), [clearOauth]);
    }

    let identity;
    try {
      identity = await google.exchange(code, flow.codeVerifier);
    } catch (e) {
      log("google exchange failed", { error: String(e) });
      return page(400, (n) => errorPage(n, "Google sign-in failed. Please try again."), [clearOauth]);
    }

    let user = await store.getUserByGoogleSub(identity.sub);
    if (!user) {
      // First Google sign-in: the email must be verified and on the invite list.
      const invited = identity.emailVerified ? await store.getUserByEmail(identity.email) : null;
      if (!invited || invited.googleSub) {
        log("google sign-in refused", { reason: invited ? "already linked" : "not invited" });
        return page(403, (n) => errorPage(n, "This Google account hasn't been invited."), [clearOauth]);
      }
      try {
        await store.linkGoogle(invited.userId, identity.sub);
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        return page(409, (n) => errorPage(n, "This account is already linked to another Google account."), [clearOauth]);
      }
      user = invited;
    }
    log("signed in", { userId: user.userId, method: "google" });
    return redirect(flow.next ?? "/", [clearOauth, await startSession(user.userId)]);
  }

  // ---- Passkeys -------------------------------------------------------------

  async function passkeyLoginOptions(): Promise<Res> {
    const options = await generateAuthenticationOptions({ rpID: config.rpId, userVerification: "required" });
    const flowId = token();
    await store.putFlow(flowId, {
      kind: "passkey-login",
      challenge: options.challenge,
      expiresAt: nowSeconds() + FLOW_SECONDS,
    });
    return json(200, { flowId, options });
  }

  async function passkeyLoginVerify(req: Req): Promise<Res> {
    const body = parseJson<{ flowId?: string; response?: AuthenticationResponseJSON }>(req);
    if (!body?.flowId || !body.response?.id) return json(400, { error: "bad_request" });
    const flow = await store.takeFlow(body.flowId);
    if (!flow || flow.kind !== "passkey-login" || !flow.challenge || flow.expiresAt <= nowSeconds()) {
      return json(400, { error: "expired" });
    }
    const passkey = await store.getPasskey(body.response.id);
    if (!passkey) return json(401, { error: "unknown_passkey" });

    let result;
    try {
      result = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: flow.challenge,
        expectedOrigin: config.origin,
        expectedRPID: config.rpId,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: isoBase64URL.toBuffer(passkey.publicKey),
          counter: passkey.counter,
          transports: passkey.transports,
        },
      });
    } catch (e) {
      log("passkey sign-in failed", { error: String(e) });
      return json(401, { error: "verification_failed" });
    }
    if (!result.verified) return json(401, { error: "verification_failed" });
    if (result.authenticationInfo.credentialID !== passkey.credentialId) return json(401, { error: "verification_failed" });

    // The response's userHandle, when sent, must name the passkey's owner.
    const handle = body.response.response.userHandle;
    if (handle && isoUint8Array.toUTF8String(isoBase64URL.toBuffer(handle)) !== passkey.userId) {
      return json(401, { error: "verification_failed" });
    }
    const user = await store.getUser(passkey.userId);
    if (!user) return json(401, { error: "unknown_user" });

    await store.recordPasskeyUse(passkey.credentialId, result.authenticationInfo.newCounter, new Date(now()).toISOString());
    log("signed in", { userId: user.userId, method: "passkey" });
    return json(200, { ok: true }, [await startSession(user.userId)]);
  }

  async function passkeyRegisterOptions(user: User): Promise<Res> {
    const existing = await store.listPasskeys(user.userId);
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpId,
      userName: user.email,
      userDisplayName: user.name ?? user.email,
      userID: isoUint8Array.fromUTF8String(user.userId),
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const flowId = token();
    await store.putFlow(flowId, {
      kind: "passkey-register",
      challenge: options.challenge,
      userId: user.userId,
      expiresAt: nowSeconds() + FLOW_SECONDS,
    });
    return json(200, { flowId, options });
  }

  async function passkeyRegisterVerify(req: Req, user: User): Promise<Res> {
    const body = parseJson<{ flowId?: string; response?: RegistrationResponseJSON; label?: string }>(req);
    if (!body?.flowId || !body.response) return json(400, { error: "bad_request" });
    const flow = await store.takeFlow(body.flowId);
    if (
      !flow ||
      flow.kind !== "passkey-register" ||
      !flow.challenge ||
      flow.userId !== user.userId ||
      flow.expiresAt <= nowSeconds()
    ) {
      return json(400, { error: "expired" });
    }
    let result;
    try {
      result = await verifyRegistrationResponse({
        response: body.response,
        expectedChallenge: flow.challenge,
        expectedOrigin: config.origin,
        expectedRPID: config.rpId,
        requireUserVerification: true,
      });
    } catch (e) {
      log("passkey registration failed", { error: String(e) });
      return json(400, { error: "verification_failed" });
    }
    if (!result.verified) return json(400, { error: "verification_failed" });

    const { credential } = result.registrationInfo;
    const label = (body.label ?? "").trim().slice(0, 60) || "Passkey";
    try {
      await store.addPasskey({
        credentialId: credential.id,
        userId: user.userId,
        publicKey: isoBase64URL.fromBuffer(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports,
        label,
        createdAt: new Date(now()).toISOString(),
      });
    } catch (e) {
      if (e instanceof ConflictError) return json(409, { error: "already_registered" });
      throw e;
    }
    log("passkey added", { userId: user.userId });
    return json(200, { ok: true });
  }

  // ---- Router ---------------------------------------------------------------

  return async function handle(req: Req): Promise<Res> {
    const route = `${req.method} ${req.path}`;

    // Every state-changing request must come from our own pages.
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["origin"] !== config.origin) {
      return json(403, { error: "bad_origin" });
    }

    switch (route) {
      case "GET /": {
        const user = await currentUser(req);
        const next = safeNext(req.query.next, config.origin);
        if (!user) return page(200, (n) => signInPage(n, next?.path));
        const [passkeys, grants, allApps] = await Promise.all([
          store.listPasskeys(user.userId),
          store.listAccess(user.userId),
          apps.list().catch((e) => {
            log("app registry unavailable", { error: String(e) });
            return [];
          }),
        ]);
        const myApps = allApps.filter((a) => canUse(grants, a.appId));
        // Signed in, yet an app sent them here. Never bounce straight back: that could loop.
        const notice = next && !canUse(grants, next.appId) ? "You don't have access to that app." : undefined;
        return page(200, (n) => homePage(n, user, passkeys, myApps, notice));
      }
      case "GET /auth/google":
        return googleStart(req);
      case "GET /auth/google/callback":
        return googleCallback(req);
      case "POST /auth/passkey/login/options":
        return passkeyLoginOptions();
      case "POST /auth/passkey/login/verify":
        return passkeyLoginVerify(req);
      case "GET /auth/me": {
        const user = await currentUser(req);
        if (!user) return json(401, { error: "signed_out" });
        return json(200, { userId: user.userId, email: user.email, name: user.name });
      }
      case "POST /auth/passkey/register/options":
      case "POST /auth/passkey/register/verify": {
        const user = await currentUser(req);
        if (!user) return json(401, { error: "signed_out" });
        return route.endsWith("options") ? passkeyRegisterOptions(user) : passkeyRegisterVerify(req, user);
      }
      case "POST /auth/logout": {
        const raw = req.cookies[SESSION_COOKIE_FULL];
        if (raw) await store.deleteSession(hash(raw));
        return redirect("/", [hostCookie(SESSION_COOKIE, "", { maxAge: 0 })]);
      }
      case "GET /healthz":
        return json(200, { ok: true });
      default: {
        const file = req.method === "GET" && req.path.startsWith("/pwa/") ? await pwaFile(req.path, () => apps.list()) : null;
        if (file) return file;
        return page(404, (n) => errorPage(n, "Page not found."));
      }
    }
  };
}

export const newUserId = () => randomUUID();

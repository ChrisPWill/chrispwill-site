import { beforeEach, describe, expect, it } from "vitest";
import { identityFromClaims, type GoogleAuth, type GoogleIdentity } from "../auth/google.ts";
import { parseCookies, type Req, type Res } from "../auth/http.ts";
import { MemoryStore } from "../auth/memory-store.ts";
import { createApp } from "../auth/routes.ts";
import { SoftAuthenticator } from "./soft-authenticator.ts";

const ORIGIN = "https://app.chrispwill.com";
const RP_ID = "chrispwill.com";

class FakeGoogle implements GoogleAuth {
  identity: GoogleIdentity = { sub: "g-1", email: "chris@example.com", emailVerified: true, name: "Chris" };
  lastVerifier?: string;
  async authorizationUrl(state: string, verifier: string) {
    this.lastVerifier = verifier;
    return `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`;
  }
  async exchange(_code: string, verifier: string) {
    if (verifier !== this.lastVerifier) throw new Error("bad verifier");
    return this.identity;
  }
}

/** A tiny browser: keeps cookies between requests and sends our Origin on POSTs. */
class Browser {
  jar: Record<string, string> = {};
  constructor(private app: (r: Req) => Promise<Res>) {}
  async request(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const u = new URL(url, ORIGIN);
    const res = await this.app({
      method,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams),
      headers: method === "GET" ? headers : { origin: ORIGIN, ...headers },
      cookies: { ...this.jar },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.cookies) {
      const [pair] = c.split(";");
      const parsed = parseCookies(pair);
      for (const [k, v] of Object.entries(parsed)) {
        if (/Max-Age=0/.test(c)) delete this.jar[k];
        else this.jar[k] = v;
      }
    }
    return res;
  }
  get = (url: string) => this.request("GET", url);
  post = (url: string, body?: unknown, headers?: Record<string, string>) => this.request("POST", url, body, headers);

  async googleSignIn() {
    const start = await this.get("/auth/google");
    const state = new URL(start.headers.location!).searchParams.get("state");
    return this.get(`/auth/google/callback?state=${state}&code=abc`);
  }
}

let store: MemoryStore;
let google: FakeGoogle;
let browser: Browser;
let app: (r: Req) => Promise<Res>;
const registry = {
  apps: [
    { appId: "hello", name: "Hello" },
    { appId: "shopping", name: "Shopping list" },
  ],
  async list() {
    return this.apps;
  },
};

beforeEach(async () => {
  store = new MemoryStore();
  google = new FakeGoogle();
  app = createApp({ store, google, apps: registry, config: { origin: ORIGIN, rpId: RP_ID, rpName: "test" }, log: () => {} });
  browser = new Browser(app);
  await store.createUser({ userId: "u-1", email: "chris@example.com", createdAt: "2026-01-01T00:00:00Z" });
});

describe("Google sign-in", () => {
  it("signs in an invited user and links their Google account", async () => {
    const res = await browser.googleSignIn();
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/");
    expect(browser.jar["__Host-session"]).toBeTruthy();
    expect((await store.getUser("u-1"))?.googleSub).toBe("g-1");

    const me = await browser.get("/auth/me");
    expect(JSON.parse(me.body)).toMatchObject({ userId: "u-1", email: "chris@example.com" });
    const home = await browser.get("/");
    expect(home.body).toContain("Signed in as");
  });

  it("sets secure, host-only session cookies", async () => {
    await browser.get("/auth/google");
    const start = await browser.get("/auth/google");
    const state = new URL(start.headers.location!).searchParams.get("state");
    const res = await browser.get(`/auth/google/callback?state=${state}&code=abc`);
    const session = res.cookies.find((c) => c.startsWith("__Host-session="))!;
    expect(session).toMatch(/Secure/);
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/SameSite=Lax/);
    expect(session).toMatch(/Path=\//);
    expect(session).not.toMatch(/Domain=/);
  });

  it("refuses someone who isn't invited", async () => {
    google.identity = { sub: "g-2", email: "stranger@example.com", emailVerified: true };
    const res = await browser.googleSignIn();
    expect(res.status).toBe(403);
    expect(browser.jar["__Host-session"]).toBeUndefined();
  });

  it("refuses an unverified email even if it is invited", async () => {
    google.identity = { ...google.identity, emailVerified: false };
    expect((await browser.googleSignIn()).status).toBe(403);
  });

  it("refuses a second Google account for an already-linked invite", async () => {
    await browser.googleSignIn();
    const other = new Browser(app);
    google.identity = { sub: "g-other", email: "chris@example.com", emailVerified: true };
    expect((await other.googleSignIn()).status).toBe(403);
  });

  it("refuses a callback whose state doesn't match this browser", async () => {
    const start = await browser.get("/auth/google");
    const state = new URL(start.headers.location!).searchParams.get("state");
    const attacker = new Browser(app);
    const res = await attacker.get(`/auth/google/callback?state=${state}&code=abc`);
    expect(res.status).toBe(400);
    expect(attacker.jar["__Host-session"]).toBeUndefined();
  });

  it("does not let a state be used twice", async () => {
    const start = await browser.get("/auth/google");
    const state = new URL(start.headers.location!).searchParams.get("state");
    const oauthCookie = browser.jar["__Host-oauth"]!;
    expect((await browser.get(`/auth/google/callback?state=${state}&code=abc`)).status).toBe(303);
    browser.jar["__Host-oauth"] = oauthCookie;
    expect((await browser.get(`/auth/google/callback?state=${state}&code=abc`)).status).toBe(400);
  });
});

describe("passkeys", () => {
  it("adds a passkey after Google sign-in, then signs in with it alone", async () => {
    await browser.googleSignIn();
    const key = new SoftAuthenticator(RP_ID, ORIGIN);

    const reg = JSON.parse((await browser.post("/auth/passkey/register/options")).body);
    expect(reg.options.authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required" });
    const added = await browser.post("/auth/passkey/register/verify", {
      flowId: reg.flowId,
      response: key.register(reg.options),
      label: "Laptop",
    });
    expect(added.status).toBe(200);
    expect((await store.listPasskeys("u-1")).map((p) => p.label)).toEqual(["Laptop"]);

    const fresh = new Browser(app);
    const login = JSON.parse((await fresh.post("/auth/passkey/login/options")).body);
    const res = await fresh.post("/auth/passkey/login/verify", { flowId: login.flowId, response: key.authenticate(login.options) });
    expect(res.status).toBe(200);
    expect(JSON.parse((await fresh.get("/auth/me")).body).userId).toBe("u-1");
    expect((await store.getPasskey(key.id))?.counter).toBe(1);
  });

  it("rejects a passkey response made for another site", async () => {
    await browser.googleSignIn();
    const key = new SoftAuthenticator(RP_ID, ORIGIN);
    const reg = JSON.parse((await browser.post("/auth/passkey/register/options")).body);
    await browser.post("/auth/passkey/register/verify", { flowId: reg.flowId, response: key.register(reg.options) });

    const fresh = new Browser(app);
    const login = JSON.parse((await fresh.post("/auth/passkey/login/options")).body);
    const res = await fresh.post("/auth/passkey/login/verify", {
      flowId: login.flowId,
      response: key.authenticate(login.options, "https://evil.example"),
    });
    expect(res.status).toBe(401);
    expect(fresh.jar["__Host-session"]).toBeUndefined();
  });

  it("rejects a replayed sign-in", async () => {
    await browser.googleSignIn();
    const key = new SoftAuthenticator(RP_ID, ORIGIN);
    const reg = JSON.parse((await browser.post("/auth/passkey/register/options")).body);
    await browser.post("/auth/passkey/register/verify", { flowId: reg.flowId, response: key.register(reg.options) });

    const fresh = new Browser(app);
    const login = JSON.parse((await fresh.post("/auth/passkey/login/options")).body);
    const response = key.authenticate(login.options);
    expect((await fresh.post("/auth/passkey/login/verify", { flowId: login.flowId, response })).status).toBe(200);
    expect((await fresh.post("/auth/passkey/login/verify", { flowId: login.flowId, response })).status).toBe(400);
  });

  it("rejects an unknown passkey", async () => {
    const key = new SoftAuthenticator(RP_ID, ORIGIN);
    const login = JSON.parse((await browser.post("/auth/passkey/login/options")).body);
    const res = await browser.post("/auth/passkey/login/verify", { flowId: login.flowId, response: key.authenticate(login.options) });
    expect(res.status).toBe(401);
  });

  it("requires a session to add a passkey", async () => {
    expect((await browser.post("/auth/passkey/register/options")).status).toBe(401);
  });
});

describe("app list", () => {
  it("shows only the apps the user was granted", async () => {
    await store.grantAccess("u-1", "shopping");
    await browser.googleSignIn();
    const home = (await browser.get("/")).body;
    expect(home).toContain('href="/apps/shopping"');
    expect(home).not.toContain('href="/apps/hello"');
  });

  it("shows every app to the owner", async () => {
    await store.grantAccess("u-1", "*");
    await browser.googleSignIn();
    const home = (await browser.get("/")).body;
    expect(home).toContain('href="/apps/shopping"');
    expect(home).toContain('href="/apps/hello"');
  });
});

describe("request safety", () => {
  it("rejects POSTs from another origin", async () => {
    await browser.googleSignIn();
    const res = await browser.post("/auth/passkey/register/options", undefined, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });

  it("serves pages with a strict CSP", async () => {
    const res = await browser.get("/");
    expect(res.headers["content-security-policy"]).toMatch(/default-src 'none'/);
    expect(res.body).toContain("Sign in with Google");
  });

  it("signs out and forgets the session server-side", async () => {
    await browser.googleSignIn();
    const raw = browser.jar["__Host-session"]!;
    await browser.post("/auth/logout");
    expect(browser.jar["__Host-session"]).toBeUndefined();
    browser.jar["__Host-session"] = raw;
    expect((await browser.get("/auth/me")).status).toBe(401);
  });
});

describe("Google ID token checks", () => {
  const base = { iss: "https://accounts.google.com", aud: "cid", sub: "s", email: "A@B.com", email_verified: true, exp: 2e9 };
  it("accepts a valid token and lower-cases the email", () => {
    expect(identityFromClaims(base, "cid", 1e12).email).toBe("a@b.com");
  });
  it.each([
    ["issuer", { iss: "https://evil.example" }],
    ["audience", { aud: "other" }],
    ["expiry", { exp: 1 }],
  ])("rejects a bad %s", (_name, patch) => {
    expect(() => identityFromClaims({ ...base, ...patch }, "cid", 1e12)).toThrow();
  });
});

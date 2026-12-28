import { Google, decodeIdToken } from "arctic";

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

/** What the routes need from Google; faked in tests. */
export interface GoogleAuth {
  authorizationUrl(state: string, codeVerifier: string): Promise<string>;
  /** Exchanges the callback code for the signed-in Google identity. */
  exchange(code: string, codeVerifier: string): Promise<GoogleIdentity>;
}

export interface GoogleCredentials {
  clientId: string;
  clientSecret: string;
}

const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

/**
 * Checks the ID token's claims. The token comes straight from Google's token
 * endpoint over TLS, so per OpenID Connect Core 3.1.3.7 the TLS connection
 * stands in for a signature check.
 */
export function identityFromClaims(claims: Record<string, unknown>, clientId: string, now = Date.now()): GoogleIdentity {
  if (!ISSUERS.has(String(claims.iss))) throw new Error("unexpected issuer");
  const aud = claims.aud;
  if (Array.isArray(aud) ? !aud.includes(clientId) : aud !== clientId) throw new Error("unexpected audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < now) throw new Error("token expired");
  if (typeof claims.sub !== "string" || typeof claims.email !== "string") throw new Error("missing claims");
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: claims.email_verified === true,
    name: typeof claims.name === "string" ? claims.name : undefined,
  };
}

export class ArcticGoogleAuth implements GoogleAuth {
  constructor(
    private credentials: () => Promise<GoogleCredentials>,
    private redirectUri: string,
  ) {}

  private async client() {
    const { clientId, clientSecret } = await this.credentials();
    return { clientId, google: new Google(clientId, clientSecret, this.redirectUri) };
  }

  async authorizationUrl(state: string, codeVerifier: string) {
    const { google } = await this.client();
    const url = google.createAuthorizationURL(state, codeVerifier, ["openid", "email", "profile"]);
    url.searchParams.set("prompt", "select_account");
    return url.toString();
  }

  async exchange(code: string, codeVerifier: string) {
    const { google, clientId } = await this.client();
    const tokens = await google.validateAuthorizationCode(code, codeVerifier);
    const claims = decodeIdToken(tokens.idToken()) as Record<string, unknown>;
    return identityFromClaims(claims, clientId);
  }
}

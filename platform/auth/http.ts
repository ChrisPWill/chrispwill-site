// Small, framework-free request/response types so the routes can be
// tested without Lambda or API Gateway.

export interface Req {
  method: string;
  path: string;
  query: Record<string, string | undefined>;
  headers: Record<string, string | undefined>; // lower-case names
  cookies: Record<string, string>;
  body?: string;
}

export interface Res {
  status: number;
  headers: Record<string, string>;
  cookies: string[];
  body: string;
  /** Set when body is base64 for a binary file, such as an icon. */
  base64?: boolean;
}

export function parseCookies(raw: string[] | string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = Array.isArray(raw) ? raw : (raw ?? "").split(";");
  for (const part of parts) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    if (!(name in out)) out[name] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

interface CookieOpts {
  maxAge: number; // seconds; 0 clears
  sameSite?: "Lax" | "Strict";
}

/** __Host- cookies: Secure, Path=/, no Domain, so only this exact origin gets them. */
export function hostCookie(name: string, value: string, { maxAge, sameSite = "Lax" }: CookieOpts): string {
  return `__Host-${name}=${encodeURIComponent(value)}; Path=/; Secure; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}`;
}

export const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "x-frame-options": "DENY",
  "cache-control": "no-store",
};

export function json(status: number, data: unknown, cookies: string[] = []): Res {
  return {
    status,
    headers: { ...SECURITY_HEADERS, "content-type": "application/json; charset=utf-8" },
    cookies,
    body: JSON.stringify(data),
  };
}

export function html(status: number, body: string, nonce: string, cookies: string[] = []): Res {
  return {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' data:; connect-src 'self'; form-action 'self' https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'`,
    },
    cookies,
    body,
  };
}

export function redirect(location: string, cookies: string[] = []): Res {
  return { status: 303, headers: { ...SECURITY_HEADERS, location }, cookies, body: "" };
}

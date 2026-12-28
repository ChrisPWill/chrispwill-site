import { createHash } from "node:crypto";
import type { Store, User } from "./store.ts";

export const SESSION_COOKIE = "session";
export const SESSION_COOKIE_FULL = `__Host-${SESSION_COOKIE}`;

/** Sessions are stored by the hash of their token, never the token itself. */
export const hashToken = (s: string) => createHash("sha256").update(s).digest("base64url");

/** The signed-in user for these cookies, or null. */
export async function userFromCookies(
  store: Store,
  cookies: Record<string, string>,
  nowSeconds: number,
): Promise<User | null> {
  const raw = cookies[SESSION_COOKIE_FULL];
  if (!raw) return null;
  const session = await store.getSession(hashToken(raw));
  if (!session || session.expiresAt <= nowSeconds) return null;
  return store.getUser(session.userId);
}

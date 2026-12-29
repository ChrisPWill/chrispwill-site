// Storage contract for the login service. DynamoStore is the real one;
// MemoryStore backs the tests. Keep both in step.

export interface User {
  userId: string;
  email: string; // lower-cased
  name?: string;
  googleSub?: string;
  createdAt: string;
}

export interface Passkey {
  credentialId: string; // base64url
  userId: string;
  publicKey: string; // base64url COSE key
  counter: number;
  transports?: string[];
  label: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface Session {
  userId: string;
  expiresAt: number; // epoch seconds
}

/** A short-lived, single-use record for an in-progress sign-in step. */
export interface Flow {
  kind: "google" | "passkey-login" | "passkey-register";
  challenge?: string;
  codeVerifier?: string;
  /** App page to open once signed in. Already checked by safeNext. */
  next?: string;
  userId?: string;
  expiresAt: number; // epoch seconds
}

export interface Store {
  /** Creates an invited user. Fails if the email is already invited. */
  createUser(user: User): Promise<void>;
  getUser(userId: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  getUserByGoogleSub(sub: string): Promise<User | null>;
  /** Links a Google account to a user. Fails if that Google account is linked elsewhere. */
  linkGoogle(userId: string, sub: string): Promise<void>;

  addPasskey(passkey: Passkey): Promise<void>;
  getPasskey(credentialId: string): Promise<Passkey | null>;
  listPasskeys(userId: string): Promise<Passkey[]>;
  recordPasskeyUse(credentialId: string, counter: number, usedAt: string): Promise<void>;

  putSession(tokenHash: string, session: Session): Promise<void>;
  getSession(tokenHash: string): Promise<Session | null>;
  deleteSession(tokenHash: string): Promise<void>;

  /** Lets a user into an app. appId "*" means every app (the owner). */
  grantAccess(userId: string, appId: string): Promise<void>;
  revokeAccess(userId: string, appId: string): Promise<void>;
  /** App ids the user was granted, possibly including "*". */
  listAccess(userId: string): Promise<string[]>;

  putFlow(flowId: string, flow: Flow): Promise<void>;
  /** Reads and deletes a flow in one step, so it can only be used once. */
  takeFlow(flowId: string): Promise<Flow | null>;
}

export class ConflictError extends Error {}

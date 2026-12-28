import { ConflictError, type Flow, type Passkey, type Session, type Store, type User } from "./store.ts";

export class MemoryStore implements Store {
  users = new Map<string, User>();
  emails = new Map<string, string>();
  googleSubs = new Map<string, string>();
  passkeys = new Map<string, Passkey>();
  sessions = new Map<string, Session>();
  flows = new Map<string, Flow>();
  access = new Map<string, Set<string>>();

  async createUser(user: User) {
    if (this.emails.has(user.email)) throw new ConflictError("already invited");
    this.users.set(user.userId, { ...user });
    this.emails.set(user.email, user.userId);
  }
  async getUser(userId: string) {
    const u = this.users.get(userId);
    return u ? { ...u } : null;
  }
  async getUserByEmail(email: string) {
    const id = this.emails.get(email);
    return id ? this.getUser(id) : null;
  }
  async getUserByGoogleSub(sub: string) {
    const id = this.googleSubs.get(sub);
    return id ? this.getUser(id) : null;
  }
  async linkGoogle(userId: string, sub: string) {
    if (this.googleSubs.has(sub)) throw new ConflictError("google account already linked");
    const u = this.users.get(userId);
    if (!u) throw new Error("no such user");
    if (u.googleSub) throw new ConflictError("user already has a google account");
    u.googleSub = sub;
    this.googleSubs.set(sub, userId);
  }
  async addPasskey(p: Passkey) {
    if (this.passkeys.has(p.credentialId)) throw new ConflictError("passkey exists");
    this.passkeys.set(p.credentialId, { ...p });
  }
  async getPasskey(id: string) {
    const p = this.passkeys.get(id);
    return p ? { ...p } : null;
  }
  async listPasskeys(userId: string) {
    return [...this.passkeys.values()].filter((p) => p.userId === userId).map((p) => ({ ...p }));
  }
  async recordPasskeyUse(id: string, counter: number, usedAt: string) {
    const p = this.passkeys.get(id);
    if (p) Object.assign(p, { counter, lastUsedAt: usedAt });
  }
  async putSession(h: string, s: Session) {
    this.sessions.set(h, { ...s });
  }
  async getSession(h: string) {
    const s = this.sessions.get(h);
    return s ? { ...s } : null;
  }
  async deleteSession(h: string) {
    this.sessions.delete(h);
  }
  async grantAccess(userId: string, appId: string) {
    if (!this.access.has(userId)) this.access.set(userId, new Set());
    this.access.get(userId)!.add(appId);
  }
  async revokeAccess(userId: string, appId: string) {
    this.access.get(userId)?.delete(appId);
  }
  async listAccess(userId: string) {
    return [...(this.access.get(userId) ?? [])].sort();
  }
  async putFlow(id: string, f: Flow) {
    this.flows.set(id, { ...f });
  }
  async takeFlow(id: string) {
    const f = this.flows.get(id) ?? null;
    this.flows.delete(id);
    return f;
  }
}

import { beforeEach, describe, expect, it } from "vitest";
import { appIdFromRouteKey } from "../auth/apps.ts";
import { authorize } from "../auth/authorizer.ts";
import { MemoryStore } from "../auth/memory-store.ts";
import { hashToken } from "../auth/sessions.ts";

const NOW = 1_800_000_000;
let store: MemoryStore;

beforeEach(async () => {
  store = new MemoryStore();
  await store.createUser({ userId: "u-1", email: "a@example.com", name: "A", createdAt: "" });
  await store.putSession(hashToken("tok"), { userId: "u-1", expiresAt: NOW + 60 });
});

const event = (routeKey: string, cookie?: string) => ({
  routeKey,
  cookies: cookie ? [cookie] : [],
  headers: {},
});

describe("apps authorizer", () => {
  it("lets in a signed-in user granted the app, and says who they are", async () => {
    await store.grantAccess("u-1", "shopping");
    const r = await authorize(store, event("ANY /apps/shopping/{proxy+}", "__Host-session=tok"), NOW);
    expect(r).toEqual({ isAuthorized: true, context: { userId: "u-1", email: "a@example.com", name: "A", appId: "shopping" } });
  });

  it("lets the owner into any app", async () => {
    await store.grantAccess("u-1", "*");
    expect((await authorize(store, event("ANY /apps/anything", "__Host-session=tok"), NOW)).isAuthorized).toBe(true);
  });

  it("refuses a user without a grant for that app", async () => {
    await store.grantAccess("u-1", "hello");
    expect((await authorize(store, event("ANY /apps/shopping/{proxy+}", "__Host-session=tok"), NOW)).isAuthorized).toBe(false);
  });

  it("refuses when signed out, expired or with a bad cookie", async () => {
    await store.grantAccess("u-1", "*");
    expect((await authorize(store, event("ANY /apps/hello"), NOW)).isAuthorized).toBe(false);
    expect((await authorize(store, event("ANY /apps/hello", "__Host-session=nope"), NOW)).isAuthorized).toBe(false);
    expect((await authorize(store, event("ANY /apps/hello", "__Host-session=tok"), NOW + 120)).isAuthorized).toBe(false);
    expect((await authorize(store, event("ANY /apps/hello", "session=tok"), NOW)).isAuthorized).toBe(false);
  });

  it("refuses routes outside /apps/", async () => {
    await store.grantAccess("u-1", "*");
    expect((await authorize(store, event("ANY /auth/me", "__Host-session=tok"), NOW)).isAuthorized).toBe(false);
  });

  it("reads cookies from the header when the cookies list is empty", async () => {
    await store.grantAccess("u-1", "hello");
    const r = await authorize(store, { routeKey: "ANY /apps/hello", cookies: [], headers: { cookie: "x=1; __Host-session=tok" } }, NOW);
    expect(r.isAuthorized).toBe(true);
  });
});

describe("appIdFromRouteKey", () => {
  it.each([
    ["ANY /apps/hello", "hello"],
    ["ANY /apps/shopping-list/{proxy+}", "shopping-list"],
    ["GET /apps/Hello", null],
    ["ANY /apps", null],
    ["ANY /appsx/hello", null],
    ["$default", null],
  ])("%s -> %s", (key, expected) => {
    expect(appIdFromRouteKey(key)).toBe(expected);
  });
});

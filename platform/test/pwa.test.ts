import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { safeNext, type AppInfo } from "../auth/apps.ts";
import type { GoogleAuth } from "../auth/google.ts";
import type { Req, Res } from "../auth/http.ts";
import { MemoryStore } from "../auth/memory-store.ts";
import { createApp } from "../auth/routes.ts";
import { hashToken } from "../auth/sessions.ts";

const ORIGIN = "https://app.chrispwill.com";
const google: GoogleAuth = {
  authorizationUrl: async (state) => `https://accounts.google.com/?state=${state}`,
  exchange: async () => ({ sub: "g-1", email: "chris@example.com", emailVerified: true }),
};
const apps: AppInfo[] = [
  { appId: "hello", name: "Hello", description: "Hi" },
  { appId: "custom", name: "Custom", icon: "icon.png" },
  { appId: "capital", name: "Capital", tailnet: { healthy: true } },
];

let store: MemoryStore;
let app: (r: Req) => Promise<Res>;
const get = (url: string, cookies: Record<string, string> = {}) => {
  const u = new URL(url, ORIGIN);
  return app({ method: "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), headers: {}, cookies });
};

beforeEach(async () => {
  store = new MemoryStore();
  app = createApp({
    store, google, apps: { list: async () => apps },
    config: { origin: ORIGIN, rpId: "chrispwill.com", rpName: "test" }, log: () => {},
  });
  await store.createUser({ userId: "u-1", email: "chris@example.com", createdAt: "2026-01-01T00:00:00Z" });
});

describe("PWA files", () => {
  it("serves each app its own manifest without a session", async () => {
    const res = await get("/pwa/hello/manifest.webmanifest");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/manifest+json");
    const m = JSON.parse(res.body);
    expect(m).toMatchObject({
      id: "/apps/hello", name: "Hello", start_url: "/apps/hello", scope: "/apps/hello", display: "standalone",
    });
    for (const size of [192, 512]) {
      const icon = await get(m.icons.find((i: { sizes: string }) => i.sizes === `${size}x${size}`).src);
      const png = Buffer.from(icon.body, "base64");
      expect(icon.base64).toBe(true);
      expect(icon.headers["content-type"]).toBe("image/png");
      expect(png.readUInt32BE(16)).toBe(size);
      const idat = png.indexOf("IDAT");
      expect(inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)))).toHaveLength((size + 1) * size);
    }
  });

  it("points at an app's own icon when it has one", async () => {
    const m = JSON.parse((await get("/pwa/custom/manifest.webmanifest")).body);
    expect(m.icons.map((i: { src: string }) => i.src)).toEqual(["/apps/custom/icon.png", "/apps/custom/icon.png"]);
  });

  it("has nothing for unknown apps, tailnet apps or other paths", async () => {
    for (const p of ["nope/manifest.webmanifest", "capital/manifest.webmanifest", "hello/icon-9.png", "hello/", ""]) {
      expect((await get(`/pwa/${p}`)).status).toBe(404);
    }
  });

  it("lets the shared service worker look after apps, and only apps", async () => {
    expect((await get("/pwa/sw.js")).headers["service-worker-allowed"]).toBe("/apps/");
  });
});

describe("returning to an app after signing in", () => {
  it.each([
    ["/apps/hello", "/apps/hello"],
    ["/apps/hello/list?x=1&y=2", "/apps/hello/list?x=1&y=2"],
    ["/apps/../auth/logout", null],
    ["/apps/hello/../../auth/google", null],
    ["//evil.example/apps/hello", null],
    ["https://evil.example/apps/hello", null],
    ["/\\evil.example", null],
    ["/", null],
    [undefined, null],
  ])("safeNext(%s) is %s", (next, expected) => {
    expect(safeNext(next, ORIGIN)?.path ?? null).toBe(expected);
  });

  it("offers both sign-in methods with the way back", async () => {
    const body = (await get("/?next=/apps/hello/a%22b")).body;
    expect(body).toContain('data-next="/apps/hello/a%22b"');
    expect(body).toContain('href="/auth/google?next=%2Fapps%2Fhello%2Fa%2522b"');
    expect((await get("/?next=//evil.example")).body).not.toContain("evil");
  });

  it.each([
    ["/apps/hello?x=1", "/apps/hello?x=1"],
    ["https://evil.example/", "/"],
  ])("Google sign-in with next=%s ends at %s", async (next, expected) => {
    const start = await get(`/auth/google?next=${encodeURIComponent(next)}`);
    const state = new URL(start.headers.location!).searchParams.get("state")!;
    const res = await get(`/auth/google/callback?state=${state}&code=abc`, { "__Host-oauth": state });
    expect(res.headers.location).toBe(expected);
  });

  it("explains missing access instead of bouncing back to the app", async () => {
    await store.putSession(hashToken("tok"), { userId: "u-1", expiresAt: 9_999_999_999 });
    const denied = await get("/?next=/apps/hello", { "__Host-session": "tok" });
    expect(denied.status).toBe(200);
    expect(denied.body).toContain("have access to that app");
    await store.grantAccess("u-1", "hello");
    expect((await get("/?next=/apps/hello", { "__Host-session": "tok" })).body).not.toContain("have access to that app");
  });
});

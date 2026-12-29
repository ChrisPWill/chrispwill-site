import type { AppInfo } from "./apps.ts";
import { SECURITY_HEADERS, type Res } from "./http.ts";
import { defaultIcon } from "./icon.ts";

// Everything that makes an app installable, served for all apps from /pwa/.
// These files are public (no sign-in): browsers fetch manifests and icons
// without the session cookie. They reveal an app's name and icon, nothing else.
//
//   /pwa/register.js                       included by each app's pages
//   /pwa/sw.js                             the service worker, one registration per app
//   /pwa/<appId>/manifest.webmanifest
//   /pwa/<appId>/icon-192.png, icon-512.png

const BACKGROUND = "#0d111b";

const REGISTER = `const app = /^\\/apps\\/[a-z][a-z0-9-]*/.exec(location.pathname);
if (app && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/pwa/sw.js", { scope: app[0] }).catch((e) => console.warn("service worker", e));
}
`;

// Stores nothing. It only steps in when a page load fails, where an installed
// app would otherwise be stuck on an error with no address bar to leave by.
// The access check in front of apps answers with bare JSON; an app's own
// 401/403 pages are HTML and pass through untouched.
const SERVICE_WORKER = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(load(event.request));
});
async function load(request) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    return new Response(OFFLINE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  }
  const denied = response.status === 401 || response.status === 403;
  if (denied && (response.headers.get("content-type") || "").startsWith("application/json")) {
    const url = new URL(request.url);
    return Response.redirect("/?next=" + encodeURIComponent(url.pathname + url.search), 303);
  }
  return response;
}
const OFFLINE = \`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline</title>
<body style="font:16px/1.6 system-ui;background:${BACKGROUND};color:#c4ccda;display:grid;place-items:center;min-height:100vh;margin:0">
<main style="text-align:center"><h1 style="color:#f1f4f8">You're offline</h1>
<p><a style="color:#b277ff" href="">Try again</a></p></main></body>\`;
`;

function file(contentType: string, body: string | Buffer, maxAge: number, extra: Record<string, string> = {}): Res {
  return {
    status: 200,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": contentType,
      "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-cache",
      ...extra,
    },
    cookies: [],
    ...(typeof body === "string" ? { body } : { body: body.toString("base64"), base64: true }),
  };
}

function manifest(app: AppInfo) {
  // No trailing slash: that is the app's real address, and scope is a plain prefix match.
  const root = `/apps/${app.appId}`;
  const icons = app.icon
    ? [{ src: `${root}/${app.icon}`, sizes: "512x512", type: "image/png" }]
    : [192, 512].map((n) => ({ src: `/pwa/${app.appId}/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" }));
  return {
    id: root,
    name: app.name,
    short_name: app.name,
    description: app.description,
    start_url: root,
    scope: root,
    display: "standalone",
    background_color: BACKGROUND,
    theme_color: BACKGROUND,
    icons: icons.flatMap((i) => [
      { ...i, purpose: "any" },
      { ...i, purpose: "maskable" },
    ]),
  };
}

/** Answers a GET under /pwa/, or null when there is no such file. */
export async function pwaFile(path: string, listApps: () => Promise<AppInfo[]>): Promise<Res | null> {
  if (path === "/pwa/register.js") return file("text/javascript; charset=utf-8", REGISTER, 3600);
  if (path === "/pwa/sw.js") {
    // Lets a worker served from /pwa/ look after pages under /apps/.
    return file("text/javascript; charset=utf-8", SERVICE_WORKER, 0, { "service-worker-allowed": "/apps/" });
  }
  const m = /^\/pwa\/([a-z][a-z0-9-]{1,30})\/(?:(manifest\.webmanifest)|icon-(192|512)\.png)$/.exec(path);
  if (!m) return null;
  // Tailnet apps live on another origin, so they can't be installed from here.
  const app = (await listApps()).find((a) => a.appId === m[1] && !a.tailnet);
  if (!app) return null;
  return m[2]
    ? file("application/manifest+json; charset=utf-8", JSON.stringify(manifest(app)), 3600)
    : file("image/png", defaultIcon(app.appId, app.name, Number(m[3])), 86400);
}

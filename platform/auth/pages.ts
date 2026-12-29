import { appDestination, type AppInfo } from "./apps.ts";
import type { Passkey, User } from "./store.ts";

// Server-rendered pages. Colours follow the main site's palette.
// Scripts and styles carry a per-response nonce for the CSP.

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STYLE = `
:root { --bg:#0d111b; --surface:#121827; --border:#2c374d; --text:#f1f4f8; --soft:#c4ccda;
  --muted:#8490a5; --purple:#b277ff; --green:#67e8a5; --red:#ff7f8c;
  --sans: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --mono: "SFMono-Regular", Consolas, monospace; }
* { box-sizing: border-box; }
body { margin:0; min-height:100vh; display:grid; place-items:center; padding:2rem 1rem;
  background: radial-gradient(circle at 78% 12%, rgba(128,84,199,.10), transparent 30rem), var(--bg);
  color:var(--soft); font:16px/1.6 var(--sans); }
main { width:100%; max-width:28rem; background:var(--surface); border:1px solid var(--border);
  border-radius:14px; padding:2rem; }
h1 { color:var(--text); font-size:1.4rem; margin:0 0 .25rem; }
.eyebrow { font-family:var(--mono); color:var(--purple); font-size:.8rem; letter-spacing:.08em; text-transform:uppercase; margin:0 0 .75rem; }
p { margin:.5rem 0 1rem; }
.btn { display:flex; width:100%; justify-content:center; align-items:center; gap:.5rem; margin:.5rem 0;
  padding:.75rem 1rem; border-radius:10px; border:1px solid var(--border); background:#171e2e;
  color:var(--text); font:inherit; font-weight:600; text-decoration:none; cursor:pointer; }
.btn:hover, .btn:focus-visible { border-color:var(--purple); outline:none; }
.btn.primary { background:var(--purple); border-color:var(--purple); color:#0d111b; }
.btn.quiet { background:transparent; }
ul { list-style:none; padding:0; margin:.5rem 0 1rem; }
li { padding:.5rem .75rem; border:1px solid var(--border); border-radius:10px; margin:.4rem 0; font-size:.9rem; }
li small { display:block; color:var(--muted); }
li a { color:var(--text); font-weight:600; text-decoration:none; } li a:hover { color:var(--purple); }
.ok { color:var(--green); } .err { color:var(--red); }
#status:empty { display:none; }
`;

// Uses the browser's built-in WebAuthn JSON helpers (all current browsers).
const CLIENT = `
const status = document.getElementById("status");
const say = (msg, ok) => { status.textContent = msg; status.className = ok ? "ok" : "err"; };
const supported = window.PublicKeyCredential && PublicKeyCredential.parseRequestOptionsFromJSON;
async function post(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "request_failed");
  return data;
}
async function signInWithPasskey() {
  if (!supported) return say("This browser doesn't support passkeys.");
  try {
    const { flowId, options } = await post("/auth/passkey/login/options");
    const cred = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) });
    await post("/auth/passkey/login/verify", { flowId, response: cred.toJSON() });
    location.replace(document.getElementById("passkey-login").dataset.next || "/");
  } catch (e) {
    say(e.name === "NotAllowedError" ? "Passkey sign-in was cancelled." : "Passkey sign-in failed. Use Google, then add a passkey.");
  }
}
async function addPasskey() {
  if (!supported) return say("This browser doesn't support passkeys.");
  try {
    const { flowId, options } = await post("/auth/passkey/register/options");
    const cred = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) });
    const label = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "Passkey";
    await post("/auth/passkey/register/verify", { flowId, response: cred.toJSON(), label });
    location.reload();
  } catch (e) {
    say(e.name === "InvalidStateError" ? "This device already has a passkey here." :
        e.name === "NotAllowedError" ? "Adding a passkey was cancelled." : "Couldn't add the passkey.");
  }
}
document.getElementById("passkey-login")?.addEventListener("click", signInWithPasskey);
document.getElementById("passkey-add")?.addEventListener("click", addPasskey);
`;

function layout(nonce: string, title: string, body: string, script = false) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · chrispwill</title>
<style nonce="${nonce}">${STYLE}</style></head>
<body><main>${body}<p id="status" role="status"></p></main>
${script ? `<script nonce="${nonce}">${CLIENT}</script>` : ""}
</body></html>`;
}

export function signInPage(nonce: string, next?: string) {
  return layout(
    nonce,
    "Sign in",
    `<p class="eyebrow">app.chrispwill.com</p>
<h1>Sign in</h1>
<p>This area is invite-only.</p>
<button class="btn primary" id="passkey-login" type="button"${next ? ` data-next="${esc(next)}"` : ""}>Sign in with a passkey</button>
<a class="btn" href="/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}">Sign in with Google</a>`,
    true,
  );
}

export function homePage(nonce: string, user: User, passkeys: Passkey[], apps: AppInfo[] = [], notice?: string) {
  const appList = apps.length
    ? `<ul>${apps
        .map((a) => {
          const destination = appDestination(a);
          const title = destination.url
            ? `<a href="${esc(destination.url)}" rel="noreferrer">${esc(a.name)}</a>`
            : `<strong>${esc(a.name)}</strong>`;
          return `<li>${title}${a.description ? `<small>${esc(a.description)}</small>` : ""}
            ${destination.reason ? `<small class="err">Unavailable · ${esc(destination.reason)}</small>` :
              a.tailnet ? '<small class="ok">Available · Tailscale required</small>' : ""}</li>`;
        })
        .join("")}</ul>`
    : `<p>No apps yet.</p>`;
  const date = (iso?: string) => (iso ? iso.slice(0, 10) : "never");
  const list = passkeys.length
    ? `<ul>${passkeys
        .map((p) => `<li>${esc(p.label)}<small>Added ${date(p.createdAt)} · last used ${date(p.lastUsedAt)}</small></li>`)
        .join("")}</ul>`
    : `<p>No passkeys yet. Add one so you can sign in without Google.</p>`;
  return layout(
    nonce,
    "Signed in",
    `<p class="eyebrow">app.chrispwill.com</p>
<h1>Signed in as ${esc(user.name ?? user.email)}</h1>
<p>${esc(user.email)}</p>
${notice ? `<p class="err" role="alert">${esc(notice)}</p>\n` : ""}<h2 class="eyebrow">Apps</h2>
${appList}
<h2 class="eyebrow">Passkeys</h2>
${list}
<button class="btn primary" id="passkey-add" type="button">Add a passkey on this device</button>
<form method="post" action="/auth/logout"><button class="btn quiet" type="submit">Sign out</button></form>`,
    true,
  );
}

export function errorPage(nonce: string, message: string) {
  return layout(
    nonce,
    "Sign-in problem",
    `<p class="eyebrow">app.chrispwill.com</p><h1>Something went wrong</h1><p>${esc(message)}</p>
<a class="btn" href="/">Back to sign in</a>`,
  );
}

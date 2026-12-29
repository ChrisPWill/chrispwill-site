// The smallest possible app: proves routing, the login check and per-app access.
// Served at https://app.chrispwill.com/apps/<appId>. Use absolute links under that path.
import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyStructuredResultV2 } from "aws-lambda";

interface PlatformUser {
  userId: string;
  email: string;
  name: string;
  appId: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function handler(
  event: APIGatewayProxyEventV2WithLambdaAuthorizer<PlatformUser>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const user = event.requestContext.authorizer.lambda;
  if (event.rawPath.endsWith("/api/whoami")) {
    return { statusCode: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(user) };
  }
  return {
    statusCode: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(user.appId)} · chrispwill</title>
<link rel="manifest" href="/pwa/${esc(user.appId)}/manifest.webmanifest"><meta name="theme-color" content="#0d111b">
<script src="/pwa/register.js" defer></script>
<body style="font:16px/1.6 system-ui;background:#0d111b;color:#c4ccda;display:grid;place-items:center;min-height:100vh;margin:0">
<main><h1 style="color:#f1f4f8">Hello, ${esc(user.name || user.email)}</h1>
<p>This app lives in its own repo and only lets in people granted <code>${esc(user.appId)}</code>.</p>
<p><a style="color:#b277ff" href="/">Back to your apps</a></p></main></body>`,
  };
}

import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { SsmAppRegistry } from "./apps.ts";
import { DynamoStore } from "./dynamo-store.ts";
import { ArcticGoogleAuth, type GoogleCredentials } from "./google.ts";
import { parseCookies, type Req } from "./http.ts";
import { createApp } from "./routes.ts";

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
};

const origin = env("ORIGIN");
const secrets = new SecretsManagerClient({});
let cachedCredentials: Promise<GoogleCredentials> | undefined;

/** Reads {"clientId","clientSecret"} from Secrets Manager once per container. */
function googleCredentials(): Promise<GoogleCredentials> {
  cachedCredentials ??= secrets
    .send(new GetSecretValueCommand({ SecretId: env("GOOGLE_SECRET_ARN") }))
    .then((r) => {
      const parsed = JSON.parse(r.SecretString ?? "{}");
      if (!parsed.clientId || !parsed.clientSecret) throw new Error("Google OAuth secret is not set up yet");
      return parsed as GoogleCredentials;
    })
    .catch((e) => {
      cachedCredentials = undefined;
      throw e;
    });
  return cachedCredentials;
}

const app = createApp({
  store: new DynamoStore(env("TABLE_NAME")),
  apps: new SsmAppRegistry(),
  google: new ArcticGoogleAuth(googleCredentials, `${origin}/auth/google/callback`),
  config: { origin, rpId: env("RP_ID"), rpName: "chrispwill" },
});

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> {
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(event.headers ?? {})) headers[k.toLowerCase()] = v;
  const body = event.body && event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  const req: Req = {
    method: event.requestContext.http.method,
    path: event.rawPath,
    query: event.queryStringParameters ?? {},
    headers,
    cookies: parseCookies(event.cookies),
    body,
  };
  try {
    const res = await app(req);
    return {
      statusCode: res.status,
      headers: res.headers,
      cookies: res.cookies,
      body: res.body,
      isBase64Encoded: res.base64 ?? false,
    };
  } catch (e) {
    console.error(JSON.stringify({ msg: "unhandled error", error: String(e), path: req.path }));
    return { statusCode: 500, headers: { "content-type": "text/plain", "cache-control": "no-store" }, body: "Something went wrong." };
  }
}

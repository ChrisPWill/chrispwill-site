import type { APIGatewayRequestAuthorizerEventV2 } from "aws-lambda";
import { appIdFromRouteKey, canUse } from "./apps.ts";
import { parseCookies } from "./http.ts";
import { userFromCookies } from "./sessions.ts";
import type { Store } from "./store.ts";

// API Gateway Lambda authorizer for every /apps/<appId>/ route.
// It lets a request through only when the session cookie belongs to a
// user who was granted that app, and hands the app who they are.

export interface AuthorizerResult {
  isAuthorized: boolean;
  context?: { userId: string; email: string; name: string; appId: string };
}

export async function authorize(
  store: Store,
  event: Pick<APIGatewayRequestAuthorizerEventV2, "routeKey" | "cookies" | "headers">,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<AuthorizerResult> {
  const appId = appIdFromRouteKey(event.routeKey);
  if (!appId) return { isAuthorized: false };
  const cookies = parseCookies(event.cookies?.length ? event.cookies : event.headers?.cookie);
  const user = await userFromCookies(store, cookies, nowSeconds);
  if (!user) return { isAuthorized: false };
  if (!canUse(await store.listAccess(user.userId), appId)) return { isAuthorized: false };
  return { isAuthorized: true, context: { userId: user.userId, email: user.email, name: user.name ?? "", appId } };
}

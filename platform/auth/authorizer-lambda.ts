import type { APIGatewayRequestAuthorizerEventV2 } from "aws-lambda";
import { authorize, type AuthorizerResult } from "./authorizer.ts";
import { DynamoStore } from "./dynamo-store.ts";

const table = process.env.TABLE_NAME;
if (!table) throw new Error("missing env TABLE_NAME");
const store = new DynamoStore(table);

export async function handler(event: APIGatewayRequestAuthorizerEventV2): Promise<AuthorizerResult> {
  try {
    const result = await authorize(store, event);
    if (!result.isAuthorized) console.log(JSON.stringify({ msg: "denied", routeKey: event.routeKey }));
    return result;
  } catch (e) {
    console.error(JSON.stringify({ msg: "authorizer error", error: String(e) }));
    return { isAuthorized: false };
  }
}

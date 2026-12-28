// PlatformApp: plugs one mini-app into app.chrispwill.com.
//
// This file is self-contained (it needs only aws-cdk-lib and constructs) so a
// private app repo can copy it as-is; templates/app-repo/ ships a copy, and a
// test keeps the two identical.
//
// What it does, in the app's own stack:
//   - routes https://app.chrispwill.com/apps/<appId> and /apps/<appId>/* to the app's Lambda,
//   - puts the platform's authorizer in front, so only signed-in users granted the app get through,
//   - registers the app (/chrispwill/apps/<appId> in SSM) so it shows on the signed-in page.
//
// The Lambda receives API Gateway HTTP API (payload 2.0) events. The signed-in user is at
// event.requestContext.authorizer.lambda: { userId, email, name, appId }.

import { HttpApi, HttpAuthorizer, HttpMethod, HttpRoute, HttpRouteKey } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type { IFunction } from "aws-cdk-lib/aws-lambda";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import { Construct } from "constructs";

export const PLATFORM_PARAMS = {
  httpApiId: "/chrispwill/platform/http-api-id",
  authorizerId: "/chrispwill/platform/apps-authorizer-id",
  appsPath: "/chrispwill/apps/",
} as const;

const APP_ID = /^[a-z][a-z0-9-]{1,30}$/;

export interface PlatformAppProps {
  /** URL-safe id: lower-case letters, digits and dashes. Served at /apps/<appId>/. */
  appId: string;
  /** Shown on the signed-in page. */
  name: string;
  description?: string;
  /** Handles every request under /apps/<appId>/. */
  handler: IFunction;
}

export class PlatformApp extends Construct {
  /** The app's public base URL path, with a trailing slash. */
  readonly basePath: string;

  constructor(scope: Construct, id: string, props: PlatformAppProps) {
    super(scope, id);
    if (!APP_ID.test(props.appId)) {
      throw new Error(`appId "${props.appId}" must match ${APP_ID} (lower-case letters, digits, dashes)`);
    }
    this.basePath = `/apps/${props.appId}/`;

    const httpApi = HttpApi.fromHttpApiAttributes(this, "Api", {
      httpApiId: StringParameter.valueForStringParameter(this, PLATFORM_PARAMS.httpApiId),
    });
    const authorizer = HttpAuthorizer.fromHttpAuthorizerAttributes(this, "Authorizer", {
      authorizerId: StringParameter.valueForStringParameter(this, PLATFORM_PARAMS.authorizerId),
      authorizerType: "CUSTOM",
    });
    const integration = new HttpLambdaIntegration("Integration", props.handler);

    for (const [routeId, path] of [
      ["Root", `/apps/${props.appId}`],
      ["Proxy", `/apps/${props.appId}/{proxy+}`],
    ] as const) {
      new HttpRoute(this, routeId, {
        httpApi,
        routeKey: HttpRouteKey.with(path, HttpMethod.ANY),
        integration,
        authorizer,
      });
    }

    new StringParameter(this, "Registration", {
      parameterName: `${PLATFORM_PARAMS.appsPath}${props.appId}`,
      stringValue: JSON.stringify({ name: props.name, description: props.description }),
      description: `Registers the ${props.name} app on app.chrispwill.com`,
    });
  }
}

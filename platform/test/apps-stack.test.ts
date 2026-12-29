import { readFileSync } from "node:fs";
import { App, Stack } from "aws-cdk-lib";
import { Code, Function as Fn, Runtime } from "aws-cdk-lib/aws-lambda";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { InRepoAppStack } from "../lib/in-repo-app-stack.ts";
import { PLATFORM_PARAMS, PlatformApp } from "../lib/platform-app.ts";
import { PlatformStack } from "../lib/platform-stack.ts";
import { AppStack } from "../templates/app-repo/lib/app-stack.ts";

const env = { account: "123456789012", region: "eu-west-2" };

describe("platform side of the app framework", () => {
  const t = Template.fromStack(
    new PlatformStack(new App(), "P", {
      env,
      domainName: "app.chrispwill.com",
      rpId: "chrispwill.com",
      githubRepo: "ChrisPWill/chrispwill-site",
      githubAppRepos: ["ChrisPWill/private-app"],
    }),
  );

  it("creates an uncached cookie authorizer", () => {
    t.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", {
      AuthorizerType: "REQUEST",
      IdentitySource: ["$request.header.Cookie"],
      EnableSimpleResponses: true,
      AuthorizerResultTtlInSeconds: 0,
    });
  });

  it("publishes the API and authorizer ids for app stacks", () => {
    for (const name of [PLATFORM_PARAMS.httpApiId, PLATFORM_PARAMS.authorizerId]) {
      t.hasResourceProperties("AWS::SSM::Parameter", { Name: name });
    }
  });

  it("lets app repos deploy from their master branch", () => {
    const doc = JSON.stringify(t.findResources("AWS::IAM::Role"));
    expect(doc).toContain("repo:ChrisPWill/private-app:ref:refs/heads/master");
    expect(doc).toContain("repo:ChrisPWill/chrispwill-site:ref:refs/heads/master");
  });
});

describe.each([
  ["in-repo app", () => new InRepoAppStack(new App(), "A", { env, appId: "hello", name: "Hello" })],
  ["private-repo template", () => new AppStack(new App(), "A", { env, appId: "hello", name: "Hello" })],
])("%s", (_name, make) => {
  const t = Template.fromStack(make());

  it("routes /apps/hello and everything under it, behind the authorizer", () => {
    for (const key of ["ANY /apps/hello", "ANY /apps/hello/{proxy+}"]) {
      t.hasResourceProperties("AWS::ApiGatewayV2::Route", {
        RouteKey: key,
        AuthorizationType: "CUSTOM",
        AuthorizerId: Match.anyValue(),
      });
    }
  });

  it("registers itself for the signed-in page", () => {
    t.hasResourceProperties("AWS::SSM::Parameter", {
      Name: "/chrispwill/apps/hello",
      Value: JSON.stringify({ name: "Hello" }),
    });
  });
});

describe("an app with its own icon", () => {
  const make = (icon: string) => {
    const stack = new Stack(new App(), "I", { env });
    const handler = new Fn(stack, "F", { runtime: Runtime.NODEJS_24_X, handler: "index.handler", code: Code.fromInline("//") });
    new PlatformApp(stack, "App", { appId: "hello", name: "Hello", icon, handler });
    return Template.fromStack(stack);
  };

  it("opens only that exact path, for GET, to signed-out requests", () => {
    const t = make("icon.png");
    const open = Object.values(t.findResources("AWS::ApiGatewayV2::Route"))
      .filter((r) => r.Properties.AuthorizationType !== "CUSTOM")
      .map((r) => r.Properties.RouteKey);
    expect(open).toEqual(["GET /apps/hello/icon.png"]);
    t.hasResourceProperties("AWS::SSM::Parameter", { Value: JSON.stringify({ name: "Hello", icon: "icon.png" }) });
  });

  it("rejects anything but a plain file name", () => {
    for (const bad of ["{proxy+}", "a/b.png", "../x.png", ""]) expect(() => make(bad)).toThrow(/icon/);
  });
});

it("rejects a bad appId", () => {
  expect(() => new InRepoAppStack(new App(), "A", { env, appId: "Bad_Id", name: "x", folder: "hello" })).toThrow(/appId/);
});

it("keeps the template's copy of PlatformApp identical", () => {
  const here = new URL("..", import.meta.url);
  expect(readFileSync(new URL("templates/app-repo/lib/platform-app.ts", here), "utf8")).toBe(
    readFileSync(new URL("lib/platform-app.ts", here), "utf8"),
  );
});

it("lets the login function read the app registry path", () => {
  const t = Template.fromStack(
    new PlatformStack(new App(), "P2", { env, domainName: "app.chrispwill.com", rpId: "chrispwill.com" }),
  );
  const doc = JSON.stringify(t.findResources("AWS::IAM::Policy"));
  expect(doc).toContain(":parameter/chrispwill/apps\"");
  expect(doc).toContain(":parameter/chrispwill/apps/*");
  expect(doc).toContain("ssm:GetParametersByPath");
});

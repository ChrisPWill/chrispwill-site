import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { PlatformStack } from "../lib/platform-stack.ts";

describe("PlatformStack", () => {
  const app = new App();
  const stack = new PlatformStack(app, "Test", {
    env: { account: "123456789012", region: "eu-west-2" },
    domainName: "app.chrispwill.com",
    rpId: "chrispwill.com",
    githubRepo: "ChrisPWill/chrispwill-site",
  });
  const t = Template.fromStack(stack);

  it("keeps the user table if the stack is deleted", () => {
    t.hasResource("AWS::DynamoDB::Table", { DeletionPolicy: "Retain" });
  });

  it("configures the login function for the right domain", () => {
    t.hasResourceProperties("AWS::Lambda::Function", {
      Environment: { Variables: Match.objectLike({ ORIGIN: "https://app.chrispwill.com", RP_ID: "chrispwill.com" }) },
    });
  });

  it("only serves through the custom domain", () => {
    t.hasResourceProperties("AWS::ApiGatewayV2::Api", { DisableExecuteApiEndpoint: true });
  });

  it("limits CI deploys to master of this repo", () => {
    const roles = t.findResources("AWS::IAM::Role", {
      Properties: { AssumeRolePolicyDocument: { Statement: [Match.objectLike({ Action: "sts:AssumeRoleWithWebIdentity" })] } },
    });
    const doc = JSON.stringify(Object.values(roles)[0]);
    expect(doc).toContain("repo:ChrisPWill/chrispwill-site:ref:refs/heads/master");
  });
});

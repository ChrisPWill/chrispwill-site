import { App } from "aws-cdk-lib";
import { PlatformStack } from "../lib/platform-stack.ts";

const app = new App();
const ctx = (key: string): string | undefined => app.node.tryGetContext(key) || undefined;

new PlatformStack(app, "ChrispwillPlatform", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: ctx("region") },
  domainName: ctx("domainName") ?? "app.chrispwill.com",
  rpId: ctx("rpId") ?? "chrispwill.com",
  githubRepo: ctx("githubRepo"),
  githubOidcProviderArn: ctx("githubOidcProviderArn"),
  description: "app.chrispwill.com: login service (Google + passkeys)",
});

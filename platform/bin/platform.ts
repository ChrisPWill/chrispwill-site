import { App } from "aws-cdk-lib";
import { InRepoAppStack } from "../lib/in-repo-app-stack.ts";
import { PlatformStack } from "../lib/platform-stack.ts";

const app = new App();
const ctx = (key: string): string | undefined => app.node.tryGetContext(key) || undefined;
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: ctx("region") };

const platform = new PlatformStack(app, "ChrispwillPlatform", {
  env,
  domainName: ctx("domainName") ?? "app.chrispwill.com",
  rpId: ctx("rpId") ?? "chrispwill.com",
  githubRepo: ctx("githubRepo"),
  githubAppRepos: (app.node.tryGetContext("githubAppRepos") as string[] | undefined) ?? [],
  githubOidcProviderArn: ctx("githubOidcProviderArn"),
  description: "app.chrispwill.com: login service (Google + passkeys) and app routing",
});

// Apps kept in this repo. Each gets its own stack; add a line per app.
const inRepoApps = [{ appId: "hello", name: "Hello", description: "Proves the app framework works" }];

for (const a of inRepoApps) {
  const stack = new InRepoAppStack(app, `ChrispwillApp-${a.appId}`, { env, ...a });
  stack.node.addDependency(platform);
}

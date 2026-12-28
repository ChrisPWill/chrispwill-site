import { App } from "aws-cdk-lib";
import { AppStack } from "../lib/app-stack.ts";

const app = new App();
const ctx = (key: string) => app.node.tryGetContext(key) as string | undefined;
const appId = ctx("appId")!;

new AppStack(app, `ChrispwillApp-${appId}`, {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: ctx("region") },
  appId,
  name: ctx("appName") ?? appId,
  description: ctx("appDescription") || undefined,
});

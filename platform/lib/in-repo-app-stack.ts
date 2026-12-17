import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { Duration, Stack, type StackProps } from "aws-cdk-lib";
import { Architecture, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction, OutputFormat } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import type { Construct } from "constructs";
import { PlatformApp } from "./platform-app.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

export interface InRepoAppStackProps extends StackProps {
  appId: string;
  name: string;
  description?: string;
  /** Folder under platform/apps/ holding handler.ts. Defaults to appId. */
  folder?: string;
}

/** One stack per app kept in this repo: platform/apps/<folder>/handler.ts. */
export class InRepoAppStack extends Stack {
  constructor(scope: Construct, id: string, props: InRepoAppStackProps) {
    super(scope, id, props);
    const fn = new NodejsFunction(this, "Handler", {
      entry: path.join(here, "../apps", props.folder ?? props.appId, "handler.ts"),
      handler: "handler",
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      logGroup: new LogGroup(this, "Logs", { retention: RetentionDays.THREE_MONTHS }),
      bundling: { format: OutputFormat.ESM, target: "node24", minify: true, sourceMap: true },
    });
    new PlatformApp(this, "App", { appId: props.appId, name: props.name, description: props.description, handler: fn });
  }
}

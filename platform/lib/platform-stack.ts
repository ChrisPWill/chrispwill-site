import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { CfnAuthorizer, DomainName, HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { Certificate, CertificateValidation } from "aws-cdk-lib/aws-certificatemanager";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime, type FunctionProps } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction, OutputFormat } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import { PLATFORM_PARAMS } from "./platform-app.ts";
import type { Construct } from "constructs";

const here = path.dirname(fileURLToPath(import.meta.url));

const COMMON_FN = {
  runtime: Runtime.NODEJS_24_X,
  architecture: Architecture.ARM_64,
  memorySize: 512,
  timeout: Duration.seconds(10),
} satisfies Partial<FunctionProps>;

const BUNDLING = {
  format: OutputFormat.ESM,
  target: "node24",
  minify: true,
  sourceMap: true,
  banner: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
};

export interface PlatformStackProps extends StackProps {
  /** Where the login service is served, e.g. app.chrispwill.com. */
  domainName: string;
  /** WebAuthn relying party ID. Fix it before first use: changing it invalidates every passkey. */
  rpId: string;
  /** owner/name of the GitHub repo allowed to deploy this stack, or undefined for no CI role. */
  githubRepo?: string;
  /** More owner/name repos (e.g. private app repos) whose master branch may deploy with the same role. */
  githubAppRepos?: string[];
  /** ARN of an existing GitHub OIDC provider in the account; one is created when omitted. */
  githubOidcProviderArn?: string;
}

export class PlatformStack extends Stack {
  constructor(scope: Construct, id: string, props: PlatformStackProps) {
    super(scope, id, props);

    const table = new Table(this, "Table", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      sortKey: { name: "sk", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // Holds {"clientId": "...", "clientSecret": "..."} from Google Cloud. Filled in by hand after the first deploy.
    const googleSecret = new Secret(this, "GoogleOAuth", {
      description: `Google OAuth client for ${props.domainName}: {"clientId","clientSecret"}`,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const authFn = new NodejsFunction(this, "AuthFunction", {
      entry: path.join(here, "../auth/lambda.ts"),
      handler: "handler",
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      logGroup: new LogGroup(this, "AuthLogs", { retention: RetentionDays.THREE_MONTHS }),
      environment: {
        ORIGIN: `https://${props.domainName}`,
        RP_ID: props.rpId,
        TABLE_NAME: table.tableName,
        GOOGLE_SECRET_ARN: googleSecret.secretArn,
      },
      bundling: BUNDLING,
    });
    table.grantReadWriteData(authFn);
    googleSecret.grantRead(authFn);
    authFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParametersByPath"],
        // The path itself (what GetParametersByPath is authorised against) and the parameters under it.
        resources: [
          `arn:aws:ssm:${this.region}:${this.account}:parameter${PLATFORM_PARAMS.appsPath.slice(0, -1)}`,
          `arn:aws:ssm:${this.region}:${this.account}:parameter${PLATFORM_PARAMS.appsPath}*`,
        ],
      }),
    );

    // The certificate waits on a DNS record in Cloudflare; see platform/README.md.
    const certificate = new Certificate(this, "Certificate", {
      domainName: props.domainName,
      validation: CertificateValidation.fromDns(),
    });
    const domain = new DomainName(this, "Domain", { domainName: props.domainName, certificate });

    const api = new HttpApi(this, "Api", {
      defaultIntegration: new HttpLambdaIntegration("Auth", authFn),
      defaultDomainMapping: { domainName: domain },
      disableExecuteApiEndpoint: true,
    });
    // Guards every /apps/<appId>/ route: signed in, and granted that app.
    const authorizerFn = new NodejsFunction(this, "AppsAuthorizerFunction", {
      entry: path.join(here, "../auth/authorizer-lambda.ts"),
      handler: "handler",
      ...COMMON_FN,
      logGroup: new LogGroup(this, "AuthorizerLogs", { retention: RetentionDays.THREE_MONTHS }),
      environment: { TABLE_NAME: table.tableName },
      bundling: BUNDLING,
    });
    table.grantReadData(authorizerFn);
    const authorizer = new CfnAuthorizer(this, "AppsAuthorizer", {
      apiId: api.apiId,
      name: "apps-session",
      authorizerType: "REQUEST",
      authorizerUri: `arn:${this.partition}:apigateway:${this.region}:lambda:path/2015-03-31/functions/${authorizerFn.functionArn}/invocations`,
      authorizerPayloadFormatVersion: "2.0",
      enableSimpleResponses: true,
      identitySource: ["$request.header.Cookie"],
      // No caching, so signing out or revoking a grant takes effect at once.
      authorizerResultTtlInSeconds: 0,
    });
    authorizerFn.addPermission("ApiInvoke", {
      principal: new iam.ServicePrincipal("apigateway.amazonaws.com"),
      sourceArn: `arn:${this.partition}:execute-api:${this.region}:${this.account}:${api.apiId}/authorizers/${authorizer.ref}`,
    });

    // Where app stacks (in this repo or another) find the API and the authorizer.
    new StringParameter(this, "HttpApiIdParam", { parameterName: PLATFORM_PARAMS.httpApiId, stringValue: api.apiId });
    new StringParameter(this, "AuthorizerIdParam", { parameterName: PLATFORM_PARAMS.authorizerId, stringValue: authorizer.ref });

    const stage = api.defaultStage!.node.defaultChild as import("aws-cdk-lib/aws-apigatewayv2").CfnStage;
    stage.defaultRouteSettings = { throttlingBurstLimit: 50, throttlingRateLimit: 20 };

    new CfnOutput(this, "DnsTarget", {
      value: domain.regionalDomainName,
      description: `In Cloudflare, add a CNAME for ${props.domainName} pointing here (DNS only, grey cloud).`,
    });
    new CfnOutput(this, "GoogleSecretName", { value: googleSecret.secretName });
    new CfnOutput(this, "TableName", { value: table.tableName });
    new CfnOutput(this, "GoogleRedirectUri", { value: `https://${props.domainName}/auth/google/callback` });

    if (props.githubRepo) {
      this.addGithubDeployRole([props.githubRepo, ...(props.githubAppRepos ?? [])], props.githubOidcProviderArn);
    }
  }

  /** Lets GitHub Actions on master deploy this stack, with no long-lived AWS keys. */
  private addGithubDeployRole(repos: string[], providerArn?: string) {
    const provider = providerArn
      ? iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(this, "GithubOidc", providerArn)
      : new iam.OpenIdConnectProvider(this, "GithubOidc", {
          url: "https://token.actions.githubusercontent.com",
          clientIds: ["sts.amazonaws.com"],
        });
    const role = new iam.Role(this, "GithubDeployRole", {
      description: `Deploys platform and app stacks from master of ${repos.join(", ")}`.slice(0, 1000),
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": repos.map((r) => `repo:${r}:ref:refs/heads/master`),
        },
      }),
    });
    // Only enough to hand over to the CDK bootstrap roles, which do the actual deploy.
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
      }),
    );
    new CfnOutput(this, "GithubDeployRoleArn", {
      value: role.roleArn,
      description: "Save as the AWS_PLATFORM_DEPLOY_ROLE_ARN secret in GitHub.",
    });
  }
}

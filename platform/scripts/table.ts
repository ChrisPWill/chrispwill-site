import { CloudFormationClient, DescribeStacksCommand } from "@aws-sdk/client-cloudformation";

/** The platform table's name: PLATFORM_TABLE, or the stack's TableName output. */
export async function tableName() {
  if (process.env.PLATFORM_TABLE) return process.env.PLATFORM_TABLE;
  const r = await new CloudFormationClient({}).send(new DescribeStacksCommand({ StackName: "ChrispwillPlatform" }));
  const out = r.Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === "TableName")?.OutputValue;
  if (!out) throw new Error("Couldn't find the stack's TableName output; set PLATFORM_TABLE.");
  return out;
}

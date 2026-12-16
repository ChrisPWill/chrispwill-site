// Invites someone by their Google email address.
// Usage: npm run invite -- someone@gmail.com ["Display name"]
// Uses your local AWS credentials and the TABLE_NAME output of the stack
// (looked up automatically, or set PLATFORM_TABLE).
import { CloudFormationClient, DescribeStacksCommand } from "@aws-sdk/client-cloudformation";
import { DynamoStore } from "../auth/dynamo-store.ts";
import { newUserId } from "../auth/routes.ts";
import { ConflictError } from "../auth/store.ts";

const [email, name] = process.argv.slice(2);
if (!email || !email.includes("@")) {
  console.error('Usage: npm run invite -- someone@gmail.com ["Display name"]');
  process.exit(1);
}

async function tableName() {
  if (process.env.PLATFORM_TABLE) return process.env.PLATFORM_TABLE;
  const r = await new CloudFormationClient({}).send(new DescribeStacksCommand({ StackName: "ChrispwillPlatform" }));
  const out = r.Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === "TableName")?.OutputValue;
  if (!out) throw new Error("Couldn't find the stack's TableName output; set PLATFORM_TABLE.");
  return out;
}

try {
  await new DynamoStore(await tableName()).createUser({
    userId: newUserId(),
    email: email.trim().toLowerCase(),
    name,
    createdAt: new Date().toISOString(),
  });
  console.log(`Invited ${email}. They can now sign in with Google at https://app.chrispwill.com`);
} catch (e) {
  if (e instanceof ConflictError) {
    console.log(`${email} is already invited.`);
  } else {
    throw e;
  }
}

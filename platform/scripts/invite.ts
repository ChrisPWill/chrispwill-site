// Invites someone by their Google email address.
// Usage: npm run invite -- someone@gmail.com ["Display name"]
// Uses your local AWS credentials and the TABLE_NAME output of the stack
// (looked up automatically, or set PLATFORM_TABLE).
import { DynamoStore } from "../auth/dynamo-store.ts";
import { newUserId } from "../auth/routes.ts";
import { ConflictError } from "../auth/store.ts";
import { tableName } from "./table.ts";

const [email, name] = process.argv.slice(2);
if (!email || !email.includes("@")) {
  console.error('Usage: npm run invite -- someone@gmail.com ["Display name"]');
  process.exit(1);
}

try {
  await new DynamoStore(await tableName()).createUser({
    userId: newUserId(),
    email: email.trim().toLowerCase(),
    name,
    createdAt: new Date().toISOString(),
  });
  console.log(`Invited ${email}. They can now sign in with Google at https://app.chrispwill.com.`);
  console.log(`Give them apps with: npm run access -- grant ${email} <appId>`);
} catch (e) {
  if (e instanceof ConflictError) {
    console.log(`${email} is already invited.`);
  } else {
    throw e;
  }
}

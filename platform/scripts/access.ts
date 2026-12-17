// Who can use which app.
//   npm run access -- grant someone@gmail.com shopping   (appId "*" = every app, for the owner)
//   npm run access -- revoke someone@gmail.com shopping
//   npm run access -- list someone@gmail.com
// Uses your local AWS credentials (AWS_REGION=eu-west-2).
import { APP_ID_PATTERN } from "../auth/apps.ts";
import { DynamoStore } from "../auth/dynamo-store.ts";
import { tableName } from "./table.ts";

const [command, email, appId] = process.argv.slice(2);
const usage = () => {
  console.error("Usage: npm run access -- grant|revoke <email> <appId|*>   or   npm run access -- list <email>");
  process.exit(1);
};
if (!command || !email) usage();

const store = new DynamoStore(await tableName());
const user = await store.getUserByEmail(email!.trim().toLowerCase());
if (!user) {
  console.error(`${email} isn't invited yet. Run: npm run invite -- ${email}`);
  process.exit(1);
}

switch (command) {
  case "list": {
    const grants = await store.listAccess(user.userId);
    console.log(grants.length ? grants.join("\n") : "(no apps)");
    break;
  }
  case "grant":
  case "revoke": {
    if (!appId || (appId !== "*" && !APP_ID_PATTERN.test(appId))) usage();
    if (command === "grant") await store.grantAccess(user.userId, appId!);
    else await store.revokeAccess(user.userId, appId!);
    console.log(`${command === "grant" ? "Granted" : "Revoked"} ${appId === "*" ? "every app" : appId} for ${email}.`);
    break;
  }
  default:
    usage();
}

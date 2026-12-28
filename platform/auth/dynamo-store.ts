import { DynamoDBClient, TransactionCanceledException, ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { ConflictError, type Flow, type Passkey, type Session, type Store, type User } from "./store.ts";

// Single-table layout (pk / sk):
//   USER#<userId>    PROFILE             the user
//   USER#<userId>    PASSKEY#<credId>    passkey (listing copy)
//   EMAIL#<email>    EMAIL               email -> userId (the invite list)
//   GOOGLE#<sub>     GOOGLE              Google account -> userId
//   CRED#<credId>    CRED                passkey (sign-in copy, holds the live counter)
//   SESSION#<hash>   SESSION             signed-in session, expires via TTL
//   USER#<userId>    ACCESS#<appId>      user may use that app ("*" = every app)
//   FLOW#<id>        FLOW                one in-progress sign-in step, expires via TTL
// "ttl" is the table's TTL attribute; reads also check expiry because TTL deletion is lazy.

const nowSeconds = () => Math.floor(Date.now() / 1000);

export class DynamoStore implements Store {
  private db: DynamoDBDocumentClient;
  constructor(private table: string, client = new DynamoDBClient({})) {
    this.db = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
  }

  private async get(pk: string, sk: string) {
    const r = await this.db.send(new GetCommand({ TableName: this.table, Key: { pk, sk }, ConsistentRead: true }));
    return r.Item ?? null;
  }

  async createUser(user: User) {
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: this.table,
                Item: { pk: `EMAIL#${user.email}`, sk: "EMAIL", userId: user.userId },
                ConditionExpression: "attribute_not_exists(pk)",
              },
            },
            {
              Put: {
                TableName: this.table,
                Item: { pk: `USER#${user.userId}`, sk: "PROFILE", ...user },
                ConditionExpression: "attribute_not_exists(pk)",
              },
            },
          ],
        }),
      );
    } catch (e) {
      if (e instanceof TransactionCanceledException) throw new ConflictError("already invited");
      throw e;
    }
  }

  async getUser(userId: string) {
    const item = await this.get(`USER#${userId}`, "PROFILE");
    if (!item) return null;
    const { pk: _pk, sk: _sk, ...user } = item;
    return user as User;
  }

  async getUserByEmail(email: string) {
    const item = await this.get(`EMAIL#${email}`, "EMAIL");
    return item ? this.getUser(item.userId) : null;
  }

  async getUserByGoogleSub(sub: string) {
    const item = await this.get(`GOOGLE#${sub}`, "GOOGLE");
    return item ? this.getUser(item.userId) : null;
  }

  async linkGoogle(userId: string, sub: string) {
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: this.table,
                Item: { pk: `GOOGLE#${sub}`, sk: "GOOGLE", userId },
                ConditionExpression: "attribute_not_exists(pk)",
              },
            },
            {
              Update: {
                TableName: this.table,
                Key: { pk: `USER#${userId}`, sk: "PROFILE" },
                UpdateExpression: "SET googleSub = :sub",
                ConditionExpression: "attribute_exists(pk) AND attribute_not_exists(googleSub)",
                ExpressionAttributeValues: { ":sub": sub },
              },
            },
          ],
        }),
      );
    } catch (e) {
      if (e instanceof TransactionCanceledException) throw new ConflictError("google link conflict");
      throw e;
    }
  }

  async addPasskey(p: Passkey) {
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: this.table,
                Item: { pk: `CRED#${p.credentialId}`, sk: "CRED", ...p },
                ConditionExpression: "attribute_not_exists(pk)",
              },
            },
            {
              Put: {
                TableName: this.table,
                Item: { pk: `USER#${p.userId}`, sk: `PASSKEY#${p.credentialId}`, ...p },
              },
            },
          ],
        }),
      );
    } catch (e) {
      if (e instanceof TransactionCanceledException) throw new ConflictError("passkey exists");
      throw e;
    }
  }

  async getPasskey(credentialId: string) {
    const item = await this.get(`CRED#${credentialId}`, "CRED");
    if (!item) return null;
    const { pk: _pk, sk: _sk, ...p } = item;
    return p as Passkey;
  }

  async listPasskeys(userId: string) {
    const r = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
        ExpressionAttributeValues: { ":pk": `USER#${userId}`, ":sk": "PASSKEY#" },
      }),
    );
    return (r.Items ?? []).map(({ pk: _pk, sk: _sk, ...p }) => p as Passkey);
  }

  async recordPasskeyUse(credentialId: string, counter: number, usedAt: string) {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk: `CRED#${credentialId}`, sk: "CRED" },
        UpdateExpression: "SET #c = :c, lastUsedAt = :u",
        ExpressionAttributeNames: { "#c": "counter" },
        ExpressionAttributeValues: { ":c": counter, ":u": usedAt },
      }),
    );
  }

  async putSession(tokenHash: string, s: Session) {
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { pk: `SESSION#${tokenHash}`, sk: "SESSION", ...s, ttl: s.expiresAt },
      }),
    );
  }

  async getSession(tokenHash: string) {
    const item = await this.get(`SESSION#${tokenHash}`, "SESSION");
    if (!item || item.expiresAt <= nowSeconds()) return null;
    return { userId: item.userId, expiresAt: item.expiresAt } as Session;
  }

  async deleteSession(tokenHash: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: { pk: `SESSION#${tokenHash}`, sk: "SESSION" } }));
  }

  async grantAccess(userId: string, appId: string) {
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { pk: `USER#${userId}`, sk: `ACCESS#${appId}`, appId, grantedAt: new Date().toISOString() },
      }),
    );
  }

  async revokeAccess(userId: string, appId: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: { pk: `USER#${userId}`, sk: `ACCESS#${appId}` } }));
  }

  async listAccess(userId: string) {
    const r = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
        ExpressionAttributeValues: { ":pk": `USER#${userId}`, ":sk": "ACCESS#" },
      }),
    );
    return (r.Items ?? []).map((i) => String(i.appId)).sort();
  }

  async putFlow(flowId: string, f: Flow) {
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { pk: `FLOW#${flowId}`, sk: "FLOW", ...f, ttl: f.expiresAt },
        ConditionExpression: "attribute_not_exists(pk)",
      }),
    );
  }

  async takeFlow(flowId: string) {
    try {
      const r = await this.db.send(
        new DeleteCommand({
          TableName: this.table,
          Key: { pk: `FLOW#${flowId}`, sk: "FLOW" },
          ReturnValues: "ALL_OLD",
          ConditionExpression: "attribute_exists(pk)",
        }),
      );
      const item = r.Attributes;
      if (!item || item.expiresAt <= nowSeconds()) return null;
      const { pk: _pk, sk: _sk, ttl: _ttl, ...flow } = item;
      return flow as Flow;
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return null;
      throw e;
    }
  }
}

import { GetParametersByPathCommand, type SSMClient } from "@aws-sdk/client-ssm";
import { describe, expect, it } from "vitest";
import { SsmAppRegistry } from "../auth/apps.ts";

describe("SsmAppRegistry", () => {
  it("asks SSM for the apps path without a trailing slash and reads each app", async () => {
    const calls: GetParametersByPathCommand[] = [];
    const ssm = {
      async send(cmd: GetParametersByPathCommand) {
        calls.push(cmd);
        return {
          Parameters: [
            { Name: "/chrispwill/apps/hello", Value: JSON.stringify({ name: "Hello", description: "Hi" }) },
            { Name: "/chrispwill/apps/Bad_Id", Value: "{}" },
            { Name: "/chrispwill/apps/broken", Value: "not json" },
          ],
        };
      },
    } as unknown as SSMClient;
    const apps = await new SsmAppRegistry(ssm).list();
    expect(calls[0]!.input.Path).toBe("/chrispwill/apps");
    expect(apps).toEqual([
      { appId: "broken", name: "broken" },
      { appId: "capital", name: "Capital", description: "Private financial planning (synthetic test data)", tailnet: { healthy: false } },
      { appId: "hello", name: "Hello", description: "Hi" },
    ]);
  });
});

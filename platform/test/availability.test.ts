import { describe, expect, it } from "vitest";
import { appDestination, SsmAppRegistry, type AppInfo } from "../auth/apps.ts";
import type { SSMClient } from "@aws-sdk/client-ssm";
import { homePage } from "../auth/pages.ts";

const now = Date.now();
const capital: AppInfo = {
  appId: "capital", name: "Capital", tailnet: {
    url: "https://test-host.example.ts.net", healthy: true, lastSeen: now,
  },
};

describe("private host availability", () => {
  it("keeps hosted apps independent and opens a fresh Tailnet heartbeat", () => {
    expect(appDestination({ appId: "hello", name: "Hello" }, now).url).toBe("/apps/hello");
    expect(appDestination(capital, now).url).toBe("https://test-host.example.ts.net/capital");
  });
  it("reports missing, stale and failed heartbeats and rejects untrusted destinations", () => {
    expect(appDestination({ ...capital, tailnet: { healthy: false } }, now).reason).toContain("not configured");
    expect(appDestination(capital, now + 120_000).reason).toContain("offline");
    expect(appDestination({ ...capital, tailnet: { ...capital.tailnet!, healthy: false } }, now).reason).toContain("unavailable");
    expect(appDestination({ ...capital, tailnet: { ...capital.tailnet!, url: "https://example.com" } }, now).url).toBeUndefined();
  });
  it("retains Capital when the test host has never registered", async () => {
    const ssm = { send: async () => ({ Parameters: [] }) } as unknown as SSMClient;
    const [app] = await new SsmAppRegistry(ssm).list();
    expect(app?.appId).toBe("capital");
    expect(appDestination(app!, now).reason).toContain("not configured");
  });
  it("uses the AWS modification time rather than a timestamp supplied by a host", async () => {
    const ssm = { send: async () => ({ Parameters: [{
      Name: "/chrispwill/apps/capital",
      Value: JSON.stringify({ name: "Capital", kind: "tailnet", url: capital.tailnet!.url, healthy: true, lastSeen: now }),
      LastModifiedDate: new Date(now - 121_000),
    }] }) } as unknown as SSMClient;
    const [app] = await new SsmAppRegistry(ssm).list();
    expect(appDestination(app!, now).reason).toContain("offline");
  });
  it("renders the unavailable app and leaves hosted links usable", () => {
    const html = homePage("nonce", { userId: "test", email: "test@example.invalid", createdAt: "" }, [], [
      { ...capital, tailnet: { ...capital.tailnet!, lastSeen: now - 121_000 } },
      { appId: "hello", name: "Hello" },
    ]);
    expect(html).toContain("Capital");
    expect(html).toContain("Unavailable");
    expect(html).not.toContain("https://test-host.example.ts.net");
    expect(html).toContain('href="/apps/hello"');
  });
});

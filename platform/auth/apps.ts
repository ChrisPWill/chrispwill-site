import { GetParametersByPathCommand, SSMClient } from "@aws-sdk/client-ssm";

// Apps register themselves by writing an SSM parameter
// /chrispwill/apps/<appId> = {"name": "...", "description": "..."}.
// Each app is served under https://app.chrispwill.com/apps/<appId>/.

export const APPS_PARAMETER_PATH = "/chrispwill/apps/";
export const APP_ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

export const APP_ICON_PATTERN = /^[a-z0-9-]+\.png$/;

export interface AppInfo {
  appId: string;
  name: string;
  description?: string;
  /** File name of the app's own icon, served by the app without sign-in. Unset: a generated one. */
  icon?: string;
  tailnet?: { url?: string; healthy: boolean; lastSeen?: number };
}

const HEARTBEAT_TTL_MS = 120_000;

export function appDestination(app: AppInfo, now = Date.now()): { url?: string; reason?: string } {
  if (!app.tailnet) return { url: `/apps/${app.appId}` };
  const { url, healthy, lastSeen } = app.tailnet;
  const parsed = URL.parse(url ?? "");
  if (!parsed || parsed.protocol !== "https:" || !parsed.hostname.endsWith(".ts.net") ||
      parsed.port || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    return { reason: "Private test host is not configured." };
  }
  if (lastSeen === undefined || !Number.isFinite(lastSeen) || lastSeen > now || now - lastSeen >= HEARTBEAT_TTL_MS) {
    return { reason: "Test host is offline or has stopped reporting." };
  }
  if (!healthy) return { reason: "Capital or its private network connection is unavailable." };
  return { url: new URL(app.appId === "capital" ? "/capital" : "/", parsed).href };
}

export interface AppRegistry {
  list(): Promise<AppInfo[]>;
}

/** True when the user's grants include this app, or every app ("*"). */
export function canUse(grants: string[], appId: string): boolean {
  return grants.includes("*") || grants.includes(appId);
}

/**
 * Where to go after signing in, if it is a page of one of our apps.
 * Anything else (other sites, odd paths) gives null, so sign-in links can't be used to send people away.
 */
export function safeNext(next: string | undefined, origin: string): { path: string; appId: string } | null {
  if (!next || !next.startsWith("/apps/")) return null;
  const url = URL.parse(next, origin);
  if (!url || url.origin !== origin) return null;
  const m = /^\/apps\/([a-z][a-z0-9-]{1,30})(?:\/|$)/.exec(url.pathname);
  return m ? { path: url.pathname + url.search, appId: m[1]! } : null;
}

/** "ANY /apps/shopping/{proxy+}" -> "shopping" */
export function appIdFromRouteKey(routeKey: string): string | null {
  const m = /^\S+ \/apps\/([a-z][a-z0-9-]{1,30})(?:\/|$)/.exec(routeKey);
  return m ? m[1]! : null;
}

export class SsmAppRegistry implements AppRegistry {
  private cache?: { at: number; apps: AppInfo[] };
  constructor(private ssm = new SSMClient({}), private ttlMs = 60_000) {}

  async list(): Promise<AppInfo[]> {
    if (this.cache && Date.now() - this.cache.at < this.ttlMs) return this.cache.apps;
    const apps: AppInfo[] = [];
    let NextToken: string | undefined;
    do {
      // SSM paths are given without a trailing slash; IAM checks this exact path.
      const r = await this.ssm.send(
        new GetParametersByPathCommand({ Path: APPS_PARAMETER_PATH.slice(0, -1), Recursive: false, NextToken }),
      );
      for (const p of r.Parameters ?? []) {
        const appId = p.Name?.slice(APPS_PARAMETER_PATH.length) ?? "";
        if (!APP_ID_PATTERN.test(appId)) continue;
        try {
          const info = JSON.parse(p.Value ?? "{}");
          apps.push({
            appId, name: String(info.name ?? appId),
            description: typeof info.description === "string" ? info.description : undefined,
            ...(typeof info.icon === "string" && APP_ICON_PATTERN.test(info.icon) ? { icon: info.icon } : {}),
            ...(info.kind === "tailnet" || appId === "capital" ? {
              tailnet: { url: typeof info.url === "string" ? info.url : undefined,
                healthy: info.healthy === true, lastSeen: p.LastModifiedDate?.getTime() },
            } : {}),
          });
        } catch {
          apps.push({ appId, name: appId, ...(appId === "capital" ? { tailnet: { healthy: false } } : {}) });
        }
      }
      NextToken = r.NextToken;
    } while (NextToken);
    if (!apps.some((app) => app.appId === "capital")) {
      apps.push({ appId: "capital", name: "Capital", description: "Private financial planning (synthetic test data)",
        tailnet: { healthy: false } });
    }
    apps.sort((a, b) => a.name.localeCompare(b.name));
    this.cache = { at: Date.now(), apps };
    return apps;
  }
}

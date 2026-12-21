import { GetParametersByPathCommand, SSMClient } from "@aws-sdk/client-ssm";

// Apps register themselves by writing an SSM parameter
// /chrispwill/apps/<appId> = {"name": "...", "description": "..."}.
// Each app is served under https://app.chrispwill.com/apps/<appId>/.

export const APPS_PARAMETER_PATH = "/chrispwill/apps/";
export const APP_ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

export interface AppInfo {
  appId: string;
  name: string;
  description?: string;
}

export interface AppRegistry {
  list(): Promise<AppInfo[]>;
}

/** True when the user's grants include this app, or every app ("*"). */
export function canUse(grants: string[], appId: string): boolean {
  return grants.includes("*") || grants.includes(appId);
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
          apps.push({ appId, name: String(info.name ?? appId), description: info.description });
        } catch {
          apps.push({ appId, name: appId });
        }
      }
      NextToken = r.NextToken;
    } while (NextToken);
    apps.sort((a, b) => a.name.localeCompare(b.name));
    this.cache = { at: Date.now(), apps };
    return apps;
  }
}

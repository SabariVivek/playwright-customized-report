import * as fs from "fs";
import * as path from "path";
import { DEMO_USERS } from "../../data/constants";

/** Add a role here and to UI_ROLES (uiGlobalSetup.ts) to have globalSetup sign it in. */
export type UiRole = "standard";

export const STATE_DIR = path.resolve(__dirname, "../../../playwright/.auth");

/** Sessions outlive a run, so cached state is reused until it ages out. */
export const STATE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export function statePath(role: UiRole): string {
  return path.join(STATE_DIR, `ui-${role}.json`);
}

export function isStateFresh(role: UiRole): boolean {
  try {
    return Date.now() - fs.statSync(statePath(role)).mtimeMs < STATE_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export function ensureStateDir(): void {
  fs.mkdirSync(STATE_DIR, { recursive: true });
}

/** Read at call time. The defaults are the demo site's public practice credentials, not secrets. */
export function credentialsFor(role: UiRole): { username: string; password: string } {
  const username = process.env.UI_USERNAME || DEMO_USERS.standard;
  const password = process.env.UI_PASSWORD || "secret_sauce";
  if (!username || !password) {
    throw new Error(`UI_USERNAME and UI_PASSWORD must be set to sign in the '${role}' role — check your .env.`);
  }
  return { username, password };
}

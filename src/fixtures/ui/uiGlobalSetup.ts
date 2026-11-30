import { chromium } from "@playwright/test";
import { LoginPage } from "../../pages/ui/LoginPage";
import { config } from "../../config/envConfig";
import { credentialsFor, ensureStateDir, isStateFresh, statePath, type UiRole } from "./storageState";

const UI_ROLES: readonly UiRole[] = ["standard"];

/** Signs each role in once per run so UI scenarios start authenticated. Fresh state is reused. */
export async function setupUiAuth(): Promise<void> {
  const stale = UI_ROLES.filter((role) => !isStateFresh(role));
  if (stale.length === 0) {
    console.log(`[ui-auth] reusing cached storageState for: ${UI_ROLES.join(", ")}`);
    return;
  }

  ensureStateDir();
  const browser = await chromium.launch();
  try {
    for (const role of stale) {
      const { username, password } = credentialsFor(role);
      const context = await browser.newContext({ baseURL: config.uiBaseUrl });
      const page = await context.newPage();
      try {
        await new LoginPage(page).signIn(username, password);
        await context.storageState({ path: statePath(role) });
        console.log(`[ui-auth] saved storageState for '${role}'`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

/** Lets globalSetup skip the browser launch when the `ui` project is not part of the run. */
export function needsUiAuthSetup(): boolean {
  const args = process.argv;
  const projects = args
    .flatMap((arg, i) => (arg === "--project" ? [args[i + 1]] : arg.startsWith("--project=") ? [arg.slice(10)] : []))
    .filter((value): value is string => Boolean(value));
  // No --project means Playwright runs every project, `ui` included.
  return projects.length === 0 || projects.includes("ui");
}

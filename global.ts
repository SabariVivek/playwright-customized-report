import { config, testEnv } from "./src/config/envConfig"; // also loads .env
import { needsUiAuthSetup, setupUiAuth } from "./src/fixtures/ui/uiGlobalSetup";

/** Runs once per `playwright test` invocation, before any worker starts. */
export default async function globalSetup(): Promise<void> {
  console.log(`[setup] TEST_ENV=${testEnv} api=${config.apiBaseUrl} ui=${config.uiBaseUrl}`);

  // Shown as "Environment" in the report's execution details.
  process.env.TEST_ENV = testEnv;

  if (needsUiAuthSetup()) {
    await setupUiAuth();
  }
}

import dotenv from "dotenv";
import path from "path";

// Loaded here, not only in playwright.config.ts: imports are hoisted, so this module is evaluated first.
dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

export interface EnvironmentConfig {
  /** Base URL every API endpoint path is appended to. */
  apiBaseUrl: string;
  /** Base URL the UI project's `page.goto("/...")` resolves against. */
  uiBaseUrl: string;
}

export type TestEnv = "DEMO" | "QA" | "STAGE";

/** DEMO points at public practice sites so the template runs out of the box; QA/STAGE are placeholders to fill in. */
const ENVIRONMENTS: Record<TestEnv, EnvironmentConfig> = {
  DEMO: {
    apiBaseUrl: "https://jsonplaceholder.typicode.com",
    uiBaseUrl: "https://www.saucedemo.com",
  },
  QA: {
    apiBaseUrl: "https://api.qa.example.com",
    uiBaseUrl: "https://app.qa.example.com",
  },
  STAGE: {
    apiBaseUrl: "https://api.stage.example.com",
    uiBaseUrl: "https://app.stage.example.com",
  },
};

export function resolveEnvironment(): TestEnv {
  const env = ((process.env.TEST_ENV || "DEMO").toUpperCase() as TestEnv) || "DEMO";
  if (!ENVIRONMENTS[env]) {
    throw new Error(`Unknown TEST_ENV '${env}'. Expected one of: ${Object.keys(ENVIRONMENTS).join(", ")}.`);
  }
  return env;
}

export const testEnv: TestEnv = resolveEnvironment();

export const config: EnvironmentConfig = {
  apiBaseUrl: process.env.API_BASE_URL || ENVIRONMENTS[testEnv].apiBaseUrl,
  uiBaseUrl: process.env.UI_BASE_URL || ENVIRONMENTS[testEnv].uiBaseUrl,
};

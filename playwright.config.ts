import { defineConfig, devices } from "@playwright/test";
import { defineBddProject } from "playwright-bdd";
import { config as envConfig } from "./src/config/envConfig"; // also loads .env
import { statePath } from "./src/fixtures/ui/storageState";
import "./src/utils/reporting/apiCapture"; // attaches every API call a test makes, masked, for the dashboard

/** Hooks and the base fixture are shared, so generated specs import the extended `test`. */
const sharedSteps = ["src/fixtures/hooks/**/*.ts", "src/fixtures/auth/authFixture.ts"];

/** `defineBddProject` namespaces generated specs under `.features-gen/<name>` per project. */
const apiProject = defineBddProject({
  name: "api",
  features: "src/bdd/features/api/**/*.feature",
  steps: ["src/bdd/step_definitions/api/**/*.ts", "src/bdd/step_definitions/common/**/*.ts", ...sharedSteps],
});

const uiProject = defineBddProject({
  name: "ui",
  features: "src/bdd/features/ui/**/*.feature",
  // uiFixture last: it extends the base `test` with the page objects UI steps use.
  steps: [
    "src/bdd/step_definitions/ui/**/*.ts",
    "src/bdd/step_definitions/common/**/*.ts",
    ...sharedSteps,
    "src/fixtures/ui/uiFixture.ts",
  ],
});

/** @see https://playwright.dev/docs/test-configuration */
export default defineConfig({
  /** Signs the UI role in once and saves its storageState. */
  globalSetup: require.resolve("./global"),

  fullyParallel: true,

  /** Per-scenario budget: a BDD scenario is a whole flow. A @timeout:NNN tag raises it for one scenario. */
  timeout: 60_000,

  forbidOnly: !!process.env.CI,

  /** RETRY_COUNT is a pipeline variable, so `??` — `0` is a valid choice. */
  retries: process.env.CI ? Number(process.env.RETRY_COUNT ?? 2) : Number(process.env.RETRY_COUNT ?? 0),

  workers: Number(process.env.WORKERS ?? 4),

  /**
   * `json` feeds the custom dashboard (scripts/report/dashboard-reporter.js), which writes
   * automation-report.html after the run. On CI a JUnit file too, for the MR widget and Slack summary.
   */
  reporter: process.env.CI
    ? [
        ["list"],
        ["junit", { outputFile: "test-results/junit.xml" }],
        ["json", { outputFile: "test-results/results.json" }],
        ["./scripts/report/dashboard-reporter.js"],
      ]
    : [["list"], ["json", { outputFile: "test-results/results.json" }], ["./scripts/report/dashboard-reporter.js"]],

  use: {
    trace: "on-first-retry",
  },

  projects: [
    {
      ...apiProject,
      use: {
        baseURL: envConfig.apiBaseUrl,
      },
    },
    {
      ...uiProject,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: envConfig.uiBaseUrl,
        storageState: statePath("standard"),
        viewport: { width: 1440, height: 900 },
        screenshot: "only-on-failure",
        // Kept only for failures; the dashboard copies them once into automation-report-media/.
        video: "retain-on-failure",
        trace: "retain-on-failure",
        actionTimeout: 15_000,
        navigationTimeout: 30_000,
      },
    },
  ],
});

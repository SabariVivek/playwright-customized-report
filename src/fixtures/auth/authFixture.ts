import { test as base } from "playwright-bdd";
import type { APIRequestContext } from "@playwright/test";
import { SoftAssert } from "../../core/SoftAssert";
import { config } from "../../config/envConfig";

export interface AuthFixtures {
  authToken: string;
  request: APIRequestContext;
  softAssert: SoftAssert;
}

/**
 * The single base `test` for both projects, so a scenario can drive the UI, call the API and assert
 * against Postgres in one place. playwright-bdd must own the base test for spec generation.
 */
export const test = base.extend<AuthFixtures>({
  /** Bearer token for API calls. A @NoAuth scenario gets none, to exercise unauthenticated paths. */
  authToken: async ({}, use, testInfo) => {
    await use(testInfo.tags.includes("@NoAuth") ? "" : (process.env.API_TOKEN ?? ""));
  },

  request: async ({ authToken, playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL: config.apiBaseUrl,
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: {
        Accept: "application/json",
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    await use(context);
    await context.dispose();
  },

  /** Collects non-fatal check failures; `assertAll()` reports them together at scenario end. */
  softAssert: async ({}, use) => {
    const soft = new SoftAssert();
    await use(soft);
    soft.assertAll();
  },
});

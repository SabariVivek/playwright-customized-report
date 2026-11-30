import { createBdd } from "playwright-bdd";
import type { APIResponse } from "@playwright/test";
import { test } from "../../../fixtures/auth/authFixture";
import { apiRequestMethods } from "../../../utils/network/apiRequestMethods";
import { validateResponseTime, validateStatusCode, validateStatusText } from "../../../assert/responseValidation";
import { expect } from "../../../assert/apiSchemaValidation";
import { endpointFor } from "../../../data/endpoints";
import { loadRequestBody, loadSchema } from "../../../data/dataLoader";
import { STATUS_MESSAGES } from "../../../data/constants";
import { COMMON_API_HINTS as HINTS } from "../../../data/failureHints/apiCommon";
import { addRunDetails, explained } from "../../../utils/errors/stepFailure";
import { apiState } from "./apiState";

const { Given, When, Then } = createBdd(test);

// What a failure message lists under RUN DATA: the scenario's last API call.
addRunDetails(() => {
  const last = apiState.response;
  if (!last) return {};
  return {
    "API calls so far": String(apiState.calls),
    "Last API call": `${new URL(last.url()).pathname} → ${last.status()} ${last.statusText()}`,
    "Last request body": apiState.requestBodyKey ?? undefined,
  };
});

/** Reads a dotted path ("address.city", "0.id") out of a parsed body. */
function valueAt(body: unknown, path: string): unknown {
  return path.split(".").reduce<any>((value, key) => (value == null ? undefined : value[key]), body);
}

/** Sends one call, timing it and keeping its response for the Then steps. */
async function send(call: () => Promise<APIResponse>, bodyKey: string | null = null, body?: unknown): Promise<void> {
  const started = Date.now();
  const response = await call();
  apiState.durationMs = Date.now() - started;
  apiState.response = response;
  apiState.calls += 1;
  apiState.requestBodyKey = bodyKey;
  apiState.requestBody = body;
  apiState.responseBody = await response.json().catch(() => undefined);
}

/** Auth and base URL come from the `request` fixture (src/fixtures/auth/authFixture.ts); kept so features read well. */
Given("the API client is ready", () => {});

When("the client sends a GET request to {string}", async ({ $step, request }, endpoint: string) => {
  await explained($step, HINTS.send, () => send(() => apiRequestMethods.get(request, endpointFor(endpoint))));
});

When("the client sends a DELETE request to {string}", async ({ $step, request }, endpoint: string) => {
  await explained($step, HINTS.send, () => send(() => apiRequestMethods.delete(request, endpointFor(endpoint))));
});

When(
  "the client sends a POST request to {string} with request body {string}",
  async ({ $step, request }, endpoint: string, bodyKey: string) => {
    await explained($step, HINTS.send, async () => {
      const body = loadRequestBody(bodyKey);
      await send(() => apiRequestMethods.post(request, endpointFor(endpoint), body), bodyKey, body);
    });
  },
);

When(
  "the client sends a PUT request to {string} with request body {string}",
  async ({ $step, request }, endpoint: string, bodyKey: string) => {
    await explained($step, HINTS.send, async () => {
      const body = loadRequestBody(bodyKey);
      await send(() => apiRequestMethods.put(request, endpointFor(endpoint), body), bodyKey, body);
    });
  },
);

Then("response status code should be {int}", async ({ $step }, statusCode: number) => {
  await explained($step, HINTS.statusCode, async () => validateStatusCode(apiState.last(), statusCode));
});

Then("response status text should be {string}", async ({ $step }, statusText: string) => {
  await explained($step, HINTS.statusText, async () => validateStatusText(apiState.last(), statusText));
});

Then("response message should be {string}", async ({ $step }, message: string) => {
  await explained($step, HINTS.statusMessage, async () =>
    expect(STATUS_MESSAGES[apiState.last().status()]).toBe(message),
  );
});

Then("verify response schema for {string} API", async ({ $step }, schemaName: string) => {
  await explained($step, HINTS.schema, async () => expect(apiState.responseBody).toMatchSchema(loadSchema(schemaName)));
});

Then("response body field {string} should be {string}", async ({ $step }, path: string, expected: string) => {
  await explained($step, HINTS.bodyField, async () =>
    expect(String(valueAt(apiState.responseBody, path)), `response field "${path}"`).toBe(expected),
  );
});

Then("response body should be a list of {int} items", async ({ $step }, count: number) => {
  await explained($step, HINTS.listSize, async () => {
    expect(Array.isArray(apiState.responseBody), "response body should be a list").toBe(true);
    expect(apiState.responseBody).toHaveLength(count);
  });
});

Then("response body should be empty", async ({ $step }) => {
  await explained($step, HINTS.bodyField, async () => expect(apiState.responseBody ?? {}).toEqual({}));
});

Then("response body should echo the request body", async ({ $step }) => {
  await explained($step, HINTS.echo, async () =>
    expect(apiState.responseBody).toMatchObject(apiState.requestBody as Record<string, unknown>),
  );
});

Then("response time should be under {int} ms", async ({ $step }, maxMs: number) => {
  await explained($step, HINTS.responseTime, async () => validateResponseTime(apiState.durationMs, maxMs));
});

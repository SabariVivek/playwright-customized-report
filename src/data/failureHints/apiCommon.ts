import type { StepHint } from "../../utils/errors/stepFailure";

//-----| Checks shared by every API area; import these instead of rewording them |-----//

export const API_TOKEN =
  "A 401 or 403 means the bearer token is wrong or missing; it comes from API_TOKEN in .env (see src/fixtures/auth/authFixture.ts).";
export const API_ENV_DOWN =
  "A 5xx or a connection error means the service is down or restarting in this environment; rerun before treating it as a bug.";
export const API_REQUEST_BODY =
  "A 400 or 422 means the API rejected the request body; compare the body under RUN DATA (src/data/request_body/api) with the response message.";
export const API_LAST_CALL =
  "Assertions read the last API call listed under RUN DATA; if it is not the call the step expects, an earlier step sent a different request.";
export const API_SCHEMA =
  "A schema mismatch means the response shape changed (a field renamed, removed or retyped); the schema files live in src/data/schemas.";
export const API_DB =
  "The value is read from Postgres; the row may not be written yet, or DB_* in .env may point at another environment.";

/** Failure hints of the shared API steps in common.api.steps.ts. */
export const COMMON_API_HINTS = {
  send: {
    does: "send the API request",
    check: [
      "The endpoint key must exist in src/data/endpoints/index.ts (or be a literal path starting with /).",
      "A request body key must name a JSON file in src/data/request_body/api.",
      API_ENV_DOWN,
    ],
  },
  statusCode: {
    does: "get the expected response status code",
    check: [API_LAST_CALL, API_TOKEN, API_REQUEST_BODY, API_ENV_DOWN],
  },
  statusText: {
    does: "get the expected response status text",
    check: [API_LAST_CALL, "The status text follows the status code; if the code is also wrong, look at that first."],
  },
  statusMessage: {
    does: "map the response status to the expected message",
    check: [API_LAST_CALL, "The message comes from STATUS_MESSAGES in src/data/constants.ts."],
  },
  schema: { does: "match the response to its JSON schema", check: [API_SCHEMA, API_LAST_CALL] },
  bodyField: {
    does: "find the expected value in the response body",
    check: [API_LAST_CALL, "Field paths use dots for nesting, e.g. address.city or 0.id for the first item."],
  },
  listSize: { does: "get the expected number of items", check: [API_LAST_CALL, API_SCHEMA] },
  echo: {
    does: "find every sent field echoed back in the response",
    check: [API_LAST_CALL, API_REQUEST_BODY],
  },
  responseTime: {
    does: "get an answer within the time budget",
    check: [
      API_ENV_DOWN,
      "Response times vary between environments; raise the budget in the feature if it is too tight.",
    ],
  },
  db: { does: "read the expected row from the database", check: [API_DB] },
} satisfies Record<string, StepHint>;

import { createBdd } from "playwright-bdd";
import { test } from "../auth/authFixture";
import { apiState } from "../../bdd/step_definitions/common/apiState";
import { postsApi } from "../../pages/api/PostsApi";
import { resetRequestBodies } from "../../data/dataLoader";
import { isDbConfigured } from "../../config/dbConfig";
import { TIMEOUT_TAG } from "../../data/constants";

const { Before } = createBdd(test);

/** Honors a "@timeout:120_000"-style tag on a scenario by overriding the config's per-scenario timeout. */
Before(({ $tags, $testInfo }) => {
  const timeoutTag = $tags.map((tag) => tag.match(TIMEOUT_TAG)).find((match) => match);
  if (timeoutTag) $testInfo.setTimeout(Number(timeoutTag[1].replace(/_/g, "")));
});

/**
 * Skips scenarios tagged `@Skip`: behavior not implemented yet. Reported as skipped rather than excluded,
 * so the gap stays visible. RUN_SKIPPED=1 runs them anyway.
 */
Before({ tags: "@Skip" }, ({ $test }) => {
  $test.skip(process.env.RUN_SKIPPED !== "1", "Tagged @Skip: asserts behavior that is not implemented yet.");
});

/** @DB scenarios need a Postgres connection; without DB_HOST in .env they are skipped, not failed. */
Before({ tags: "@DB" }, ({ $test }) => {
  $test.skip(!isDbConfigured(), "Tagged @DB: set DB_HOST (and DB_*) in .env to run database checks.");
});

/** Clears step-shared state so nothing latched by one scenario leaks into the next. */
Before(() => {
  apiState.reset();
  postsApi.reset();
  resetRequestBodies();
});

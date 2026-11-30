import { createBdd } from "playwright-bdd";
import { test } from "../../../fixtures/auth/authFixture";
import { dbConfig } from "../../../config/dbConfig";
import { dbQueries } from "../../../utils/db/dbQueries";
import { expectColumn, expectColumnPresent, fetchSingleRow, type DbRow } from "../../../assert/dbAssertions";
import { COMMON_API_HINTS as HINTS } from "../../../data/failureHints/apiCommon";
import { explained } from "../../../utils/errors/stepFailure";

const { When, Then } = createBdd(test);

let row: DbRow | null = null;

When("the database server info is queried", async ({ $step }) => {
  await explained($step, HINTS.db, async () => {
    row = await fetchSingleRow(dbConfig.app, dbQueries.serverInfo(), "server info");
  });
});

When("the database echoes {string}", async ({ $step }, value: string) => {
  await explained($step, HINTS.db, async () => {
    row = await fetchSingleRow(dbConfig.app, dbQueries.echo(value), "echo");
  });
});

Then("the row should have a value in {string}", async ({ $step }, column: string) => {
  await explained($step, HINTS.db, async () => expectColumnPresent(row!, column));
});

Then("the row column {string} should be {string}", async ({ $step }, column: string, expected: string) => {
  await explained($step, HINTS.db, async () => expectColumn(row!, column, expected));
});

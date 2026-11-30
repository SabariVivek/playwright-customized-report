import type { PoolConfig } from "pg";
import { expect } from "@playwright/test";
import { queryDb, pollForRow } from "../utils/db/dbClient";
import type { ParameterizedQuery } from "../utils/db/dbQueries";

/** One row from a `SELECT *`, keyed by column name. */
export type DbRow = Record<string, any>;

/**
 * Runs a query that is expected to match exactly one row, and returns it.
 *
 * Asserting on the count rather than reading `rows[0]` blind means a query that matches several
 * rows fails here, instead of silently asserting against an arbitrary one (`SELECT *` without an
 * ORDER BY has no defined row order).
 */
export async function fetchSingleRow(
  dbConfig: PoolConfig,
  query: ParameterizedQuery,
  description = "record",
): Promise<DbRow> {
  const result = await queryDb(dbConfig, query);
  expect(
    result.rowCount,
    `Database should hold exactly 1 ${description} row, but ${result.rowCount ? "several" : "none"} matched ` +
      `(query: ${query.text.trim().split("\n")[0]})`,
  ).toBe(1);
  return result.rows[0];
}

/**
 * Waits for a query to return at least one row, then asserts exactly one and returns it.
 *
 * Use instead of fetchSingleRow when the row is written asynchronously (a queue consumer, a
 * webhook) and may not exist the instant the API call returns.
 */
export async function waitForSingleRow(
  dbConfig: PoolConfig,
  query: ParameterizedQuery,
  description = "record",
  options?: { timeoutMs?: number; intervalMs?: number },
): Promise<DbRow> {
  const result = await pollForRow(dbConfig, query, options);
  expect(
    result.rowCount,
    (result.rowCount
      ? `Database should hold exactly 1 ${description} row, but several matched`
      : `A ${description} row should appear in the database within ` +
        `${(options?.timeoutMs ?? 60_000) / 1000}s, but none did`) + ` (query: ${query.text.trim().split("\n")[0]})`,
  ).toBe(1);
  return result.rows[0];
}

/**
 * Asserts a fetched result contains exactly one row, and returns it.
 *
 * Use when the query was run elsewhere (e.g. a page object returning rows) so the count check
 * still happens in the assertion layer instead of being repeated in every step.
 */
export function expectSingleRow(rows: readonly DbRow[], description = "record"): DbRow {
  expect(rows.length, `expected exactly 1 ${description} row, got ${rows.length}`).toBe(1);
  return rows[0];
}

/**
 * Asserts a column equals the expected value, naming the column in the failure message.
 *
 * The bare `expect(row.foo).toBe(x)` form reports only "expected X received Y", which does not say
 * which column of which row was wrong — unhelpful when a step checks a dozen columns.
 */
export function expectColumn(row: DbRow, column: string, expected: unknown): void {
  expect(row[column], `column "${column}"`).toBe(expected);
}

/**
 * Asserts a column matches one of several accepted values.
 *
 * When several values are legitimately valid (e.g. a status that may still be "pending" or already
 * "complete"), a set of acceptable values is the honest assertion. Prefer the narrowest set that passes.
 */
export function expectColumnOneOf(row: DbRow, column: string, accepted: readonly unknown[]): void {
  // A column absent from the row reads as `undefined`, which would otherwise fail as an ordinary
  // value mismatch and hide the real cause (a misspelled column, or one missing from the SELECT).
  expect(Object.prototype.hasOwnProperty.call(row, column), `column "${column}" is not present in the row`).toBe(true);
  expect(accepted, `column "${column}" (received ${JSON.stringify(row[column])})`).toContain(row[column]);
}

/**
 * Asserts a column matches one of several accepted values, ignoring case.
 *
 * Sources often disagree on casing for the same logical value (e.g. "MasterCard" vs "mastercard"),
 * so comparing case-insensitively is often the intent rather than listing both spellings.
 */
export function expectColumnOneOfIgnoringCase(row: DbRow, column: string, accepted: readonly string[]): void {
  // See expectColumnOneOf: distinguishes "column missing" from "value not accepted".
  expect(Object.prototype.hasOwnProperty.call(row, column), `column "${column}" is not present in the row`).toBe(true);
  const actual = row[column] === null || row[column] === undefined ? row[column] : String(row[column]).toLowerCase();
  expect(
    accepted.map((value) => value.toLowerCase()),
    `column "${column}" (received ${JSON.stringify(row[column])})`,
  ).toContain(actual);
}

/**
 * Asserts a column is non-null and not the empty string.
 *
 * `expect(x).not.toBeNull()` alone passes for undefined — a column absent from the SELECT would
 * slip through — so this checks presence explicitly.
 */
export function expectColumnPresent(row: DbRow, column: string): void {
  expect(row[column] ?? null, `column "${column}" should be present`).not.toBeNull();
  expect(row[column], `column "${column}" should not be empty`).not.toBe("");
}

/**
 * Asserts a column differs from a value, guarding against a vacuous pass.
 *
 * A plain `.not.toBe(x)` succeeds when the column is null/undefined, which makes "the stored value
 * was NOT replaced" assertions pass even if the row is missing the column entirely. This requires
 * the column to be present first, so the inequality is meaningful.
 */
export function expectColumnNot(row: DbRow, column: string, notExpected: unknown): void {
  expectColumnPresent(row, column);
  expect(row[column], `column "${column}" should differ from ${JSON.stringify(notExpected)}`).not.toBe(notExpected);
}

import { Pool, type PoolConfig, type QueryResult } from "pg";
import type { ParameterizedQuery } from "./dbQueries";

export async function queryDb(
  dbConfig: PoolConfig,
  query: ParameterizedQuery,
  { attach = true }: { attach?: boolean } = {},
): Promise<QueryResult> {
  const pool = new Pool(dbConfig);

  if (attach) {
    try {
      await (
        await import("@playwright/test")
      ).test
        .info()
        .attach(query.name ? `DB Query - ${query.name}` : "DB Query", {
          body: JSON.stringify({ text: query.text, values: query.values }, null, 2),
          contentType: "application/json",
        });
    } catch {
      // not inside a Playwright test context — skip the attachment
    }
  }

  try {
    return await pool.query(query.text, query.values);
  } finally {
    await pool.end();
  }
}

interface PollOptions {
  timeoutMs?: number;
  intervalMs?: number;
}

export async function pollForRow(
  dbConfig: PoolConfig,
  query: ParameterizedQuery,
  { timeoutMs = 60000, intervalMs = 3000 }: PollOptions = {},
): Promise<QueryResult> {
  const deadline = Date.now() + timeoutMs;
  let lastResult: QueryResult = { rowCount: 0, rows: [] } as unknown as QueryResult;

  try {
    while (Date.now() < deadline) {
      lastResult = await queryDb(dbConfig, query, { attach: false });
      if (lastResult.rowCount && lastResult.rowCount > 0) {
        return lastResult;
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    return lastResult;
  } finally {
    try {
      await (
        await import("@playwright/test")
      ).test
        .info()
        .attach(query.name ? `DB Query - ${query.name}` : "DB Query", {
          body: JSON.stringify({ text: query.text, values: query.values }, null, 2),
          contentType: "application/json",
        });
    } catch {
      // not inside a Playwright test context — skip the attachment
    }
  }
}

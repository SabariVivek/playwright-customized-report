import type { PoolConfig } from "pg";
import "./envConfig"; // loads .env

/** One Postgres connection per service the suite asserts against; add more keys as needed. */
export interface DbConfigSet {
  app: PoolConfig;
}

export const dbConfig: DbConfigSet = {
  app: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || "postgres",
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  },
};

/** True when a DB host is configured; @DB scenarios are skipped otherwise. */
export function isDbConfigured(): boolean {
  return Boolean(process.env.DB_HOST);
}

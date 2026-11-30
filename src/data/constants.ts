/** Shared constant values. Plain data only, with no `src` imports, so this file cannot introduce an import cycle. */

/** Human-readable name each status code is asserted against by the "response message" step. */
export const STATUS_MESSAGES: Record<number, string> = {
  200: "Success",
  201: "Created",
  204: "No Content",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  500: "Internal Server Error",
};

/** A "@timeout:60_000"-style tag, read by the Before hook to override the per-scenario timeout. */
export const TIMEOUT_TAG = /^@timeout:([\d_]+)$/;

/** Demo-site users (public practice credentials, not secrets). */
export const DEMO_USERS = {
  standard: "standard_user",
  lockedOut: "locked_out_user",
  problem: "problem_user",
} as const;

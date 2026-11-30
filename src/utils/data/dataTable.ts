import type { DataTable } from "playwright-bdd";

/**
 * Reads a two-column (key | value) Gherkin table into an object, rejecting any key outside `allowed`.
 * Returns an empty object when the step has no table.
 */
export function rowsFromTable(
  table: DataTable | undefined,
  allowed: readonly string[],
  hint = "",
): Record<string, string> {
  if (!table) return {};
  const raw = table.rowsHash();
  const unknown = Object.keys(raw).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new Error(
      `Unsupported field(s) in data table: ${unknown.join(", ")}. Supported: ${allowed.join(", ")}. ${hint}`.trim(),
    );
  }
  return raw;
}

/** A table value as a whole number, or undefined when the field was not given. */
export function toInt(value: string | undefined, field: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n)) throw new Error(`"${field}" must be a whole number, got "${value}".`);
  return n;
}

/** A table value as a boolean ("true" in any casing). */
export function toBool(value: string): boolean {
  return value.trim().toLowerCase() === "true";
}

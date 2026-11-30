import fs from "fs";
import path from "path";
import { FakerData } from "../utils/data/fakerData";

const REQUEST_BODY_DIR = path.resolve(__dirname, "request_body");
const SCHEMA_DIR = path.resolve(__dirname, "schemas");

/** Reads and parses a JSON file by absolute path, with no placeholder substitution. */
export function loadJsonFile(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

/**
 * Placeholders a request-body fixture may contain, each resolved once per fixture key so that
 * re-reading a fixture (to compare against "what was sent") yields the same values.
 */
const PLACEHOLDERS: Record<string, () => string> = {
  "{{firstName}}": FakerData.firstName,
  "{{lastName}}": FakerData.lastName,
  "{{email}}": () => FakerData.email(),
  "{{title}}": FakerData.title,
  "{{paragraph}}": FakerData.paragraph,
  "{{uniqueSuffix}}": FakerData.uniqueSuffix,
};

const resolvedByKey = new Map<string, Record<string, string>>();

function substitute(raw: string, key: string): string {
  let values = resolvedByKey.get(key);
  if (!values) {
    values = Object.fromEntries(Object.entries(PLACEHOLDERS).map(([p, make]) => [p, make()]));
    resolvedByKey.set(key, values);
  }
  return Object.entries(values).reduce((text, [p, v]) => text.split(p).join(v.replace(/"/g, '\\"')), raw);
}

/** Loads a request-body fixture from src/data/request_body/<name>.json, resolving its placeholders. */
export function loadRequestBody(name: string): unknown {
  const relative = name.includes("/") ? name : `api/${name}`;
  const raw = fs.readFileSync(path.join(REQUEST_BODY_DIR, `${relative}.json`), "utf-8");
  return JSON.parse(substitute(raw, relative));
}

/** Forgets resolved placeholder values, so the next scenario gets fresh dummy data. */
export function resetRequestBodies(): void {
  resolvedByKey.clear();
}

/** Loads the JSON Schema used to validate a response body, by schema name without the suffix. */
export function loadSchema(name: string): Record<string, unknown> {
  return loadJsonFile(path.join(SCHEMA_DIR, `${name}.schema.json`)) as Record<string, unknown>;
}

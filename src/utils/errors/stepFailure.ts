import { test } from "@playwright/test";

/** What a Gherkin step is for, in plain words, and where to look when it fails. */
export interface StepHint {
  /** What the step does, completing "Could not …", e.g. "add the product to the cart". */
  does: string;
  /** What to look at when it fails, most likely cause first. */
  check: string[];
}

/** A labelled value describing what the run has created so far, e.g. `order id` → `421337`. */
type RunDetails = () => Record<string, string | undefined>;

const runDetailProviders: RunDetails[] = [];

/** Adds the values a failure message lists under RUN DATA; each provider is read when a step fails. */
export function addRunDetails(provider: RunDetails): void {
  runDetailProviders.push(provider);
}

/** When each scenario's first explained step started, by test id; Before hooks and waits ahead of it are not counted. */
const firstStepStarts = new Map<string, number>();

const ANSI = /\u001b\[[0-9;]*m/g;
const plain = (text: string): string => text.replace(ANSI, "");
const indent = (text: string, by = "  "): string =>
  text
    .split("\n")
    .map((line) => (line.trim() ? `${by}${line}` : ""))
    .join("\n");

function duration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return minutes ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

/** Playwright's raw wording, for a failure with no custom message, in plain words. */
const PLAIN_WORDING: [RegExp, (match: RegExpMatchArray) => string][] = [
  [
    /^page\.waitForResponse: Timeout (\d+)ms/,
    (m) => `The server never answered the page's request within ${+m[1] / 1000}s.`,
  ],
  [/^page\.waitForEvent: Timeout (\d+)ms.*"page"/, (m) => `No new tab opened within ${+m[1] / 1000}s.`],
  [
    /^(?:locator|page)\.(click|fill|check|press|selectOption)\b.*Timeout (\d+)ms/,
    (m) =>
      `Could not ${m[1] === "selectOption" ? "select an option in" : m[1]} the element within ${+m[2] / 1000}s; it never became available.`,
  ],
  [/^page\.goto: .*Timeout (\d+)ms/, (m) => `The page did not load within ${+m[1] / 1000}s.`],
  [
    /^(?:page\.goto|apiRequestContext\.\w+): .*(ECONNREFUSED|ENOTFOUND|ECONNRESET)/,
    (m) => `The server could not be reached (${m[1]}); the environment may be down.`,
  ],
  [
    /^apiRequestContext\.(\w+): .*Timeout (\d+)ms/,
    (m) => `The API did not answer the ${m[1].toUpperCase()} request within ${+m[2] / 1000}s.`,
  ],
  [/^expect\(received\)\.\w+\(/, () => "A value the step checks did not match what it expects."],
  [/^Test timeout of (\d+)ms exceeded/, (m) => `The scenario ran out of time (${+m[1] / 60_000} minutes).`],
];

function plainWording(headline: string): string {
  for (const [pattern, describe] of PLAIN_WORDING) {
    const match = headline.match(pattern);
    if (match) return describe(match);
  }
  return headline;
}

/** The first line of the original error in plain words, plus the Locator/Expected/Received lines Playwright prints. */
function whatFailed(message: string): string {
  const lines = message.split("\n").map((line) => line.trim());
  const headline = (lines.find(Boolean) ?? "Unknown failure").replace(/^Error:\s*/, "");
  const details = lines.filter((line) => /^(Locator|Expected|Received)\b/.test(line));
  return [plainWording(headline), ...details].join("\n");
}

function runDataLines(): string {
  const entries = runDetailProviders.flatMap((provider) => {
    try {
      return Object.entries(provider());
    } catch {
      return [];
    }
  });
  const lines = entries.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
  return lines.length ? lines.join("\n") : "Nothing created yet";
}

/** A step failure explained for the reader: what failed, when, what to check, the run's data and the original error. */
export class StepFailureError extends Error {
  constructor(
    readonly stepTitle: string,
    readonly hint: StepHint,
    readonly original: unknown,
    readonly failedAt: Date,
    readonly sinceFirstStepMs: number,
  ) {
    const originalMessage = plain(original instanceof Error ? original.message : String(original));
    super(
      [
        `Could not ${hint.does}.`,
        "",
        "WHAT FAILED",
        indent(whatFailed(originalMessage)),
        "",
        "WHEN",
        `  Step: ${stepTitle}`,
        `  At:   ${failedAt
          .toISOString()
          .replace("T", " ")
          .replace(/\.\d+Z$/, " UTC")} (${duration(sinceFirstStepMs)} after the first step)`,
        "",
        "WHAT TO CHECK",
        ...hint.check.map((item) => `  - ${item}`),
        "",
        "RUN DATA",
        indent(runDataLines()),
        "",
        "ORIGINAL ERROR",
        indent(originalMessage),
      ].join("\n"),
    );
    this.name = "StepFailureError";
    // Keeps the original frames, so the report still points at the line that failed.
    const frames = original instanceof Error ? (original.stack ?? "").split("\n").filter((l) => /^\s+at /.test(l)) : [];
    this.stack = [`${this.name}: ${this.message}`, ...frames].join("\n");
  }
}

/** Runs a step's body and re-throws any failure as a StepFailureError carrying the step's hint. */
export async function explained<T>(step: { title: string }, hint: StepHint, body: () => Promise<T>): Promise<T> {
  const info = test.info();
  if (!firstStepStarts.has(info.testId)) firstStepStarts.set(info.testId, Date.now());
  try {
    return await body();
  } catch (error) {
    // A skip, or a failure an inner step already explained, passes through untouched.
    if (error instanceof StepFailureError || info.expectedStatus === "skipped") throw error;
    const now = new Date();
    throw new StepFailureError(step.title, hint, error, now, now.getTime() - firstStepStarts.get(info.testId)!);
  }
}

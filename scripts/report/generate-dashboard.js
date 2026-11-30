/**
 * Fills the KPI / outcome-mix / execution-details / feature-breakdown / failure-cause /
 * suite-shape sections of scripts/report/report-template.html from a Playwright JSON reporter
 * file, and writes the result out as automation-report.html.
 *
 * kpis/outcomes/execution/suites/causes/shape are regenerated — daily still holds illustrative
 * data and is left untouched (see report-template.html for the split).
 */
const fs = require("fs");
const path = require("path");
const { sqlFromQueryAttachment } = require("./sql-format");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

const REPORT_HTML_PATH = path.resolve(__dirname, "../../automation-report.html");
/** Tracked, never written to: every run builds REPORT_HTML_PATH fresh from this. */
const REPORT_TEMPLATE_PATH = path.resolve(__dirname, "report-template.html");

/** Same rendering the JS in automation-report.html/notify-slack.js use — Chrome across projects. */
const BROWSER_LABEL = "Chrome";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `DD-Mon-YYYY, hh:mm AM/PM` in local time, matching the report's existing execution rows. */
function formatTimestamp(date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = MONTHS[date.getMonth()];
  const year = date.getFullYear();
  let hours = date.getHours();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day}-${month}-${year}, ${String(hours).padStart(2, "0")}:${minutes} ${ampm}`;
}

/** `Xm YYs`, floor-rounded — matches the "Suite runtime" KPI's existing format. */
function formatDuration(ms) {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function pct(part, total) {
  return total > 0 ? ((part / total) * 100).toFixed(1) : "0.0";
}

/** Prefix of the test-case ids tagged on scenarios (@TC-101); TEST_ID_PREFIX overrides it, e.g. "QA" for @QA-101. */
const TEST_ID_PREFIX = (process.env.TEST_ID_PREFIX || "TC").replace(/[^A-Za-z0-9_]/g, "");
const TEST_ID_TAG_RE = new RegExp(`^@?${TEST_ID_PREFIX}-?\\d+$`, "i");

/**
 * Known-bug marker for one spec: { known, knownId }. A scenario tagged @Bug-1233 (any letter case,
 * hyphen optional) is a failure already tracked as bug 1233; knownId is that number, shown in the
 * report's "Bug" pill. No such tag means no marker. The report only shows the pill when the
 * scenario actually failed.
 */
function knownIssueOf(spec) {
  const tags = (spec.tags || []).map((t) => String(t).replace(/^@/, ""));
  const bug = tags.find((t) => /^BUG-?\d+$/i.test(t));
  return bug ? { known: true, knownId: bug.replace(/^BUG-?/i, "") } : { known: false, knownId: "" };
}

/** Every test-case id tag (@TC-####) on one spec, deduplicated, uppercased and without the "@". */
function testIdsOf(spec) {
  return [
    ...new Set(
      (spec.tags || []).filter((t) => TEST_ID_TAG_RE.test(t)).map((t) => String(t).replace(/^@/, "").toUpperCase()),
    ),
  ];
}

/** Counts every test-case id tag across specs, deduplicated — mirrors the "Test IDs automated" KPI. */
function countTestIds(suites) {
  const ids = new Set();
  const walk = (suite) => {
    (suite.specs || []).forEach((spec) => testIdsOf(spec).forEach((tag) => ids.add(tag)));
    (suite.suites || []).forEach(walk);
  };
  (suites || []).forEach(walk);
  return ids.size;
}

/**
 * The feature file a spec belongs to, e.g. ".features-gen/api/src/bdd/features/api/posts/
 * posts.api.feature.spec.js" -> "posts/posts.api". Falls back to the raw file path
 * (minus the .spec.js suffix) when it doesn't match the generated-spec convention, so an
 * unexpected layout still gets a readable (if longer) row instead of crashing the generator.
 */
function featureKeyFor(file) {
  const m = file.match(/features[\\/][^\\/]+[\\/](.+)\.feature\.spec\.[jt]sx?$/);
  return m ? m[1].split(/[\\/]/).join("/") : file.replace(/\.spec\.[jt]sx?$/, "");
}

const OUTCOME_OF_PLAYWRIGHT_STATUS = { expected: "pass", unexpected: "fail", flaky: "flaky", skipped: "skip" };

/**
 * Classifies one test the way Playwright itself does, so the rows always add up to the run's
 * stats (which feed the KPI tiles). A test skipped at runtime has expectedStatus "passed", so
 * comparing attempts alone would call it a failure; only without Playwright's own status do we
 * fall back to reading the attempts.
 */
function classifyTest(test) {
  const own = OUTCOME_OF_PLAYWRIGHT_STATUS[test.status];
  if (own) return own;
  if (test.expectedStatus === "skipped") return "skip";
  const results = test.results || [];
  const last = results[results.length - 1];
  if (!last) return "skip";
  if (last.status !== test.expectedStatus) return "fail";
  return results.length > 1 ? "flaky" : "pass";
}

/**
 * One attempt as a bar on its worker's timeline: which parallel slot ran it, when, and how it ended.
 * Skipped attempts never ran on a worker, so they have no bar. A pass that followed a failed attempt is flaky.
 */
function timelineEntry(res, attempt, attempts, outcome) {
  if (!res || res.status === "skipped" || !res.startTime) return null;
  const w = res.parallelIndex ?? res.workerIndex;
  if (typeof w !== "number" || w < 0) return null;
  const failed = res.status !== "passed";
  return {
    w,
    t: new Date(res.startTime).getTime(),
    d: res.duration || 0,
    s: failed ? "failed" : outcome === "flaky" ? "flaky" : "passed",
    a: attempt,
    n: attempts,
  };
}

/** Every test's duration across its attempts, summed — retries cost real wall-clock time too. */
function totalDuration(test) {
  return (test.results || []).reduce((sum, r) => sum + (r.duration || 0), 0);
}

/** Strips Playwright's ANSI colour codes from an error message/stack/snippet. */
function cleanAnsi(text) {
  return (text || "").replace(new RegExp(String.fromCharCode(27) + "\\[[0-9;]*m", "g"), "");
}

/** `relative/path.ts:line:col` for a Playwright error location, so a reader knows exactly
 * where the assertion lives without repo_root noise. */
function locationOf(error, repoRoot) {
  const loc = error?.location;
  if (!loc?.file) return "";
  const rel = path.relative(repoRoot, loc.file).split(path.sep).join("/");
  return `${rel}:${loc.line}:${loc.column}`;
}

/** The BDD steps of one attempt, nested sub-steps included. A step carries its own `error`
 * (message + source snippet + location) only when it's the one that actually failed —
 * everything ahead of it in the list still passed. The plain JSON reporter never records a
 * *passing* step's own source location (only `title`/`duration`) — that per-step location
 * Playwright's own HTML report shows comes from its richer internal report format, not this
 * data source, so it's simply absent here rather than guessed at. */
function stepsOf(result, repoRoot) {
  const walk = (steps) =>
    (steps || []).map((step) => ({
      title: step.title,
      ms: step.duration || 0,
      ok: !step.error,
      error: step.error ? cleanAnsi(step.error.message).split("\n")[0].trim() : "",
      snippet: step.error?.snippet ? cleanAnsi(step.error.snippet) : "",
      location: step.error ? locationOf(step.error, repoRoot) : "",
      steps: walk(step.steps),
    }));
  return walk(result?.steps);
}

/**
 * Attachments come in three shapes: inline text (console/API/DB logs), images/video
 * (screenshot on failure, video on failure — real, renderable media), and archives
 * (trace.zip) that need Playwright's own trace viewer to actually view, but can still be
 * downloaded directly — Playwright's own report offers exactly that download, separate
 * from viewing. `error-context.md` is skipped outright: it's Playwright's own AI-assist
 * file, and duplicates the error/snippet this generator already extracts.
 *
 * Media/binaries are never base64-embedded into automation-report.html — that's exactly the
 * mistake Playwright's own HTML report avoids: it keeps index.html a stable ~1MB and writes
 * every trace/screenshot/video out to a sibling data/ folder instead. This copies that
 * pattern: files are copied into mediaDir (a folder next to the generated report) and
 * referenced by a relative path, so a UI-heavy run with many failures doesn't inflate the
 * HTML itself.
 */
const BINARY_CONTENT_RE = /^(image|video|audio|font)\/|zip|octet-stream|pdf/i;
const MEDIA_CONTENT_RE = /^(image|video)\//i;
const MEDIA_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "video/webm": ".webm",
  "video/mp4": ".mp4",
  "application/zip": ".zip",
  "application/pdf": ".pdf",
};

/** Content type src/utils/reporting/apiCapture.ts attaches each `request.*` call under. */
const API_CALL_CONTENT_TYPE = "application/x-api-call";

/** Longest body kept per call, so a large report response can't balloon the HTML. */
const API_BODY_LIMIT = 30000;

function bodyText(body) {
  if (body === undefined || body === null || body === "") return "";
  const text = typeof body === "string" ? body : JSON.stringify(body, null, 2);
  return text.length > API_BODY_LIMIT
    ? `${text.slice(0, API_BODY_LIMIT)}
… truncated (${text.length - API_BODY_LIMIT} more characters)`
    : text;
}

/** The API calls one attempt made, in the shape the panel renders. They were masked when captured
 * (src/utils/reporting/maskSecrets.ts), so what is read here never held a secret. */
function apiCallsOf(result) {
  return (result?.attachments || [])
    .filter((a) => a.contentType === API_CALL_CONTENT_TYPE && a.body)
    .map((a) => {
      try {
        const call = JSON.parse(Buffer.from(a.body, "base64").toString("utf-8"));
        return {
          method: call.method,
          url: call.url,
          status: call.status,
          ms: call.duration,
          requestHeaders: call.requestHeaders || {},
          requestBody: bodyText(call.requestBody),
          responseHeaders: call.responseHeaders || {},
          responseBody: bodyText(call.responseBody),
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function attachmentsOf(result, mediaDir) {
  return (result?.attachments || [])
    .filter((a) => a.name !== "error-context" && a.contentType !== API_CALL_CONTENT_TYPE)
    .map((a) => {
      const contentType = a.contentType || "";
      const isMedia = MEDIA_CONTENT_RE.test(contentType);
      const isBinary = BINARY_CONTENT_RE.test(contentType);
      const isText = !isBinary && !!a.body;

      if (isBinary) {
        // trace.zip and any other non-media binary can't be rendered inline, but it can
        // still be copied out and offered as a plain download — same as Playwright's own
        // report, which lets you download a trace without opening the trace viewer.
        const mediaPath = mediaDir ? copyAttachmentToMedia(a, mediaDir, contentType) : "";
        return {
          name: a.name,
          contentType,
          text: "",
          binary: !mediaPath,
          media: isMedia && !!mediaPath,
          downloadable: !isMedia && !!mediaPath,
          mediaPath,
        };
      }

      let text = "";
      if (isText) {
        text = Buffer.from(a.body, "base64").toString("utf-8");
        if (contentType.includes("json")) {
          try {
            text = JSON.stringify(JSON.parse(text), null, 2);
          } catch {
            /* leave as-is if not valid JSON */
          }
        }
      }
      return {
        name: a.name,
        contentType,
        text,
        sql: isText ? sqlFromQueryAttachment(a.name, text) : "",
        binary: !isText,
        media: false,
        downloadable: false,
      };
    });
}

/** Copies one screenshot/video attachment into mediaDir under a content-addressed name (a
 * hash of its bytes), so identical attachments across a rerun collapse to one file instead
 * of duplicating, and returns the path relative to the report for use as an <img>/<video>
 * src. Returns '' if the source is unreadable (e.g. the run's temp files were since cleaned). */
function copyAttachmentToMedia(attachment, mediaDir, contentType) {
  try {
    const bytes = attachment.body
      ? Buffer.from(attachment.body, "base64")
      : attachment.path
        ? fs.readFileSync(attachment.path)
        : null;
    if (!bytes) return "";
    const ext = MEDIA_EXT[contentType] || path.extname(attachment.path || "") || "";
    const hash = require("crypto").createHash("sha1").update(bytes).digest("hex").slice(0, 16);
    const fileName = `${hash}${ext}`;
    fs.mkdirSync(mediaDir, { recursive: true });
    const dest = path.join(mediaDir, fileName);
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, bytes);
    return `${path.basename(mediaDir)}/${fileName}`;
  } catch {
    return "";
  }
}

const specStepCache = new Map();
/** A row's display name. An outline whose title holds <placeholders> already yields a fully
 * substituted title per Examples row (leading @tags from a "<jira>" cell included), so that title
 * stands alone minus the tags — the ticket is shown in the Test IDs column. Only bare "Example #n"
 * rows need the outline's own title in front. A Scenario inside a Rule also sits under a describe,
 * but it has a real title of its own, so the Rule's name is not prepended. */
function scenarioNameOf(outlineTitle, specTitle) {
  if (!outlineTitle) return specTitle;
  if (/<[^<>\s]+>/.test(outlineTitle)) return specTitle.replace(/^(?:@\S+\s+)+/, "").trim() || specTitle;
  return /^Example #\d+$/.test(specTitle) ? `${outlineTitle} — ${specTitle}` : specTitle;
}
const plannedKey = (outlineTitle, title) => (outlineTitle ? `${outlineTitle} ${title}` : title);

/** Every Given/When/Then/And/But step of each scenario in a generated spec file, keyed by scenario
 * title, with the steps of the Backgrounds it runs first kept apart. The run's own results only list
 * steps that executed, so this is the "planned" side used to show what a failure skipped. Outline rows
 * have their example values already substituted here. */
function plannedStepsBySpec(specFile, repoRoot) {
  const abs = path.resolve(repoRoot, specFile);
  if (!specStepCache.has(abs)) {
    const byTitle = new Map();
    try {
      const code = fs.readFileSync(abs, "utf-8");
      const unquote = (raw) => raw.replace(/\\(['"\\])/g, "$1");
      // A block ends at its own closing line, not at the next test: what follows the last test of a
      // block can be a Rule's Background hook, whose steps would otherwise be counted as this test's.
      const stepsIn = (index, pad, fallbackEnd) => {
        const close = code.indexOf("\n" + pad + "});", index);
        const body = code.slice(index, close === -1 ? fallbackEnd : close);
        return [...body.matchAll(/await (Given|When|Then|And|But)\('((?:[^'\\]|\\.)*)'/g)].map(
          (x) => `${x[1]} ${unquote(x[2])}`,
        );
      };
      // Outline rows are all titled "Example #n", so an outline's rows are keyed under their
      // describe's title too — otherwise two outlines in one file overwrite each other's steps.
      const heads = [...code.matchAll(/^([ \t]*)(test\.describe|test\.beforeEach|test)\('((?:[^'\\]|\\.)*)'/gm)];
      const stack = [];
      const starts = [];
      heads.forEach((m) => {
        const indent = m[1].length;
        while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
        if (m[2] === "test.describe") stack.push({ indent, title: unquote(m[3]), background: [] });
        else if (m[2] === "test.beforeEach") {
          if (unquote(m[3]) === "Background" && stack.length)
            stack[stack.length - 1].background.push(...stepsIn(m.index, m[1], code.length));
        } else
          starts.push({
            index: m.index,
            pad: m[1],
            title: unquote(m[3]),
            outline: stack.length >= 2 ? stack[stack.length - 1].title : "",
            background: stack.flatMap((frame) => frame.background),
          });
      });
      starts.forEach((m, i) => {
        byTitle.set(plannedKey(m.outline, m.title), {
          background: m.background,
          steps: stepsIn(m.index, m.pad, starts[i + 1]?.index ?? code.length),
        });
      });
    } catch {
      /* spec not readable (e.g. cleaned up): nothing to compare against */
    }
    specStepCache.set(abs, byTitle);
  }
  return specStepCache.get(abs);
}

/** Appends a "Not Executed" entry for each planned step the attempt never reached, in order. */
function withUnexecutedSteps(executed, planned) {
  if (!planned?.length) return executed;
  let next = 0;
  const merged = [];
  planned.forEach((title) => {
    if (executed[next]?.title === title) {
      merged.push(executed[next++]);
    } else {
      merged.push({ title, ms: 0, ok: true, notExecuted: true, error: "", snippet: "", location: "", steps: [] });
    }
  });
  return [...merged, ...executed.slice(next)];
}

/** One row per attempt (the original run plus every retry), each carrying its OWN steps,
 * error, location and attachments — Playwright's report shows each attempt as a separate tab
 * with its own full detail, not just the last attempt's, since a flaky test's earlier
 * failures are exactly the useful part. Background steps lead the list, but only when the reporter
 * captured them (`ranBackground`): results.json alone can't tell a passed Background from a skipped one. */
function attemptsOf(test, repoRoot, mediaDir, plannedSteps, ranBackground) {
  return (test.results || []).map((result, i) => {
    const failed = result.status === "failed" || result.status === "timedOut";
    const error = failed ? result.errors?.[0] || result.error : null;
    const background = ranBackground
      ? withUnexecutedSteps(stepsOf({ steps: ranBackground[i] }, repoRoot), plannedSteps?.background).map((step) => ({
          ...step,
          background: true,
        }))
      : [];
    return {
      attempt: i + 1,
      status: result.status,
      ms: result.duration || 0,
      error: error ? errorSummary(error) : "",
      location: error ? locationOf(error, repoRoot) : "",
      steps: [...background, ...withUnexecutedSteps(stepsOf(result, repoRoot), plannedSteps?.steps)],
      attachments: attachmentsOf(result, mediaDir),
      apiCalls: apiCallsOf(result),
    };
  });
}

/** Maps the generator's outcome key to the status string automation-report.html's
 * featureScenarioTable()/STATUS_META expect ("fail" -> "failed", etc). */
const STATUS_LABEL = { pass: "passed", fail: "failed", flaky: "flaky", skip: "skipped" };

/**
 * Root-cause buckets for real failures, matched against the failed attempt's own error
 * message/stack — the same vocabulary the report's (now-removed) fake CAUSE_DETAIL used, so
 * the labels stay meaningful to anyone who saw the illustrative version. Order matters: the
 * first pattern that matches wins, so put narrower/more specific signals first. Anything that
 * matches none of them is "Other" rather than forced into a wrong bucket.
 */
const CAUSE_PATTERNS = [
  { label: "Timeout", re: /timed?\s?out|timeout|exceeded \d+ms|deadline exceeded/i },
  {
    label: "Selector",
    re: /selector|strict mode violation|resolved to \d+ (element|node)s|element (is )?not (visible|attached|found)/i,
  },
  {
    label: "Environment",
    re: /econnrefused|econnreset|enotfound|etimedout|\b(50\d)\b|gateway|tls|ssl|handshake|rate.?limit|service unavailable/i,
  },
  {
    label: "Test data",
    re: /fixture|seed(ed)? (data|account|unit)|already reserved|duplicate key|test data|expired before the run/i,
  },
  { label: "Assertion", re: /expect\(|\btoBe\b|\btoEqual\b|assert|expected .* (but|received|to)/i },
];

/**
 * The assertion header plus its "Expected/Received" (or similar) detail lines, stripped of
 * ANSI colour codes — everything Playwright prints before the code frame and stack trace,
 * which start at the first "    at ..." line. Keeps the actual expected/received values that a
 * bare first-line summary was dropping, without dragging the multi-line source snippet along.
 */
function errorSummary(error) {
  const msg = (error && error.message) || (error && error.value) || "Unknown error";
  const clean = cleanAnsi(msg);
  const bodyLines = clean.split(String.fromCharCode(10));
  const stackLineRe = new RegExp("^\\s*at\\s");
  const stackStart = bodyLines.findIndex(function (line) {
    return stackLineRe.test(line);
  });
  const relevant = stackStart === -1 ? bodyLines : bodyLines.slice(0, stackStart);
  return relevant
    .map(function (l) {
      return l.trim();
    })
    .filter(Boolean)
    .join(String.fromCharCode(10));
}

/** Classifies a failed test's own error text into a root-cause bucket, "Other" if none match. */
function classifyCause(error) {
  const text = ((error && error.message) || "") + " " + ((error && error.stack) || "");
  const hit = CAUSE_PATTERNS.find((p) => p.re.test(text));
  return hit ? hit.label : "Other";
}

/**
 * Walks the suite tree once and rolls every spec up into its feature file: pass/fail/flaky/skip
 * counts, total duration, the distinct test-case ids it covers, and the real per-scenario rows
 * (title, status, retries, duration, PAY tags) for the feature drill-down modal. Also collects
 * every real failure into `failures`, classified by root cause, for the "Why tests fail" panel.
 * Mirrors the shape automation-report.html's tableSuites()/idCell()/scenariosForFeature()
 * already expect, so no rendering code changes.
 */
/** The Gherkin structure of the .feature file behind a generated spec (Feature, Background, Scenarios, Scenario
 * Outlines with their Examples), so the report can lay a feature out the way its source reads. null when the
 * source can't be found or parsed — the report then falls back to a plain scenario list. */
function parseFeatureFile(specFile, repoRoot) {
  try {
    const rel = String(specFile || "")
      .replace(/\\/g, "/")
      .replace(/^\.features-gen\/[^/]+\//, "")
      .replace(/\.spec\.[jt]s$/, "");
    const text = fs.readFileSync(path.resolve(repoRoot, rel), "utf-8");
    const { Parser, AstBuilder, GherkinClassicTokenMatcher } = require("@cucumber/gherkin");
    const { IdGenerator } = require("@cucumber/messages");
    const doc = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher()).parse(text);
    const feature = doc.feature;
    if (!feature) return null;
    const steps = (list) => list.map((st) => ({ keyword: st.keyword.trim(), text: st.text }));
    const tags = (list) => (list || []).map((t) => t.name);
    const out = { name: feature.name, tags: tags(feature.tags), background: null, children: [] };
    for (const child of feature.children) {
      if (child.background) {
        out.background = { name: child.background.name, steps: steps(child.background.steps) };
      } else if (child.scenario) {
        const sc = child.scenario;
        const examples = (sc.examples || []).map((ex) => ({
          name: ex.name,
          tags: tags(ex.tags),
          header: ex.tableHeader ? ex.tableHeader.cells.map((c) => c.value) : [],
          rows: (ex.tableBody || []).map((r) => r.cells.map((c) => c.value)),
        }));
        out.children.push({
          kind: examples.length ? "Scenario Outline" : "Scenario",
          name: sc.name,
          tags: tags(sc.tags),
          steps: steps(sc.steps),
          examples,
        });
      }
    }
    return out;
  } catch {
    return null;
  }
}

// CI sets HISTORY_SCOPE (api, ui or all) so each suite keeps its own file and two pipelines running
// side by side never overwrite one another's. Unset (a local run) keeps the single shared file.
const HISTORY_PATH = path.resolve(
  __dirname,
  `../../automation-history${process.env.HISTORY_SCOPE ? `.${process.env.HISTORY_SCOPE}` : ""}.json`,
);
const HISTORY_RUNS = 10;
/** The History tab shows one box per day for this many days, so the file keeps every run from that window. */
const HISTORY_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_STATUS = { p: "passed", f: "failed", s: "skipped", k: "flaky" };
const HISTORY_CODE = { passed: "p", failed: "f", skipped: "s", flaky: "k" };
/** A failed run keeps this much of its error's first line, for the History tab's hover card. */
const HISTORY_ERROR_CHARS = 200;
/** The CI job that ran this report (0 locally); the History tab links each past day to that job's report artifact. */
const CI_JOB = Number(process.env.CI_JOB_ID) || 0;

/** Earlier runs from the dashboard's own history file ([] when it isn't there, e.g. on a fresh CI checkout).
 * Entries at or after this run's start are dropped: the current run is added from results.json instead, so
 * regenerating the same run never counts it twice. */
function loadRunHistory(beforeMs, historyPath = HISTORY_PATH) {
  try {
    const runs = JSON.parse(fs.readFileSync(historyPath, "utf-8"));
    return Array.isArray(runs) ? runs.filter((r) => r && r.tests && r.time < beforeMs) : [];
  } catch {
    return [];
  }
}

/** Appends this run to the history file (replacing an entry with the same start time), keeping every run from the
 * HISTORY_DAYS days up to the newest one, oldest first. Sorted by time, since regenerating an older run appends it last. */
function saveRunHistory(entry, historyPath = HISTORY_PATH) {
  try {
    let runs = [];
    try {
      const existing = JSON.parse(fs.readFileSync(historyPath, "utf-8"));
      if (Array.isArray(existing)) runs = existing.filter((r) => r && r.time !== entry.time);
    } catch {
      /* first run: no file yet */
    }
    runs.push(entry);
    runs.sort((a, b) => a.time - b.time);
    const cutoff = runs[runs.length - 1].time - HISTORY_DAYS * DAY_MS;
    fs.writeFileSync(historyPath, JSON.stringify(runs.filter((run) => run.time >= cutoff)), "utf-8");
  } catch {
    /* history is a nicety; a read-only checkout must not fail the report */
  }
}

/** Up to the last HISTORY_RUNS results of one scenario, oldest first, ending with the current run. Only runs from the
 * file's HISTORY_DAYS window count, so a suite that runs rarely shows fewer, and one after a long gap shows just this run.
 * Each carries its start time, CI job id (0 = no report to link to) and first error line, as dailyHistoryFor's slots do. */
function historyFor(key, past, current) {
  const earlier = past
    .map((run) => {
      const hit = run.tests[key];
      return hit
        ? {
            t: run.time + (hit[2] || 0) * 1000,
            s: HISTORY_STATUS[hit[0]] || "skipped",
            ms: hit[1] || 0,
            job: run.job || 0,
            err: hit[3] || "",
          }
        : null;
    })
    .filter(Boolean);
  return [...earlier, current].slice(-HISTORY_RUNS);
}

/** One slot per UTC day for the last HISTORY_DAYS days, oldest first, ending on the current run's day: that day's
 * latest result as [status code, ms, start time, CI job id, first error line], or 0 for a day this scenario didn't run.
 * The current run stands for its day. Runs saved before the start offset / job id were recorded fall back to the
 * run's own start time and job 0 (no report link). */
function dailyHistoryFor(key, past, current) {
  const today = Math.floor(current.t / DAY_MS);
  const days = Array(HISTORY_DAYS).fill(0);
  const latest = Array(HISTORY_DAYS).fill(-1);
  past.forEach((run) => {
    const hit = run.tests[key];
    const i = Math.floor(run.time / DAY_MS) - today + HISTORY_DAYS - 1;
    if (hit && i >= 0 && i < HISTORY_DAYS - 1 && run.time > latest[i]) {
      days[i] = [hit[0], hit[1] || 0, run.time + (hit[2] || 0) * 1000, run.job || 0, hit[3] || ""];
      latest[i] = run.time;
    }
  });
  days[HISTORY_DAYS - 1] = [HISTORY_CODE[current.s] || "s", current.ms, current.t, current.job || 0, current.err || ""];
  return days;
}

/**
 * Where a CI job's automation-report.html is served, with "{job}" standing in for the job id; "" outside CI.
 * The Pages address (https://<group>.gitlab.io/-/<project-path>/-/jobs/{job}/artifacts/...)
 * is used whenever GitLab provides it, because the project's /-/jobs/<id>/artifacts/file/ URL redirects there and
 * the redirect drops the #history?t=<scenario> part, landing on the report's front page instead of the scenario.
 */
function reportUrlTemplate(env) {
  const { CI_PAGES_DOMAIN, CI_PROJECT_ROOT_NAMESPACE: root, CI_PROJECT_PATH, CI_PROJECT_URL } = env;
  if (CI_PAGES_DOMAIN && root && CI_PROJECT_PATH && CI_PROJECT_PATH.startsWith(`${root}/`))
    return `https://${root}.${CI_PAGES_DOMAIN}/-/${CI_PROJECT_PATH.slice(root.length + 1)}/-/jobs/{job}/artifacts/automation-report.html`;
  if (CI_PROJECT_URL) return `${CI_PROJECT_URL.replace(/\/+$/, "")}/-/jobs/{job}/artifacts/file/automation-report.html`;
  return "";
}

/** First line of a failure's error, capped so the history file stays small. */
function firstErrorLine(text) {
  const line = (text || "").split("\n")[0].trim();
  return line.length > HISTORY_ERROR_CHARS ? `${line.slice(0, HISTORY_ERROR_CHARS - 1)}…` : line;
}

function buildSuiteRows(
  suites,
  repoRoot = path.resolve(__dirname, "../.."),
  mediaDir = null,
  { past = [], runStart = Date.now(), backgroundSteps = null } = {},
) {
  const runTests = {};
  const byFeature = new Map();
  const failures = [];
  const timeline = [];
  // depth 0 = the file-level suite Playwright wraps every spec file in; depth 1 is the
  // Gherkin Feature itself, whose specs are plain Scenarios and need no prefix. Anything
  // nested deeper is a Scenario Outline: its specs are only the Examples row's own
  // description ("ContactAlias only"), so the outline's own title has to be prepended or
  // every outline's rows would collide under an identical, meaningless scenario name.
  const walk = (suite, depth, outlineTitle, trail = []) => {
    (suite.specs || []).forEach((spec) => {
      const key = featureKeyFor(suite.file || spec.file || "unknown");
      if (!byFeature.has(key)) {
        byFeature.set(key, {
          name: key,
          pass: 0,
          fail: 0,
          flaky: 0,
          skip: 0,
          retries: 0,
          secs: 0,
          testIds: new Set(),
          scenarios: [],
          gherkin: parseFeatureFile(suite.file || spec.file, repoRoot),
        });
      }
      const row = byFeature.get(key);
      const testIds = testIdsOf(spec);
      testIds.forEach((tag) => row.testIds.add(tag));
      const scenarioName = scenarioNameOf(outlineTitle, spec.title);
      const tags = spec.tags || [];
      const { known, knownId } = knownIssueOf(spec);
      (spec.tests || []).forEach((test) => {
        const outcome = classifyTest(test);
        const retries = Math.max((test.results || []).length - 1, 0);
        const ms = totalDuration(test);
        const results = test.results || [];
        const lastResult = results[results.length - 1];
        const lastError = lastResult?.errors?.[0] || lastResult?.error;
        const errorText = outcome === "fail" ? errorSummary(lastError) : "";
        const location = outcome === "fail" ? locationOf(lastError, repoRoot) : "";
        const planned = plannedStepsBySpec(spec.file || suite.file, repoRoot).get(plannedKey(outlineTitle, spec.title));
        const ranBackground = backgroundSteps ? backgroundSteps.get(spec.id) || [] : null;
        const attempts = attemptsOf(test, repoRoot, mediaDir, planned, ranBackground);
        results.forEach((res, i) => {
          const entry = timelineEntry(res, i, results.length, outcome);
          if (entry) timeline.push({ ...entry, sc: scenarioName, f: key, id: spec.id, tcIds: testIds });
        });
        row[outcome] += 1;
        row.retries += retries;
        row.secs += Math.round(ms / 1000);
        const historyKey = `${test.projectName}::${spec.file || suite.file}::${[...trail, spec.title].join(" › ")}`;
        const current = { t: new Date(results[0]?.startTime || runStart).getTime(), s: STATUS_LABEL[outcome], ms };
        const err = firstErrorLine(errorText);
        const history = historyFor(historyKey, past, { ...current, job: CI_JOB, err });
        const days = dailyHistoryFor(historyKey, past, { ...current, job: CI_JOB, err });
        // [status code, ms, start offset from the run's start in seconds, first error line when it failed]
        const offset = Math.max(0, Math.round((current.t - runStart) / 1000));
        runTests[historyKey] = [HISTORY_CODE[STATUS_LABEL[outcome]] || "s", ms, offset, ...(err ? [err] : [])];
        row.scenarios.push({
          feature: key,
          history,
          days,
          scenario: scenarioName,
          status: STATUS_LABEL[outcome],
          retries,
          tcIds: testIds,
          ms,
          testId: spec.id,
          tags,
          known,
          knownId,
          error: errorText,
          location,
          projectName: test.projectName,
          attempts,
        });

        if (outcome === "fail") {
          failures.push({
            feature: key,
            scenario: scenarioName,
            status: STATUS_LABEL[outcome],
            retries,
            error: errorText,
            location,
            cause: classifyCause(lastError),
            tcIds: testIds,
            ms,
            testId: spec.id,
            tags,
            known,
            knownId,
            attempts,
            projectName: test.projectName,
          });
        }
      });
    });
    (suite.suites || []).forEach((sub) =>
      walk(sub, depth + 1, depth >= 1 ? sub.title : null, depth === 0 ? [sub.title] : [...trail, sub.title]),
    );
  };
  (suites || []).forEach((s) => walk(s, 0, null));
  const suiteRows = [...byFeature.values()]
    .map((row) => ({ ...row, testIds: [...row.testIds] }))
    .sort((a, b) => b.pass + b.fail + b.flaky + b.skip - (a.pass + a.fail + a.flaky + a.skip));
  timeline.sort((a, b) => a.t - b.t);
  return { suiteRows, failures, runTests, timeline };
}

/** Real cause buckets and per-bucket failure rows for the "Why tests fail" panel. */
function buildCauseData(failures) {
  const total = failures.length;
  const order = ["Assertion", "Timeout", "Selector", "Environment", "Test data", "Other"];
  const byLabel = new Map(order.map((label) => [label, []]));
  failures.forEach((f) => byLabel.get(f.cause).push(f));

  const colorKeyFor = {
    Assertion: "fail",
    Timeout: "flaky",
    Selector: "cool",
    Environment: "plum",
    "Test data": "ink2",
    Other: "ink3",
  };
  const causes = order
    .filter((label) => label !== "Other" || byLabel.get(label).length > 0)
    .map((label) => {
      const rows = byLabel.get(label);
      return {
        label,
        n: rows.length,
        pct: total ? Math.round((rows.length / total) * 1000) / 10 : 0,
        colorKey: colorKeyFor[label],
        rows,
      };
    });
  return causes;
}

/**
 * Layer split for the "Shape of the suite" pyramid: @Regression, @Smoke, or "Other" for a scenario
 * tagged with neither. Regression is further split by the Playwright project that ran it (API / UI);
 * any other project falls into its own "Unclassified" slice instead of being guessed.
 */
function layerOf(tags) {
  if (tags.includes("Regression")) return "Regression";
  if (tags.includes("Smoke")) return "Smoke";
  return "Other";
}
function areaOf(projectName) {
  if (/^api$/i.test(projectName || "")) return "API";
  if (/^ui$/i.test(projectName || "")) return "UI";
  return "Unclassified";
}

/** Counts every executed test (specs.tests, so Scenario Outline examples count individually —
 * matches how suites[].pass/fail/flaky are already tallied) by layer, Regression by project. */
function buildShapeData(suites) {
  const counts = { Regression: 0, Smoke: 0, Other: 0 };
  const areaCounts = { API: 0, UI: 0, Unclassified: 0 };
  const walk = (suite) => {
    (suite.specs || []).forEach((spec) => {
      const tags = spec.tags || [];
      const layer = layerOf(tags);
      (spec.tests || []).forEach((test) => {
        counts[layer] += 1;
        if (layer === "Regression") areaCounts[areaOf(test.projectName)] += 1;
      });
    });
    (suite.suites || []).forEach(walk);
  };
  (suites || []).forEach(walk);

  const shape = [];
  if (counts.Regression > 0) {
    const split = [
      { label: "API", n: areaCounts.API, colorKey: "cool" },
      { label: "UI", n: areaCounts.UI, colorKey: "plum" },
    ];
    if (areaCounts.Unclassified > 0)
      split.push({ label: "Unclassified", n: areaCounts.Unclassified, colorKey: "ink3" });
    shape.push({ layer: "Regression", n: counts.Regression, colorKey: "pass", split });
  }
  if (counts.Smoke > 0) shape.push({ layer: "Smoke", n: counts.Smoke, colorKey: "flaky" });
  if (counts.Other > 0) shape.push({ layer: "Other", n: counts.Other, colorKey: "fail" });
  return shape;
}

/** Distinct Playwright project names ("api", "ui", ...) that actually ran a test. */
function projectNames(suites) {
  const names = new Set();
  const walk = (suite) => {
    (suite.specs || []).forEach((spec) => {
      (spec.tests || []).forEach((test) => {
        if (test.projectName) names.add(test.projectName);
      });
    });
    (suite.suites || []).forEach(walk);
  };
  (suites || []).forEach(walk);
  return [...names];
}

/** "API", "UI" or "API + UI": which Playwright projects this run executed (api and ui are the project names). */
function runTypeLabel(names) {
  const pretty = [
    ...new Set((names || []).map((n) => (/^(api|ui)$/i.test(n) ? String(n).toUpperCase() : String(n)))),
  ].sort((a, b) => (a === "API" ? -1 : b === "API" ? 1 : a.localeCompare(b)));
  return pretty.length ? pretty.join(" + ") : "Not available";
}

/** Workers actually used by the projects that ran, not the configured ceiling. */
function actualWorkers(config, ranProjectNames) {
  const projects = (config.projects || []).filter((p) => ranProjectNames.includes(p.name));
  const counts = projects.map((p) => p.metadata?.actualWorkers).filter((n) => Number.isFinite(n));
  return counts.length ? Math.max(...counts) : config.workers;
}

/** Builds the three data blocks the report's REPORT object needs, from one results.json. */
function buildReportData(results, mediaDir = null, backgroundSteps = null) {
  const { stats, suites } = results;
  const total = stats.expected + stats.unexpected + stats.skipped;
  const start = new Date(stats.startTime);
  const end = new Date(start.getTime() + stats.duration);

  const kpis = [
    {
      label: "Pass",
      value: String(stats.expected),
      delta: `${pct(stats.expected, total)}% of ${total}`,
      dir: "flat",
      tone: "pass",
      info: "Passed on the first attempt — no retry needed.",
    },
    {
      label: "Fail",
      value: String(stats.unexpected),
      delta: `${pct(stats.unexpected, total)}% of ${total}`,
      dir: "flat",
      tone: "fail",
      info: "Failed on every attempt, including retries. These block the release train.",
    },
    {
      label: "Flaky",
      value: String(stats.flaky),
      delta: `${pct(stats.flaky, total)}% of ${total}`,
      dir: "flat",
      tone: "flaky",
      info: "Passed, but only after a rerun. The same code and data gave both a fail and a pass, so the result cannot be trusted.",
    },
    {
      label: "Skipped",
      value: String(stats.skipped),
      delta: `${pct(stats.skipped, total)}% of ${total}`,
      dir: "flat",
      tone: "flat",
      info: "Never executed — tagged to skip, quarantined, or blocked by an earlier failure.",
    },
    {
      label: "Suite runtime",
      value: formatDuration(stats.duration),
      delta: "",
      dir: "flat",
      tone: "cool",
      info: "Wall-clock time for one full suite run, from first scenario to last.",
    },
    {
      label: "Test IDs automated",
      value: String(countTestIds(suites)),
      delta: `distinct @${TEST_ID_PREFIX}- tags`,
      dir: "flat",
      tone: "plum",
      info: `Distinct test-case ids (@${TEST_ID_PREFIX}-####) that have at least one automated scenario in this run. An id tagged on several scenarios is counted once.`,
    },
  ];

  const outcomes = [
    { label: "Passed", value: stats.expected, colorKey: "pass" },
    { label: "Failed", value: stats.unexpected, colorKey: "fail" },
    { label: "Flaky", value: stats.flaky, colorKey: "flaky" },
    { label: "Skipped", value: stats.skipped, colorKey: "ink3" },
  ];

  const projects = projectNames(suites);
  const execution = [
    { label: "Execution start", value: formatTimestamp(start), tone: "cool" },
    { label: "Execution end", value: formatTimestamp(end), tone: "cool" },
    { label: "Triggered by", value: process.env.CI ? "CI/CD Pipeline" : "Local Execution", tone: "plum" },
    { label: "Test type", value: runTypeLabel(projects), tone: "cool" },
    { label: "Browser", value: BROWSER_LABEL, tone: "cool" },
    { label: "Environment", value: (process.env.TEST_ENV || "DEMO").toUpperCase(), tone: "flaky" },
    { label: "Parallel workers", value: String(actualWorkers(results.config, projects)), tone: "ink" },
  ];

  const { suiteRows, failures, runTests, timeline } = buildSuiteRows(
    suites,
    path.resolve(__dirname, "../.."),
    mediaDir,
    {
      past: loadRunHistory(start.getTime()),
      runStart: start.getTime(),
      backgroundSteps,
    },
  );
  const causes = buildCauseData(failures);
  const shape = buildShapeData(suites);

  const runDate = `${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()}`;
  const runEntry = {
    time: start.getTime(),
    duration: stats.duration || 0,
    passed: stats.expected,
    failed: stats.unexpected,
    flaky: stats.flaky,
    skipped: stats.skipped,
    total: stats.expected + stats.unexpected + stats.flaky + stats.skipped,
    ...(CI_JOB ? { job: CI_JOB } : {}),
    tests: runTests,
  };
  return { kpis, outcomes, execution, projects, suiteRows, causes, shape, timeline, runDate, runEntry };
}

// Everything this emits lands inside an inline <script>. A "</script" (or "<!--") in scenario data -
// an error message quoting HTML, a step's text - would end the script early and spill the rest of
// the data onto the page as raw text. "<" written as the escape u003c is the same string to JS; U+2028/2029 are
// escaped because they are legal in JSON but were line terminators in JS string literals.
const js = (value) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

function renderKpisLiteral(kpis) {
  const rows = kpis.map(
    (k) =>
      `    {label:${js(k.label)}, value:${js(k.value)}, delta:${js(k.delta)}, dir:${js(k.dir)}, tone:${js(k.tone)},\n` +
      `     info:${js(k.info)}}`,
  );
  return `kpis: [\n${rows.join(",\n")}\n  ]`;
}

function renderOutcomesLiteral(outcomes) {
  const rows = outcomes.map((o) => `    {label:${js(o.label)},  value:${o.value}, color:C.${o.colorKey}}`);
  return `outcomes: [\n${rows.join(",\n")}\n  ]`;
}

function renderExecutionLiteral(execution) {
  const rows = execution.map((e) => `    {label:${js(e.label)},  value:${js(e.value)}, tone:${js(e.tone)}}`);
  return `execution: [\n${rows.join(",\n")}\n  ]`;
}

function renderSuitesLiteral(suiteRows) {
  const rows = suiteRows.map(
    (s) =>
      `    {name:${js(s.name)}, pass:${s.pass}, fail:${s.fail}, flaky:${s.flaky}, skip:${s.skip}, ` +
      `retries:${s.retries}, secs:${s.secs}, testIds:${js(s.testIds)}, scenarios:${js(s.scenarios)}, gherkin:${js(s.gherkin || null)}}`,
  );
  return `suites: [\n${rows.join(",\n")}\n  ]`;
}

function renderCausesLiteral(causes) {
  const rows = causes.map(
    (c) => `    {label:${js(c.label)}, pct:${c.pct}, n:${c.n}, color:C.${c.colorKey}, rows:${js(c.rows)}}`,
  );
  return `causes: [\n${rows.join(",\n")}\n  ]`;
}

function renderShapeLiteral(shape) {
  const rows = shape.map((l) => {
    const split = l.split
      ? `, split:[${l.split.map((p) => `{label:${js(p.label)},n:${p.n},color:C.${p.colorKey}}`).join(",")}]`
      : "";
    return `    {layer:${js(l.layer)}, n:${l.n}, color:C.${l.colorKey}${split}}`;
  });
  return `shape: [\n${rows.join(",\n")}\n  ]`;
}

/** Replaces the `kpis:`, `outcomes:` and `execution:` array literals inside `const REPORT = {...}`. */
function patchReportHtml(html, data) {
  const replaceBlock = (source, key, literal) => {
    const startIdx = source.indexOf(`${key}: [`);
    if (startIdx === -1) throw new Error(`Could not find "${key}:" array in the report template`);
    let depth = 0,
      i = source.indexOf("[", startIdx);
    for (; i < source.length; i++) {
      const ch = source[i];
      if (ch === '"' || ch === "'") {
        // skip string contents: scenario data (bodies, snippets) may hold unbalanced brackets
        for (i++; i < source.length && source[i] !== ch; i++) if (source[i] === "\\") i++;
        continue;
      }
      if (source[i] === "[") depth++;
      else if (source[i] === "]") {
        depth--;
        if (depth === 0) break;
      }
    }
    const closeIdx = i;
    return source.slice(0, startIdx) + literal + source.slice(closeIdx + 1);
  };

  let out = html;
  // the test-id prefix the report recognises; matches TEST_ID_PREFIX above
  out = out.replace(/const TICKET_PREFIX="[^"]*";/, `const TICKET_PREFIX=${JSON.stringify(TEST_ID_PREFIX)};`);
  // test-id tags link to this tracker's /browse/<id>; JIRA_BASE_URL overrides the template's placeholder
  if (process.env.JIRA_BASE_URL)
    out = out.replace(
      /const JIRA_BASE="[^"]*";/,
      `const JIRA_BASE=${JSON.stringify(process.env.JIRA_BASE_URL.replace(/\/+$/, ""))};`,
    );
  // History tab and Recent Executions link a past run to its own job's report; no CI variables (a local run), no links
  const reportUrl = reportUrlTemplate(process.env);
  if (reportUrl) out = out.replace(/const CI_REPORT_URL="[^"]*";/, `const CI_REPORT_URL=${JSON.stringify(reportUrl)};`);
  // the header's date tag shows when the run executed, not when the report template was written
  if (data.runDate)
    out = out.replace(/(<li class="t-date">)[^<]*(<\/li>)/, (m, open, close) => open + data.runDate + close);
  // Last block in the template first: replaceBlock searches from the top, so injected scenario data
  // (which may contain text like "causes: [") always sits after the markers still to be found.
  out = replaceBlock(out, "execution", renderExecutionLiteral(data.execution));
  out = replaceBlock(out, "shape", renderShapeLiteral(data.shape));
  out = replaceBlock(out, "timeline", `timeline: ${js(data.timeline || [])}`);
  out = replaceBlock(out, "causes", renderCausesLiteral(data.causes));
  out = replaceBlock(out, "suites", renderSuitesLiteral(data.suiteRows));
  out = replaceBlock(out, "outcomes", renderOutcomesLiteral(data.outcomes));
  out = replaceBlock(out, "kpis", renderKpisLiteral(data.kpis));
  return out;
}

function generate({
  resultsPath,
  reportHtmlPath = REPORT_HTML_PATH,
  templatePath = REPORT_TEMPLATE_PATH,
  backgroundSteps = null,
} = {}) {
  const results = JSON.parse(fs.readFileSync(resultsPath, "utf-8"));
  // sibling folder next to the report, same pattern Playwright's own HTML report uses for
  // its data/ directory — keeps automation-report.html itself from growing with every
  // screenshot/video a UI-heavy run captures.
  const mediaDir = path.join(path.dirname(reportHtmlPath), "automation-report-media");
  const data = buildReportData(results, mediaDir, backgroundSteps);
  saveRunHistory(data.runEntry);

  const html = fs.readFileSync(templatePath, "utf-8");
  fs.writeFileSync(reportHtmlPath, patchReportHtml(html, data), "utf-8");

  return data;
}

if (require.main === module) {
  const resultsPath = process.argv[2] || path.resolve(__dirname, "../../test-results/results.json");
  generate({ resultsPath });
  console.log("automation-report.html generated from the template.");
}

module.exports = {
  buildReportData,
  patchReportHtml,
  formatTimestamp,
  formatDuration,
  countTestIds,
  featureKeyFor,
  classifyTest,
  classifyCause,
  errorSummary,
  cleanAnsi,
  stepsOf,
  attemptsOf,
  attachmentsOf,
  copyAttachmentToMedia,
  locationOf,
  buildSuiteRows,
  dailyHistoryFor,
  reportUrlTemplate,
  saveRunHistory,
  timelineEntry,
  buildCauseData,
  buildShapeData,
  layerOf,
  runTypeLabel,
  areaOf,
  generate,
};

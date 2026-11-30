/**
 * Posts the regression run's scenario totals to Slack, for the daily scheduled pipeline.
 *
 * Counts come from the JUnit report's root `<testsuites>` element, whose attributes Playwright
 * already collapses across retries — a test that fails then passes counts once and is absent
 * from `failures`. That makes the root tag a truthful summary and avoids walking `<testcase>`
 * entries, which do repeat per attempt.
 *
 * Env: SLACK_WEBHOOK_URL (required, CI/CD variable), REPORT_TITLE (defaults to "Automation"), TEST_ENV, TEST_SUITE (defaults to
 * "API" — set to "UI" on a UI-suite schedule so its Slack message doesn't claim to be the API
 * run, or "Both" for a schedule that greps the combined suite, shown as "API + UI"),
 * CI_PROJECT_URL, REGRESSION_JOB_ID (from the regression job's report.env, see .gitlab-ci.yml),
 * CI_PIPELINE_URL, CI_JOB_URL, JUNIT_PATH (defaults to test-results/junit.xml).
 */
const fs = require("fs");

const JUNIT_PATH = process.env.JUNIT_PATH || "test-results/junit.xml";

/** Pulls the numeric attributes off the root `<testsuites>` tag. */
function readSummary(xml) {
  const root = xml.match(/<testsuites\b[^>]*>/);
  if (!root) throw new Error(`No <testsuites> element in ${JUNIT_PATH}`);

  // `\\b` so the pattern reaches RegExp as a word boundary: `tests` must not also match the
  // tail of some other attribute name. A missing attribute is an unrecognised report rather
  // than a zero — defaulting it would turn a parse failure into a false "all green".
  const attr = (name) => {
    const found = root[0].match(new RegExp(`\\b${name}="([^"]*)"`));
    if (!found) throw new Error(`No "${name}" attribute on <testsuites> in ${JUNIT_PATH}`);
    const value = Number(found[1]);
    if (!Number.isFinite(value)) throw new Error(`Non-numeric ${name}="${found[1]}"`);
    return value;
  };

  const total = attr("tests");
  const failed = attr("failures");
  const skipped = attr("skipped");
  const errors = attr("errors");

  return {
    total,
    failed: failed + errors,
    skipped,
    // Whatever is left once failures, errors and skips are removed.
    passed: total - failed - errors - skipped,
    durationMin: (attr("time") / 60).toFixed(1),
  };
}

/** Builds the Block Kit payload. */
function buildMessage(s) {
  const env = process.env.TEST_ENV || "DEMO";
  const title = process.env.REPORT_TITLE || "Automation";
  // "Both" reads as "API + UI" in the title — clearer than the raw variable value when a
  // schedule runs the combined suite instead of grepping just one side.
  const rawSuite = (process.env.TEST_SUITE || "API").trim().toUpperCase();
  const suite = rawSuite === "BOTH" ? "API + UI" : rawSuite;
  // Links straight to *this* job's own report.html artifact, so the link always matches the run
  // this message is about — unlike CI_PAGES_URL, a fixed path the next pipeline's `pages` job
  // overwrites, which made every past Slack message drift to point at "today's" report.
  const reportUrl =
    process.env.REGRESSION_JOB_ID && process.env.CI_PROJECT_URL
      ? `${process.env.CI_PROJECT_URL}/-/jobs/${process.env.REGRESSION_JOB_ID}/artifacts/file/automation-report.html`
      : undefined;
  const pipelineUrl = process.env.CI_PIPELINE_URL || process.env.CI_JOB_URL;
  // Falls back to the pipeline link when REGRESSION_JOB_ID is missing (e.g. a local run).
  const viewUrl = reportUrl || pipelineUrl;

  const executed = s.total - s.skipped;
  const passRate = executed > 0 ? ((s.passed / executed) * 100).toFixed(1) : "0.0";
  const icon = s.failed > 0 ? ":red_circle:" : ":large_green_circle:";
  const verdict = s.failed > 0 ? `${s.failed} failing` : "all green";

  const footer = viewUrl ? `👉 <${viewUrl}|View Report Here>` : null;

  return {
    // Shown in notifications and by clients that ignore blocks.
    text: `${icon} ${title} (${suite}) - Playwright Execution Report - ${env}: ${s.passed}/${executed} passed — ${verdict}`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `${icon === ":red_circle:" ? "🔴" : "🟢"} ${title} (${suite}) - Playwright Execution Report - ${env}`,
          emoji: true,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: (() => {
            const METRIC_COL = "Metric (Scenarios)".length;
            const COUNT_COL = 5;
            const row = (label, count) => `| ${label.padEnd(METRIC_COL)} | ${String(count).padEnd(COUNT_COL)} |`;
            return [
              "```",
              row("Metric (Scenarios)", "Count"),
              `|${"-".repeat(METRIC_COL + 2)}|${"-".repeat(COUNT_COL + 2)}|`,
              row("Executed", executed),
              row("Passed", s.passed),
              row("Failed", s.failed),
              "```",
            ].join("\n");
          })(),
        },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Pass rate*\n${passRate}%` },
          { type: "mrkdwn", text: `*Duration*\n${s.durationMin} min` },
        ],
      },
      footer ? { type: "section", text: { type: "mrkdwn", text: footer } } : null,
    ].filter(Boolean),
  };
}

async function main() {
  const webhook = process.env.SLACK_WEBHOOK_URL;
  if (!webhook) {
    console.error("SLACK_WEBHOOK_URL is not set — add it as a masked CI/CD variable.");
    process.exit(1);
  }

  if (!fs.existsSync(JUNIT_PATH)) {
    console.error(`${JUNIT_PATH} not found — the regression job produced no JUnit report.`);
    process.exit(1);
  }

  const summary = readSummary(fs.readFileSync(JUNIT_PATH, "utf-8"));
  console.log("Parsed summary:", JSON.stringify(summary));

  const response = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildMessage(summary)),
  });

  if (!response.ok) {
    // Slack returns the reason as plain text, e.g. `invalid_payload`, `no_service`.
    throw new Error(`Slack returned ${response.status}: ${await response.text()}`);
  }

  console.log("Slack notification sent.");
}

// Only runs the network call when executed directly (`node scripts/notify-slack.js`), not
// when required by scripts/__tests__/notify-slack.test.js for readSummary/buildMessage.
if (require.main === module) {
  main().catch((error) => {
    console.error("Failed to send Slack notification:", error.message);
    process.exit(1);
  });
}

module.exports = { readSummary, buildMessage };

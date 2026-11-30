const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { dailyHistoryFor, reportUrlTemplate, saveRunHistory } = require("../report/generate-dashboard");

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 9, 27, 12, 0);
const run = (daysAgo, hour, code, ms = 100) => ({
  time: Date.UTC(2026, 9, 27 - daysAgo, hour),
  tests: { k: [code, ms] },
});

test("gives one slot per day for 14 days, ending with the current run", () => {
  const days = dailyHistoryFor("k", [], { t: now, s: "failed", ms: 50 });
  assert.equal(days.length, 14);
  assert.deepEqual(days[13], ["f", 50, now, 0, ""]);
  assert.ok(days.slice(0, 13).every((d) => d === 0));
});

test("keeps each day's latest run, whatever order the file lists them in", () => {
  const days = dailyHistoryFor("k", [run(2, 18, "p"), run(2, 6, "f")], { t: now, s: "passed", ms: 1 });
  assert.deepEqual(days[11], ["p", 100, run(2, 18).time, 0, ""]);
});

test("the current run stands for its own day over earlier runs that day", () => {
  const days = dailyHistoryFor("k", [run(0, 3, "f")], { t: now, s: "passed", ms: 1 });
  assert.deepEqual(days[13], ["p", 1, now, 0, ""]);
});

test("drops runs older than 14 days and runs that didn't include the scenario", () => {
  const other = { time: now - DAY, tests: { other: ["f", 1] } };
  const days = dailyHistoryFor("k", [run(14, 12, "f"), other], { t: now, s: "passed", ms: 1 });
  assert.ok(days.slice(0, 13).every((d) => d === 0));
});

test("stores a flaky run under its own code", () => {
  const days = dailyHistoryFor("k", [run(1, 12, "k")], { t: now, s: "flaky", ms: 1 });
  assert.deepEqual(days[12], ["k", 100, run(1, 12).time, 0, ""]);
  assert.deepEqual(days[13], ["k", 1, now, 0, ""]);
});

test("a past day carries its own start time, CI job and error; the current day carries this run's", () => {
  const past = { time: Date.UTC(2026, 9, 25, 9), job: 4242, tests: { k: ["f", 100, 30, "Expected: 200"] } };
  const days = dailyHistoryFor("k", [past], { t: now, s: "failed", ms: 1, job: 77, err: "Timed out" });
  assert.deepEqual(days[11], ["f", 100, past.time + 30000, 4242, "Expected: 200"]);
  assert.deepEqual(days[13], ["f", 1, now, 77, "Timed out"]);
});

test("a past run links to its job's report on GitLab Pages, falling back to the project's artifact URL", () => {
  const ci = {
    CI_PAGES_DOMAIN: "gitlab.io",
    CI_PROJECT_ROOT_NAMESPACE: "acme",
    CI_PROJECT_PATH: "acme/qa/playwright-customized-report",
    CI_PROJECT_URL: "https://gitlab.com/acme/qa/playwright-customized-report",
  };
  assert.equal(
    reportUrlTemplate(ci),
    "https://acme.gitlab.io/-/qa/playwright-customized-report/-/jobs/{job}/artifacts/automation-report.html",
  );
  assert.equal(
    reportUrlTemplate({ CI_PROJECT_URL: ci.CI_PROJECT_URL }),
    "https://gitlab.com/acme/qa/playwright-customized-report/-/jobs/{job}/artifacts/file/automation-report.html",
  );
  assert.equal(reportUrlTemplate({}), "");
});

test("the history file keeps only the last 14 days, sorted by time, however many runs that is", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "history-")), "history.json");
  const runs = [run(1, 12, "p"), run(20, 12, "p"), run(13, 12, "p"), run(16, 12, "p")];
  fs.writeFileSync(file, JSON.stringify(runs));
  // regenerating an older run appends it last; the newest run still sets the window
  saveRunHistory(run(3, 12, "f"), file);
  const kept = JSON.parse(fs.readFileSync(file, "utf-8")).map((r) => r.time);
  assert.deepEqual(kept, [run(13, 12, "p").time, run(3, 12, "f").time, run(1, 12, "p").time]);
  fs.rmSync(path.dirname(file), { recursive: true });
});

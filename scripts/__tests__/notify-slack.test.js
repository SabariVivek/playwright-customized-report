const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const { readSummary, buildMessage } = require("../notify-slack");

const fixture = (name) => fs.readFileSync(path.join(__dirname, "..", "__fixtures__", name), "utf-8");

test("readSummary: all green", () => {
  const summary = readSummary(fixture("junit-all-green.xml"));
  assert.deepEqual(summary, {
    total: 42,
    failed: 0,
    skipped: 0,
    passed: 42,
    durationMin: (184.532 / 60).toFixed(1),
  });
});

test("readSummary: failures and errors combine, skipped excluded from passed", () => {
  const summary = readSummary(fixture("junit-with-failures.xml"));
  // total 50, failures 3, errors 1, skipped 2 -> passed = 50 - 3 - 1 - 2 = 44
  assert.equal(summary.total, 50);
  assert.equal(summary.failed, 4);
  assert.equal(summary.skipped, 2);
  assert.equal(summary.passed, 44);
});

test("readSummary: everything skipped leaves zero passed, not negative", () => {
  const summary = readSummary(fixture("junit-all-skipped.xml"));
  assert.equal(summary.total, 10);
  assert.equal(summary.skipped, 10);
  assert.equal(summary.passed, 0);
});

test("readSummary: missing attribute on root testsuites throws rather than defaulting to zero", () => {
  assert.throws(() => readSummary(fixture("junit-missing-attribute.xml")), /No "failures" attribute/);
});

test("readSummary: no testsuites element throws", () => {
  assert.throws(() => readSummary("<html></html>"), /No <testsuites> element/);
});

test("readSummary: non-numeric attribute throws", () => {
  const xml = '<testsuites tests="abc" failures="0" skipped="0" errors="0" time="1.0"></testsuites>';
  assert.throws(() => readSummary(xml), /Non-numeric tests="abc"/);
});

test('buildMessage: red icon and "N failing" verdict when failures present', () => {
  const summary = readSummary(fixture("junit-with-failures.xml"));
  const msg = buildMessage(summary);
  assert.match(msg.text, /:red_circle:/);
  assert.match(msg.text, /4 failing/);
});

test('buildMessage: green icon and "all green" verdict when nothing failed', () => {
  const summary = readSummary(fixture("junit-all-green.xml"));
  const msg = buildMessage(summary);
  assert.match(msg.text, /:large_green_circle:/);
  assert.match(msg.text, /all green/);
});

test("buildMessage: defaults suite label to API when TEST_SUITE is unset", () => {
  const original = process.env.TEST_SUITE;
  delete process.env.TEST_SUITE;

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));
    const msg = buildMessage(summary);
    assert.match(msg.text, /Automation \(API\)/);
    assert.match(msg.blocks[0].text.text, /Automation \(API\)/);
  } finally {
    if (original === undefined) delete process.env.TEST_SUITE;
    else process.env.TEST_SUITE = original;
  }
});

test("buildMessage: labels the report with TEST_SUITE so API and UI runs are distinguishable", () => {
  const original = process.env.TEST_SUITE;
  process.env.TEST_SUITE = "UI";

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));
    const msg = buildMessage(summary);
    assert.match(msg.text, /Automation \(UI\)/);
    assert.match(msg.blocks[0].text.text, /Automation \(UI\)/);
  } finally {
    if (original === undefined) delete process.env.TEST_SUITE;
    else process.env.TEST_SUITE = original;
  }
});

test("buildMessage: lowercase TEST_SUITE (as TEST_PROJECT supplies it) renders uppercase", () => {
  const original = process.env.TEST_SUITE;
  process.env.TEST_SUITE = "ui";

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));
    const msg = buildMessage(summary);
    assert.match(msg.text, /Automation \(UI\)/);
    assert.match(msg.blocks[0].text.text, /Automation \(UI\)/);
  } finally {
    if (original === undefined) delete process.env.TEST_SUITE;
    else process.env.TEST_SUITE = original;
  }
});

test('buildMessage: TEST_SUITE="Both" (any case) renders as "API + UI"', () => {
  const original = process.env.TEST_SUITE;

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));

    process.env.TEST_SUITE = "Both";
    assert.match(buildMessage(summary).text, /Automation \(API \+ UI\)/);

    process.env.TEST_SUITE = "BOTH";
    assert.match(buildMessage(summary).text, /Automation \(API \+ UI\)/);
  } finally {
    if (original === undefined) delete process.env.TEST_SUITE;
    else process.env.TEST_SUITE = original;
  }
});

test("buildMessage: pass rate is computed against executed (total - skipped), not total", () => {
  const summary = { total: 10, failed: 0, skipped: 5, passed: 5, durationMin: "1.0" };
  const msg = buildMessage(summary);
  const passRateField = msg.blocks.flatMap((b) => b.fields || []).find((f) => f.text.includes("Pass rate"));
  assert.match(passRateField.text, /100\.0%/);
});

test("buildMessage: pass rate is 0.0% (not NaN or a crash) when everything is skipped", () => {
  const summary = { total: 10, failed: 0, skipped: 10, passed: 0, durationMin: "0.0" };
  const msg = buildMessage(summary);
  const passRateField = msg.blocks.flatMap((b) => b.fields || []).find((f) => f.text.includes("Pass rate"));
  assert.match(passRateField.text, /0\.0%/);
});

test("buildMessage: links to this run's own job artifact, not a path a later pipeline overwrites", () => {
  const originalProjectUrl = process.env.CI_PROJECT_URL;
  const originalJobId = process.env.REGRESSION_JOB_ID;
  process.env.CI_PROJECT_URL = "https://gitlab.com/acme/qa/playwright-customized-report";
  process.env.REGRESSION_JOB_ID = "4242";

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));
    const msg = buildMessage(summary);
    const footer = msg.blocks.at(-1).text.text;
    assert.match(footer, /👉 <[^|]+\|View Report Here>/);
    assert.match(
      footer,
      /https:\/\/gitlab\.com\/acme\/qa\/playwright-customized-report\/-\/jobs\/4242\/artifacts\/file\/automation-report\.html/,
    );
  } finally {
    if (originalProjectUrl === undefined) delete process.env.CI_PROJECT_URL;
    else process.env.CI_PROJECT_URL = originalProjectUrl;
    if (originalJobId === undefined) delete process.env.REGRESSION_JOB_ID;
    else process.env.REGRESSION_JOB_ID = originalJobId;
  }
});

test("buildMessage: falls back to CI_JOB_URL when REGRESSION_JOB_ID and CI_PIPELINE_URL are unset", () => {
  const originalPipelineUrl = process.env.CI_PIPELINE_URL;
  const originalJobUrl = process.env.CI_JOB_URL;
  const originalProjectUrl = process.env.CI_PROJECT_URL;
  const originalJobId = process.env.REGRESSION_JOB_ID;
  delete process.env.CI_PIPELINE_URL;
  delete process.env.CI_PROJECT_URL;
  delete process.env.REGRESSION_JOB_ID;
  process.env.CI_JOB_URL = "https://gitlab.example.com/job/123";

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));
    const msg = buildMessage(summary);
    const footer = msg.blocks.at(-1).text.text;
    assert.match(footer, /👉 <[^|]+\|View Report Here>/);
    assert.match(footer, /https:\/\/gitlab\.example\.com\/job\/123/);
  } finally {
    if (originalProjectUrl === undefined) delete process.env.CI_PROJECT_URL;
    else process.env.CI_PROJECT_URL = originalProjectUrl;
    if (originalJobId === undefined) delete process.env.REGRESSION_JOB_ID;
    else process.env.REGRESSION_JOB_ID = originalJobId;
    if (originalPipelineUrl === undefined) delete process.env.CI_PIPELINE_URL;
    else process.env.CI_PIPELINE_URL = originalPipelineUrl;
    if (originalJobUrl === undefined) delete process.env.CI_JOB_URL;
    else process.env.CI_JOB_URL = originalJobUrl;
  }
});

test("buildMessage: omits report/pipeline links entirely when neither env var is set", () => {
  const originalPipelineUrl = process.env.CI_PIPELINE_URL;
  const originalJobUrl = process.env.CI_JOB_URL;
  const originalProjectUrl = process.env.CI_PROJECT_URL;
  const originalJobId = process.env.REGRESSION_JOB_ID;
  delete process.env.CI_PIPELINE_URL;
  delete process.env.CI_JOB_URL;
  delete process.env.CI_PROJECT_URL;
  delete process.env.REGRESSION_JOB_ID;

  try {
    const summary = readSummary(fixture("junit-all-green.xml"));
    const msg = buildMessage(summary);
    const hasFooterBlock = msg.blocks.some((b) => b.text?.text?.includes("View Report Here"));
    assert.strictEqual(hasFooterBlock, false);
  } finally {
    if (originalPipelineUrl === undefined) delete process.env.CI_PIPELINE_URL;
    else process.env.CI_PIPELINE_URL = originalPipelineUrl;
    if (originalJobUrl === undefined) delete process.env.CI_JOB_URL;
    else process.env.CI_JOB_URL = originalJobUrl;
    if (originalProjectUrl === undefined) delete process.env.CI_PROJECT_URL;
    else process.env.CI_PROJECT_URL = originalProjectUrl;
    if (originalJobId === undefined) delete process.env.REGRESSION_JOB_ID;
    else process.env.REGRESSION_JOB_ID = originalJobId;
  }
});

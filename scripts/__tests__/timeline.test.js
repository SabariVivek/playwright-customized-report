const test = require("node:test");
const assert = require("node:assert");
const { timelineEntry, buildSuiteRows } = require("../report/generate-dashboard");

const res = (status, extra = {}) => ({
  status,
  duration: 1500,
  startTime: "2026-10-19T10:00:00.000Z",
  workerIndex: 7,
  parallelIndex: 2,
  ...extra,
});

test("places an attempt on its parallel slot, not the restarted worker's index", () => {
  const e = timelineEntry(res("passed"), 0, 1, "pass");
  assert.equal(e.w, 2);
  assert.equal(e.d, 1500);
  assert.equal(e.t, Date.parse("2026-10-19T10:00:00.000Z"));
});

test("marks a pass that followed a failed attempt as flaky, and the failed attempt as failed", () => {
  assert.equal(timelineEntry(res("failed"), 0, 2, "flaky").s, "failed");
  assert.equal(timelineEntry(res("passed"), 1, 2, "flaky").s, "flaky");
  assert.equal(timelineEntry(res("passed"), 0, 1, "pass").s, "passed");
});

test("treats a timed-out attempt as failed", () => {
  assert.equal(timelineEntry(res("timedOut"), 0, 1, "fail").s, "failed");
});

test("gives skipped or never-started attempts no bar", () => {
  assert.equal(timelineEntry(res("skipped"), 0, 1, "skip"), null);
  assert.equal(timelineEntry(res("passed", { startTime: undefined }), 0, 1, "pass"), null);
  assert.equal(timelineEntry(res("passed", { parallelIndex: -1, workerIndex: -1 }), 0, 1, "pass"), null);
});

test("collects one timeline entry per attempt, in start order, with the scenario it belongs to", () => {
  const spec = (id, title, results) => ({
    id,
    title,
    file: "a.feature",
    tags: [],
    tests: [{ projectName: "api", expectedStatus: "passed", results }],
  });
  const suites = [
    {
      file: "a.feature",
      specs: [
        spec("s1", "later", [res("passed", { startTime: "2026-10-19T10:00:10.000Z" })]),
        spec("s2", "earlier", [res("failed"), res("passed", { startTime: "2026-10-19T10:00:05.000Z" })]),
      ],
    },
  ];
  const { timeline } = buildSuiteRows(suites, process.cwd());
  assert.deepEqual(
    timeline.map((x) => [x.id, x.a, x.s]),
    [
      ["s2", 0, "failed"],
      ["s2", 1, "flaky"],
      ["s1", 0, "passed"],
    ],
  );
  assert.equal(timeline[0].sc, "earlier");
});

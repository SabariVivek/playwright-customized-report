const test = require("node:test");
const assert = require("node:assert");
const { classifyTest } = require("../report/generate-dashboard");

const attempt = (status) => ({ status });

test("follows Playwright's own status so rows match the run's stats", () => {
  assert.equal(classifyTest({ status: "expected", expectedStatus: "passed", results: [attempt("passed")] }), "pass");
  assert.equal(classifyTest({ status: "unexpected", expectedStatus: "passed", results: [attempt("failed")] }), "fail");
  assert.equal(
    classifyTest({ status: "flaky", expectedStatus: "passed", results: [attempt("failed"), attempt("passed")] }),
    "flaky",
  );
});

test("a test skipped at runtime is a skip, not a failure", () => {
  assert.equal(classifyTest({ status: "skipped", expectedStatus: "passed", results: [attempt("skipped")] }), "skip");
});

test("a pass with extra non-failing attempts is not flaky when Playwright says it passed", () => {
  assert.equal(
    classifyTest({ status: "expected", expectedStatus: "passed", results: [attempt("passed"), attempt("passed")] }),
    "pass",
  );
});

test("falls back to reading the attempts when the report carries no status", () => {
  assert.equal(classifyTest({ expectedStatus: "passed", results: [attempt("failed")] }), "fail");
  assert.equal(classifyTest({ expectedStatus: "skipped", results: [] }), "skip");
});

const test = require("node:test");
const assert = require("node:assert");
const { runTypeLabel } = require("../report/generate-dashboard");

test("names the suite a run executed", () => {
  assert.equal(runTypeLabel(["api"]), "API");
  assert.equal(runTypeLabel(["ui"]), "UI");
});

test("lists both suites, API first, whatever the order they ran in", () => {
  assert.equal(runTypeLabel(["ui", "api"]), "API + UI");
  assert.equal(runTypeLabel(["api", "ui", "api"]), "API + UI");
});

test("says so when no project is known", () => {
  assert.equal(runTypeLabel([]), "Not available");
  assert.equal(runTypeLabel(undefined), "Not available");
});

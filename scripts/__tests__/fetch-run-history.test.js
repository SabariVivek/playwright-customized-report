const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { fetchRunHistory, looksLikeHistory, narrowToScope, namesFor } = require("../../ci/fetch-run-history");

const run = (time, ...keys) => ({ time, tests: Object.fromEntries(keys.map((k) => [k, ["p", 10]])) });
const good = JSON.stringify([run(1, "ui::a.feature::one")]);
const reply = (status, body = "") => ({ ok: status < 400, status, text: async () => body });
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hist-")), "out.json");
const base = { apiUrl: "https://gitlab.test/api/v4", projectId: "7", token: "t", scope: "ui", log: () => {} };

/**
 * Fake GitLab. `refs` maps a ref to its pipelines, newest first. Each pipeline lists its successful
 * jobs as { id, name }; `files` maps "<jobId>/<file>" to the artifact body.
 */
const gitlab =
  (refs, files, seen = []) =>
  async (url, opts) => {
    assert.equal(opts.headers["JOB-TOKEN"], "t");
    seen.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/pipelines")) {
      return reply(200, JSON.stringify((refs[u.searchParams.get("ref")] || []).map((p) => ({ id: p.id }))));
    }
    const jobs = u.pathname.match(/\/pipelines\/(\d+)\/jobs$/);
    if (jobs) {
      const hit = Object.values(refs)
        .flat()
        .find((p) => p.id === Number(jobs[1]));
      return reply(200, JSON.stringify(hit.jobs));
    }
    const art = u.pathname.match(/\/jobs\/(\d+)\/artifacts\/(.+)$/);
    const body = art && files[`${art[1]}/${art[2]}`];
    return body ? reply(200, body) : reply(404);
  };
const ui = { id: 91, name: "save-history-ui" };
const api = { id: 92, name: "save-history-api" };
const legacy = { id: 90, name: "save-history" };

test("names a scope's job and file", () => {
  assert.deepEqual(namesFor("ui"), { job: "save-history-ui", file: "automation-history.ui.json" });
});

test("loads the scope's own file, skipping pipelines that saved another scope's", async () => {
  const out = tmp();
  const got = await fetchRunHistory({
    ...base,
    out,
    refs: ["topic", "main"],
    fetchImpl: gitlab(
      {
        topic: [
          { id: 3, jobs: [api] },
          { id: 2, jobs: [ui] },
        ],
      },
      { "91/automation-history.ui.json": good, "92/automation-history.api.json": "[]" },
    ),
  });
  assert.equal(got, "topic");
  assert.equal(fs.readFileSync(out, "utf-8"), good);
});

test("falls back to the default branch when the branch has none", async () => {
  const out = tmp();
  const got = await fetchRunHistory({
    ...base,
    out,
    refs: ["topic", "main"],
    fetchImpl: gitlab({ topic: [], main: [{ id: 3, jobs: [ui] }] }, { "91/automation-history.ui.json": good }),
  });
  assert.equal(got, "main");
  assert.equal(fs.readFileSync(out, "utf-8"), good);
});

test("seeds a scope from the old combined file, keeping only its own scenarios", async () => {
  const out = tmp();
  const combined = JSON.stringify([
    run(1, "api::x.feature::a", "ui::y.feature::b"),
    run(2, "api::x.feature::a"),
    run(3, "ui::y.feature::b"),
  ]);
  const got = await fetchRunHistory({
    ...base,
    out,
    refs: ["topic"],
    fetchImpl: gitlab({ topic: [{ id: 1, jobs: [legacy] }] }, { "90/automation-history.json": combined }),
  });
  assert.equal(got, "topic");
  const written = JSON.parse(fs.readFileSync(out, "utf-8"));
  assert.deepEqual(written, [run(1, "ui::y.feature::b"), run(3, "ui::y.feature::b")]);
});

test("a scope's own file beats an older combined one", async () => {
  const out = tmp();
  await fetchRunHistory({
    ...base,
    out,
    refs: ["topic"],
    fetchImpl: gitlab(
      {
        topic: [
          { id: 2, jobs: [ui] },
          { id: 1, jobs: [legacy] },
        ],
      },
      { "91/automation-history.ui.json": good, "90/automation-history.json": JSON.stringify([run(9, "ui::z::z")]) },
    ),
  });
  assert.equal(fs.readFileSync(out, "utf-8"), good);
});

test("the all scope is seeded with the combined file whole", () => {
  const runs = [run(1, "api::a", "ui::b")];
  assert.deepEqual(narrowToScope(runs, "all"), runs);
});

test("asks once when the branch is the default branch", async () => {
  const seen = [];
  await fetchRunHistory({ ...base, out: tmp(), refs: ["main", "main"], fetchImpl: gitlab({}, {}, seen) });
  assert.equal(seen.length, 1);
});

test("starts fresh, without throwing, when nothing is available", async () => {
  const out = tmp();
  const got = await fetchRunHistory({ ...base, out, refs: ["topic", "main"], fetchImpl: async () => reply(404) });
  assert.equal(got, "");
  assert.equal(fs.existsSync(out), false);
});

test("a network error or a non-history file is skipped, not written", async () => {
  const out = tmp();
  const fake = gitlab({ main: [{ id: 3, jobs: [ui] }] }, { "91/automation-history.ui.json": '{"hello":"world"}' });
  const got = await fetchRunHistory({
    ...base,
    out,
    refs: ["topic", "main"],
    fetchImpl: async (url, opts) => {
      if (url.includes("ref=topic")) throw new Error("socket hang up");
      return fake(url, opts);
    },
  });
  assert.equal(got, "");
  assert.equal(fs.existsSync(out), false);
});

test("recognises a history file", () => {
  assert.equal(looksLikeHistory(JSON.parse(good)), true);
  assert.equal(looksLikeHistory([]), true);
  assert.equal(looksLikeHistory({}), false);
  assert.equal(looksLikeHistory([{ nope: 1 }]), false);
});

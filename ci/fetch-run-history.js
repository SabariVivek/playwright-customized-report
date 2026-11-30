#!/usr/bin/env node
/**
 * Brings this run's history file from the previous pipeline into this job, so the report's History
 * tab has earlier runs to draw. The file is a gitignored artifact, so a fresh checkout never has it.
 *
 * Each suite keeps its own file, named by HISTORY_SCOPE (api, ui or all): automation-history.api.json
 * and so on, published by the `save-history-<scope>` job. Separate files mean two pipelines running
 * side by side (an API and a UI schedule) never overwrite one another's history.
 *
 * It reads the artifact of the latest successful `save-history-<scope>` job: first on this branch,
 * then on the default branch. That job exists because the regression job itself usually ends red
 * (failing scenarios), and GitLab only serves artifacts from successful jobs.
 *
 * Seeding: before the split there was one `save-history` job and one automation-history.json. When a
 * scope has no file of its own yet, the newest of those is used instead, cut down to this scope's
 * scenarios (their keys start with the Playwright project name). Once the scope saves its own file,
 * the old one is never read again.
 *
 * The pipelines are walked newest first and the job looked up in each one. GitLab's shortcut URL
 * (jobs/artifacts/:ref/raw/...) is not used: it only searches the latest *successful pipeline*, and
 * a pipeline with a red regression job is never successful, so it answered 404 every time.
 *
 * Never fails the job: no previous run (first pipeline, expired artifact, no network) just means the
 * history starts fresh.
 *
 * Usage: HISTORY_SCOPE=ui node ci/fetch-run-history.js        (also reads the usual CI_* variables)
 */

const fs = require("fs");

const LEGACY_JOB = "save-history";
const LEGACY_FILE = "automation-history.json";
const PIPELINES_PER_REF = 20;

/** True for a parsed history file: an array of runs, each with a start time and a tests map. */
function looksLikeHistory(data) {
  return (
    Array.isArray(data) &&
    data.every((r) => r && typeof r.time !== "undefined" && r.tests && typeof r.tests === "object")
  );
}

/** The job and file a scope saves: HISTORY_SCOPE=ui -> save-history-ui, automation-history.ui.json. */
function namesFor(scope) {
  return { job: `save-history-${scope}`, file: `automation-history.${scope}.json` };
}

/**
 * The old combined history cut down to one scope's scenarios; runs left with none are dropped.
 * "all" keeps everything, since a run of every project covers every key.
 */
function narrowToScope(runs, scope) {
  if (scope === "all") return runs;
  const prefix = `${scope}::`;
  return runs
    .map((run) => ({
      ...run,
      tests: Object.fromEntries(Object.entries(run.tests).filter(([key]) => key.startsWith(prefix))),
    }))
    .filter((run) => Object.keys(run.tests).length > 0);
}

/** Downloads one job's artifact; "" when it is not there. */
async function readArtifact({ get, base, pipeline, saved, file, log }) {
  const res = await get(`${base}/jobs/${saved.id}/artifacts/${file}`);
  if (res.ok) return res.text();
  log(`run history: pipeline ${pipeline.id} has no readable ${file} (HTTP ${res.status})`);
  return "";
}

/**
 * Finds this ref's newest saved history for a scope. Returns { text, seeded } or null.
 * `seeded` is true when it came from the old combined file.
 */
async function findHistory({ base, ref, token, scope, fetchImpl, log }) {
  const get = (url) => fetchImpl(url, { headers: { "JOB-TOKEN": token } });
  const own = namesFor(scope);
  const pipelinesRes = await get(`${base}/pipelines?ref=${encodeURIComponent(ref)}&per_page=${PIPELINES_PER_REF}`);
  if (!pipelinesRes.ok) {
    log(`run history: could not list pipelines on "${ref}" (HTTP ${pipelinesRes.status})`);
    return null;
  }
  for (const pipeline of JSON.parse(await pipelinesRes.text())) {
    const jobsRes = await get(`${base}/pipelines/${pipeline.id}/jobs?scope[]=success&per_page=100`);
    if (!jobsRes.ok) continue;
    const jobs = JSON.parse(await jobsRes.text());
    const mine = jobs.find((j) => j.name === own.job);
    const legacy = jobs.find((j) => j.name === LEGACY_JOB);
    const pick = mine
      ? { saved: mine, file: own.file, seeded: false }
      : legacy
        ? { saved: legacy, file: LEGACY_FILE, seeded: true }
        : null;
    if (!pick) continue;
    const text = await readArtifact({ get, base, pipeline, saved: pick.saved, file: pick.file, log });
    if (text) return { text, seeded: pick.seeded };
  }
  log(`run history: no successful "${own.job}" job in the last ${PIPELINES_PER_REF} pipelines on "${ref}"`);
  return null;
}

/**
 * Tries each ref in order and writes the first valid history for `scope` to `out`.
 * Returns the ref it came from, or "" when none had one.
 */
async function fetchRunHistory({
  apiUrl,
  projectId,
  refs,
  token,
  scope,
  out = namesFor(scope).file,
  fetchImpl = fetch,
  log = console.log,
}) {
  const base = `${apiUrl}/projects/${encodeURIComponent(projectId)}`;
  for (const ref of [...new Set(refs.filter(Boolean))]) {
    try {
      const found = await findHistory({ base, ref, token, scope, fetchImpl, log });
      if (!found) continue;
      let runs = JSON.parse(found.text);
      if (!looksLikeHistory(runs)) {
        log(`run history: "${ref}" had a file, but it is not a history file - ignored`);
        continue;
      }
      if (found.seeded) runs = narrowToScope(runs, scope);
      const text = JSON.stringify(runs);
      fs.writeFileSync(out, text, "utf-8");
      const note = found.seeded ? `, seeded from the combined file - ${runs.length} run(s) for "${scope}"` : "";
      log(`run history: loaded from "${ref}" (${Math.round(text.length / 1024)} KB${note})`);
      return ref;
    } catch (err) {
      log(`run history: could not read "${ref}": ${err.message}`);
    }
  }
  log("run history: starting fresh");
  return "";
}

if (require.main === module) {
  const { CI_API_V4_URL, CI_PROJECT_ID, CI_JOB_TOKEN, CI_COMMIT_REF_NAME, CI_DEFAULT_BRANCH, HISTORY_SCOPE } =
    process.env;
  if (!CI_API_V4_URL || !CI_PROJECT_ID || !CI_JOB_TOKEN) {
    console.log("run history: not running in GitLab CI - skipped");
  } else if (!HISTORY_SCOPE) {
    console.log("run history: HISTORY_SCOPE is not set - skipped");
  } else {
    fetchRunHistory({
      apiUrl: CI_API_V4_URL,
      projectId: CI_PROJECT_ID,
      refs: [CI_COMMIT_REF_NAME, CI_DEFAULT_BRANCH],
      token: CI_JOB_TOKEN,
      scope: HISTORY_SCOPE,
    }).catch((err) => console.log(`run history: skipped (${err.message})`));
  }
}

module.exports = { fetchRunHistory, looksLikeHistory, narrowToScope, namesFor };

# Playwright with Customized Report

A Playwright + [playwright-bdd](https://github.com/vitalets/playwright-bdd) test automation template for API and UI testing, with a custom single-file HTML dashboard (`automation-report.html`) instead of Playwright's stock HTML report.

It ships with dummy tests against public practice sites, so it runs out of the box:

- **API:** [JSONPlaceholder](https://jsonplaceholder.typicode.com) (posts, users)
- **UI:** [Sauce Demo](https://www.saucedemo.com) (login, cart, checkout)
- **DB:** any Postgres you point it at (skipped when none is configured)

Replace the demo features, steps and page objects with your own; the framework and the report stay the same.

## Quick start

```bash
npm install
npx playwright install chromium
npm test                 # API + UI, demo failures excluded
```

Then open `automation-report.html` in a browser.

To see how the report shows failures (screenshots, video, trace, known-bug pills, error breakdown), run `npm run test:demo`. It also runs the `@DemoFailure` features, which fail on purpose.

## Scripts

| Script                    | What it does                                                                   |
| ------------------------- | ------------------------------------------------------------------------------ |
| `npm test`                | Every project, without `@DemoFailure`                                          |
| `npm run test:api`        | The `api` project only                                                         |
| `npm run test:ui`         | The `ui` project only (`test:ui:headed` to watch it)                           |
| `npm run test:smoke`      | `@Smoke` scenarios                                                             |
| `npm run test:regression` | `@Regression` scenarios                                                        |
| `npm run test:demo`       | Everything, including the intentional failures                                 |
| `npm run report`          | Rebuilds `automation-report.html` from the last `test-results/results.json`    |
| `npm run test:scripts`    | Unit tests of the report generator, run history and Slack scripts (`node:test`) |
| `npm run typecheck`       | `tsc --noEmit`                                                                 |
| `npm run lint` / `format` | ESLint / Prettier                                                              |

Run one feature or tag directly: `npx bddgen && npx playwright test --grep @TC-1003`.

## Configuration

Copy `.env.example` to `.env`. Every value is optional.

| Variable                                         | Purpose                                                                 |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| `TEST_ENV`                                       | `DEMO` (default), `QA` or `STAGE`; base URLs are in `src/config/envConfig.ts` |
| `API_BASE_URL`, `UI_BASE_URL`                    | Override the environment's URLs                                          |
| `API_TOKEN`                                      | Bearer token sent on every API call (masked in the report)              |
| `UI_USERNAME`, `UI_PASSWORD`                     | UI sign-in used by globalSetup                                          |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL` | Postgres for `@DB` scenarios                         |
| `TEST_ID_PREFIX`                                 | Prefix of test-case id tags (default `TC`, as in `@TC-1001`)            |
| `JIRA_BASE_URL`                                  | Where test-id and `@Bug-####` tags link to (`<base>/browse/<id>`)       |
| `WORKERS`, `RETRY_COUNT`, `RUN_SKIPPED`          | Run tuning                                                              |
| `SLACK_WEBHOOK_URL`, `REPORT_TITLE`              | Slack summary (CI)                                                      |

## Project layout

```
playwright.config.ts          api + ui projects, reporters (json -> custom dashboard)
global.ts                     globalSetup: signs the UI user in once, saves storageState
src/
  config/                     envConfig (URLs per TEST_ENV), dbConfig (Postgres)
  core/                       BasePage, SoftAssert
  pages/ui/                   page objects (ProjectBasePage -> LoginPage, InventoryPage, ...)
  pages/api/                  API page objects for multi-call flows (PostsApi)
  fixtures/
    auth/authFixture.ts       base `test`: request context (baseURL + bearer token), softAssert
    ui/uiFixture.ts           page-object fixtures, @NoSession handling
    hooks/common.steps.ts     Before hooks: @timeout:NNN, @Skip, @DB, state reset
  bdd/
    features/{api,ui}/        Gherkin feature files
    step_definitions/         api/, ui/, common/ (shared API steps)
  data/
    endpoints/                endpoint keys used by the features
    request_body/api/         JSON bodies with {{firstName}}, {{title}}, ... placeholders (faker)
    schemas/                  JSON schemas for `verify response schema for "<name>" API`
    failureHints/             what each step does and what to check when it fails
  assert/                     response, schema (ajv) and DB assertions
  utils/
    reporting/apiCapture.ts   records every API call (masked) as an attachment for the report
    reporting/maskSecrets.ts  masks tokens, passwords, JWTs, card numbers before they are stored
    errors/stepFailure.ts     turns a step failure into "WHAT FAILED / WHEN / WHAT TO CHECK / RUN DATA"
    db/                       pg client with query attachments, example queries
scripts/
  report/                     dashboard reporter, generator, HTML template, SQL formatter
  notify-slack.js             Slack Block Kit summary from the JUnit file
ci/fetch-run-history.js       pulls the previous run's history into a CI job
```

## Tags

| Tag                 | Effect                                                                              |
| ------------------- | ----------------------------------------------------------------------------------- |
| `@TC-####`          | Test-case id: counted in the "Test IDs automated" KPI, searchable, linked to the tracker |
| `@Bug-####`         | Known bug: a failure shows a Bug pill and is grouped apart from new failures         |
| `@Smoke`, `@Regression` | Suite layers, shown in "Shape of the suite"                                     |
| `@Skip`             | Reported as skipped (run anyway with `RUN_SKIPPED=1`)                               |
| `@DB`               | Skipped unless `DB_HOST` is set                                                     |
| `@NoSession`        | UI scenario starts signed out                                                       |
| `@NoAuth`           | API scenario sends no bearer token                                                  |
| `@ManualCheck`      | A failed/flaky run is listed under "Manual checks" with what to verify by hand      |
| `@timeout:120_000`  | Raises that scenario's timeout                                                      |
| `@DemoFailure`      | Intentional failures, excluded from every script except `test:demo`                 |

## The report

`scripts/report/dashboard-reporter.js` runs after the `json` reporter and calls `generate-dashboard.js`, which fills `report-template.html` with this run's data and writes `automation-report.html`. Screenshots, videos and traces are copied once into `automation-report-media/` (content-addressed), not embedded, so the HTML stays small.

What it shows:

- **Dashboard:** pass/fail/flaky/skipped KPIs, test ids automated, runtime, outcome donut, execution details, failures by root cause (Assertion, Timeout, Selector, Environment, Test data), suite shape, worker timeline
- **Tests:** every scenario, filterable by status, feature file and search (scenario name or test id)
- **Features:** each feature laid out the way its Gherkin reads, Scenario Outlines with their Examples
- **Scenario detail:** every attempt with its steps (Background and not-executed steps included), the explained error, screenshots, video, trace download, each API call with masked headers and bodies, and DB queries as runnable SQL
- **History:** the last 14 days per scenario, from `automation-history*.json` (kept between CI runs by the `save-history-*` jobs)

Files written per run (all gitignored): `test-results/`, `automation-report.html`, `automation-report-media/`, `automation-history.json`.

## Adding tests

1. Write a `.feature` under `src/bdd/features/api` or `src/bdd/features/ui`, tagged with a `@TC-####` id.
2. Reuse the shared API steps in `src/bdd/step_definitions/common/common.api.steps.ts`, or add steps under `api/` or `ui/`.
3. For UI, add a page object under `src/pages/ui` (extend `ProjectBasePage`) and register it in `src/fixtures/ui/uiFixture.ts`.
4. Wrap a step body in `explained($step, hint, ...)` with a hint from `src/data/failureHints` so its failure reads well in the report.
5. `npm run bddgen` regenerates the specs; `npm test` runs them.

## CI (GitLab)

`.gitlab-ci.yml` runs bddgen/typecheck, lint and the script tests on MRs and the default branch. The Run pipeline form and schedules run the suite (`TEST_PROJECT`, `TEST_ENV`, `TAG_COMMAND`, `WORKERS`, `RETRY_COUNT`), publish the report to Pages, keep the run history, and post a Slack summary on schedules. Keep the image tag (`mcr.microsoft.com/playwright:v1.62.1-jammy`) in step with the pinned `@playwright/test` version.

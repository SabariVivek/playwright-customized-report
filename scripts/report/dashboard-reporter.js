/**
 * Playwright reporter that regenerates automation-report.html from the run's own
 * results.json once the suite finishes. Runs after the built-in `json` reporter so the
 * file already exists by the time `onEnd` fires.
 */
const path = require("path");
const { generate } = require("./generate-dashboard");

/** A step in the same shape the `json` reporter writes, sub-steps included. */
const serializeStep = (step) => ({
  title: step.title,
  duration: step.duration,
  error: step.error,
  steps: step.steps.filter((s) => s.category === "test.step").map(serializeStep),
});

/** The steps of every Background an attempt ran, outermost first. playwright-bdd runs a Background as a
 * `beforeEach` hook, and the `json` reporter drops everything under a hook, so they are read here instead. */
function backgroundStepsOf(steps) {
  return steps.flatMap((step) =>
    step.category === "hook" && step.title === "Background"
      ? step.steps.filter((s) => s.category === "test.step").map(serializeStep)
      : backgroundStepsOf(step.steps),
  );
}

class DashboardReporter {
  constructor() {
    // test id -> one list of Background steps per attempt
    this.backgroundSteps = new Map();
  }

  onTestEnd(test, result) {
    if (!this.backgroundSteps.has(test.id)) this.backgroundSteps.set(test.id, []);
    this.backgroundSteps.get(test.id)[result.retry] = backgroundStepsOf(result.steps);
  }

  onEnd() {
    generate({
      resultsPath: path.resolve(__dirname, "../../test-results/results.json"),
      backgroundSteps: this.backgroundSteps,
    });
  }
}

module.exports = DashboardReporter;

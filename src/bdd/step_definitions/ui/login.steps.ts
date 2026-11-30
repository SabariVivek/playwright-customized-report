import { createBdd } from "playwright-bdd";
import { test } from "../../../fixtures/ui/uiFixture";
import { credentialsFor } from "../../../fixtures/ui/storageState";
import { UI_HINTS as HINTS } from "../../../data/failureHints/ui";
import { explained } from "../../../utils/errors/stepFailure";

const { Given, When, Then } = createBdd(test);

Given("the user is on the login page", async ({ $step, loginPage }) => {
  await explained($step, HINTS.openLogin, () => loginPage.open());
});

When("the user signs in with the configured credentials", async ({ $step, loginPage }) => {
  const { username, password } = credentialsFor("standard");
  await explained($step, HINTS.signIn, () => loginPage.submit(username, password));
});

When(
  "the user signs in as {string} with password {string}",
  async ({ $step, loginPage }, username: string, password: string) => {
    await explained($step, HINTS.signIn, () => loginPage.submit(username, password));
  },
);

Then("the login error {string} is shown", async ({ $step, loginPage }, message: string) => {
  await explained($step, HINTS.loginError, () => loginPage.expectError(message));
});

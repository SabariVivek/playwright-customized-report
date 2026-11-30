import type { StepHint } from "../../utils/errors/stepFailure";

const UI_SESSION =
  "Scenarios without @NoSession start signed in from playwright/.auth/ui-standard.json; delete it to force a fresh sign-in.";
const UI_SITE_DOWN = "The demo site may be slow or down; open UI_BASE_URL in a browser before treating it as a bug.";
const UI_LOCATOR =
  "A locator that never resolves usually means the markup changed; page objects use data-test ids (see src/pages/ui).";

/** Failure hints of the UI steps. */
export const UI_HINTS = {
  openLogin: { does: "open the login page", check: [UI_SITE_DOWN] },
  signIn: { does: "sign in", check: ["Credentials come from UI_USERNAME / UI_PASSWORD in .env.", UI_SITE_DOWN] },
  loginError: { does: "see the expected login error", check: [UI_LOCATOR] },
  openInventory: { does: "open the product list", check: [UI_SESSION, UI_SITE_DOWN] },
  addToCart: {
    does: "add the product to the cart",
    check: ["The product name must match the listing exactly.", UI_LOCATOR],
  },
  cart: { does: "read the cart", check: [UI_LOCATOR] },
  sort: { does: "sort the product list", check: [UI_LOCATOR] },
  checkout: { does: "complete the checkout", check: [UI_LOCATOR, UI_SITE_DOWN] },
} satisfies Record<string, StepHint>;

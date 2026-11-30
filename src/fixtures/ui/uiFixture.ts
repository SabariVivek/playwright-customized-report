import { test as base } from "../auth/authFixture";
import { LoginPage } from "../../pages/ui/LoginPage";
import { InventoryPage } from "../../pages/ui/InventoryPage";
import { CartPage } from "../../pages/ui/CartPage";
import { CheckoutPage } from "../../pages/ui/CheckoutPage";

export interface UiFixtures {
  loginPage: LoginPage;
  inventoryPage: InventoryPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
}

/** Register new page objects here so steps stay free of construction boilerplate. */
export const test = base.extend<UiFixtures>({
  /** A @NoSession scenario starts signed out, e.g. to test the login form itself. */
  storageState: async ({ storageState }, use, testInfo) => {
    await use(testInfo.tags.includes("@NoSession") ? { cookies: [], origins: [] } : storageState);
  },

  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },

  inventoryPage: async ({ page }, use) => {
    await use(new InventoryPage(page));
  },

  cartPage: async ({ page }, use) => {
    await use(new CartPage(page));
  },

  checkoutPage: async ({ page }, use) => {
    await use(new CheckoutPage(page));
  },
});

export { expect } from "@playwright/test";

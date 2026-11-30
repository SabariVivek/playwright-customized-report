import { createBdd, type DataTable } from "playwright-bdd";
import { expect, test } from "../../../fixtures/ui/uiFixture";
import type { SortOption } from "../../../pages/ui/InventoryPage";
import { UI_HINTS as HINTS } from "../../../data/failureHints/ui";
import { addRunDetails, explained } from "../../../utils/errors/stepFailure";
import { rowsFromTable } from "../../../utils/data/dataTable";
import { FakerData } from "../../../utils/data/fakerData";

const { Given, When, Then } = createBdd(test);

/** Names added to the cart in this scenario, listed under RUN DATA when a step fails. */
let added: string[] = [];
addRunDetails(() => ({ "Products in cart": added.length ? added.join(", ") : undefined }));

Given("the user is on the product list", async ({ $step, inventoryPage }) => {
  added = [];
  await explained($step, HINTS.openInventory, () => inventoryPage.open());
});

Then("the product list is shown", async ({ $step, inventoryPage }) => {
  await explained($step, HINTS.openInventory, () => inventoryPage.waitUntilLoaded());
});

When("the user adds {string} to the cart", async ({ $step, inventoryPage }, name: string) => {
  await explained($step, HINTS.addToCart, async () => {
    await inventoryPage.addToCart(name);
    added.push(name);
  });
});

When("the user removes {string} from the cart", async ({ $step, inventoryPage }, name: string) => {
  await explained($step, HINTS.addToCart, async () => {
    await inventoryPage.removeFromCart(name);
    added = added.filter((item) => item !== name);
  });
});

Then("the cart badge shows {int}", async ({ $step, inventoryPage }, count: number) => {
  await explained($step, HINTS.cart, () => inventoryPage.expectCartCount(count));
});

When("the user sorts the products by {string}", async ({ $step, inventoryPage }, option: string) => {
  await explained($step, HINTS.sort, () => inventoryPage.sortBy(option as SortOption));
});

Then("the product prices are in ascending order", async ({ $step, inventoryPage }) => {
  await explained($step, HINTS.sort, async () => {
    const prices = await inventoryPage.prices();
    expect(prices, "prices as listed").toEqual([...prices].sort((a, b) => a - b));
  });
});

Then("the first product is {string}", async ({ $step, inventoryPage }, name: string) => {
  await explained($step, HINTS.sort, async () => expect((await inventoryPage.names())[0]).toBe(name));
});

When("the user opens the cart", async ({ $step, inventoryPage }) => {
  await explained($step, HINTS.cart, () => inventoryPage.openCart());
});

Then("the cart lists:", async ({ $step, cartPage }, table: DataTable) => {
  await explained($step, HINTS.cart, () => cartPage.expectItems(table.raw().map(([name]) => name)));
});

/** Missing fields are filled with dummy data, so a feature lists only what it cares about. */
When("the user checks out with:", async ({ $step, cartPage, checkoutPage }, table: DataTable) => {
  const given = rowsFromTable(table, ["first name", "last name", "postal code"]);
  await explained($step, HINTS.checkout, async () => {
    await cartPage.checkout();
    await checkoutPage.fillInformation({
      firstName: given["first name"] ?? FakerData.firstName(),
      lastName: given["last name"] ?? FakerData.lastName(),
      postalCode: given["postal code"] ?? FakerData.zip(),
    });
  });
});

Then("the item total is {float}", async ({ $step, checkoutPage }, amount: number) => {
  await explained($step, HINTS.checkout, () => checkoutPage.expectItemTotal(amount));
});

When("the user finishes the order", async ({ $step, checkoutPage }) => {
  await explained($step, HINTS.checkout, () => checkoutPage.finish());
});

Then("the confirmation {string} is shown", async ({ $step, checkoutPage }, message: string) => {
  await explained($step, HINTS.checkout, () => checkoutPage.expectConfirmation(message));
});

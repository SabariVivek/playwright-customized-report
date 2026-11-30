import { expect, type Locator, type Page } from "@playwright/test";
import { ProjectBasePage } from "./ProjectBasePage";

/** The cart, reached from the product list. */
export class CartPage extends ProjectBasePage {
  readonly path = "/cart.html";
  readonly loadedIndicator: Locator;

  private readonly itemNames: Locator;
  private readonly checkoutButton: Locator;

  constructor(page: Page) {
    super(page);
    this.loadedIndicator = this.byTestId("cart-list", "Cart list");
    this.itemNames = this.byTestId("inventory-item-name", "Cart item names");
    this.checkoutButton = this.byTestId("checkout", "Checkout button");
  }

  async expectItems(names: string[]): Promise<void> {
    await this.step(`Verify the cart holds ${names.join(", ") || "nothing"}`, async () => {
      await this.waitUntilLoaded();
      await expect(this.itemNames).toHaveText(names);
    });
  }

  async checkout(): Promise<void> {
    await this.step("Start checkout", async () => {
      await this.checkoutButton.click();
    });
  }
}

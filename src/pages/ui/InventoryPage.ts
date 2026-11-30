import { expect, type Locator, type Page } from "@playwright/test";
import { ProjectBasePage } from "./ProjectBasePage";

export type SortOption = "Name (A to Z)" | "Name (Z to A)" | "Price (low to high)" | "Price (high to low)";

/** The product list shown after sign-in. */
export class InventoryPage extends ProjectBasePage {
  readonly path = "/inventory.html";
  readonly loadedIndicator: Locator;

  private readonly cartBadge: Locator;
  private readonly cartLink: Locator;
  private readonly sortSelect: Locator;
  private readonly itemNames: Locator;
  private readonly itemPrices: Locator;

  constructor(page: Page) {
    super(page);
    this.loadedIndicator = this.byTestId("inventory-container", "Product list");
    this.cartBadge = this.byTestId("shopping-cart-badge", "Cart badge");
    this.cartLink = this.byTestId("shopping-cart-link", "Cart link");
    this.sortSelect = this.byTestId("product-sort-container", "Sort dropdown");
    this.itemNames = this.byTestId("inventory-item-name", "Product names");
    this.itemPrices = this.byTestId("inventory-item-price", "Product prices");
  }

  /** One product's card, found by its exact name. */
  private item(name: string): Locator {
    return this.byTestId("inventory-item")
      .filter({ has: this.page.getByText(name, { exact: true }) })
      .describe(`"${name}" product card`);
  }

  async addToCart(name: string): Promise<void> {
    await this.step(`Add "${name}" to the cart`, async () => {
      await this.item(name).getByRole("button", { name: "Add to cart" }).click();
    });
  }

  async removeFromCart(name: string): Promise<void> {
    await this.step(`Remove "${name}" from the cart`, async () => {
      await this.item(name).getByRole("button", { name: "Remove" }).click();
    });
  }

  async expectCartCount(count: number): Promise<void> {
    await this.step(`Verify the cart badge shows ${count}`, async () => {
      if (count === 0) await expect(this.cartBadge).toHaveCount(0);
      else await expect(this.cartBadge).toHaveText(String(count));
    });
  }

  async sortBy(option: SortOption): Promise<void> {
    await this.step(`Sort by ${option}`, async () => {
      await this.sortSelect.selectOption({ label: option });
    });
  }

  async prices(): Promise<number[]> {
    return (await this.itemPrices.allInnerTexts()).map((text) => this.parseAmount(text));
  }

  async names(): Promise<string[]> {
    return this.itemNames.allInnerTexts();
  }

  async openCart(): Promise<void> {
    await this.step("Open the cart", async () => {
      await this.cartLink.click();
    });
  }
}

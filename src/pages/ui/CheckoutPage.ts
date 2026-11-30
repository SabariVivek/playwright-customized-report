import { expect, type Locator, type Page } from "@playwright/test";
import { ProjectBasePage } from "./ProjectBasePage";

export interface CheckoutInfo {
  firstName: string;
  lastName: string;
  postalCode: string;
}

/** Checkout: customer details, overview, and the confirmation page. */
export class CheckoutPage extends ProjectBasePage {
  readonly path = "/checkout-step-one.html";
  readonly loadedIndicator: Locator;

  private readonly firstName: Locator;
  private readonly lastName: Locator;
  private readonly postalCode: Locator;
  private readonly continueButton: Locator;
  private readonly finishButton: Locator;
  private readonly completeHeader: Locator;
  private readonly itemTotal: Locator;

  constructor(page: Page) {
    super(page);
    this.firstName = this.byTestId("firstName", "First name field");
    this.lastName = this.byTestId("lastName", "Last name field");
    this.postalCode = this.byTestId("postalCode", "Postal code field");
    this.loadedIndicator = this.firstName;
    this.continueButton = this.byTestId("continue", "Continue button");
    this.finishButton = this.byTestId("finish", "Finish button");
    this.completeHeader = this.byTestId("complete-header", "Order confirmation header");
    this.itemTotal = this.byTestId("subtotal-label", "Item total");
  }

  async fillInformation(info: CheckoutInfo): Promise<void> {
    await this.step(`Enter checkout details for ${info.firstName} ${info.lastName}`, async () => {
      await this.waitUntilLoaded();
      await this.firstName.fill(info.firstName);
      await this.lastName.fill(info.lastName);
      await this.postalCode.fill(info.postalCode);
      await this.continueButton.click();
    });
  }

  async expectItemTotal(amount: number): Promise<void> {
    await this.step(`Verify the item total is $${amount.toFixed(2)}`, async () => {
      await expect(this.itemTotal).toHaveText(`Item total: $${amount.toFixed(2)}`);
    });
  }

  async finish(): Promise<void> {
    await this.step("Finish the order", async () => {
      await this.finishButton.click();
    });
  }

  async expectConfirmation(message: string): Promise<void> {
    await this.step(`Verify the confirmation "${message}"`, async () => {
      await expect(this.completeHeader).toHaveText(message);
    });
  }
}

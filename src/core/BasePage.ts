import { expect, type Locator, type Page } from "@playwright/test";

/** Framework-level page object: a route, a "loaded" indicator, and navigation that waits for it. */
export abstract class BasePage {
  /** Route relative to the project's baseURL, e.g. "/inventory.html". */
  abstract readonly path: string;

  /** An element that only shows once the page is ready to use. */
  abstract readonly loadedIndicator: Locator;

  constructor(protected readonly page: Page) {}

  async goto(options?: Parameters<Page["goto"]>[1]): Promise<void> {
    await this.page.goto(this.path, options);
    await this.waitUntilLoaded();
  }

  async waitUntilLoaded(timeout?: number): Promise<void> {
    await this.loadedIndicator.waitFor({ state: "visible", ...(timeout !== undefined ? { timeout } : {}) });
  }

  async isLoaded(): Promise<boolean> {
    return this.loadedIndicator.isVisible();
  }

  async assertUrl(expected: string = this.path): Promise<void> {
    await expect(this.page).toHaveURL(new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  async reload(): Promise<void> {
    await this.page.reload();
    await this.waitUntilLoaded();
  }

  async goBack(): Promise<void> {
    await this.page.goBack();
    await this.waitUntilLoaded();
  }

  async screenshot(name?: string): Promise<Buffer> {
    return this.page.screenshot({ fullPage: true, ...(name ? { path: name } : {}) });
  }
}

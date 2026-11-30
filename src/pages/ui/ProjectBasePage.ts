import { expect, test, type Download, type FrameLocator, type Locator, type Page } from "@playwright/test";
import { BasePage } from "../../core/BasePage";
import { config } from "../../config/envConfig";

type PollMatchers<T> = ReturnType<typeof expect.poll<T>>;

/**
 * Project-level base page: BasePage (framework) → ProjectBasePage → LoginPage / InventoryPage / ...
 *
 * Adds URL resolution, test.step reporting, content-aware waiting, frames, popups and downloads.
 * No click/fill wrappers — Playwright's Locator API already auto-waits.
 */
export abstract class ProjectBasePage extends BasePage {
  //-----| Configuration & URL |-----//

  get url(): string {
    return this.resolve(this.path);
  }

  protected resolve(route: string): string {
    return new URL(route, config.uiBaseUrl).toString();
  }

  /** An element by its `data-test` attribute, the demo app's stable test hook. */
  protected byTestId(id: string, description = id): Locator {
    return this.page.locator(`[data-test="${id}"]`).describe(description);
  }

  //-----| Reporting |-----//

  /** Reports `body` as one collapsed entry in the report; outside a test (globalSetup) it just runs. */
  protected step<T>(title: string, body: () => Promise<T>): Promise<T> {
    try {
      test.info();
    } catch {
      return body();
    }
    return test.step(title, body, { box: true });
  }

  /** Escapes a runtime value so it matches literally inside a `RegExp` locator filter. */
  protected escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  //-----| Navigation |-----//

  async open(): Promise<void> {
    await this.step(`Open ${this.constructor.name}`, async () => {
      await this.page.goto(this.url);
      await this.waitUntilLoaded();
    });
  }

  async openRoute(route: string): Promise<void> {
    await this.step(`Navigate to ${route}`, async () => {
      await this.page.goto(this.resolve(route));
    });
  }

  async reload(): Promise<void> {
    await this.step(`Reload ${this.constructor.name}`, async () => {
      await this.page.reload();
      await this.waitUntilLoaded();
    });
  }

  //-----| Waiting & Synchronization |-----//

  /**
   * Polls `read` until `assert` passes. "Element exists" is not "data is present"; asserting on the
   * polled value keeps the actual value in the timeout message.
   */
  async waitFor<T>(
    read: () => Promise<T>,
    assert: (polled: PollMatchers<T>) => Promise<void>,
    options: { message?: string; timeout?: number } = {},
  ): Promise<void> {
    const { message, timeout = 20_000 } = options;
    await assert(expect.poll(read, { message, timeout }));
  }

  /** Last resort for widgets whose completion is not observable in the DOM. */
  async waitForNetworkIdle(timeout = 15_000): Promise<void> {
    await this.page.waitForLoadState("networkidle", { timeout });
  }

  //-----| Parsing |-----//

  /** "$1,234.50", "(12.00)" or "-$3" as a number; a blank or sign-only text throws rather than reading as 0. */
  protected parseAmount(text: string): number {
    const trimmed = text.trim();
    const negative = /^\(.*\)$/.test(trimmed) || /^\$?\s*-/.test(trimmed);
    const digits = trimmed.replace(/[(),\s$-]/g, "");
    if (!/^\d+(\.\d+)?$/.test(digits)) throw new Error(`"${text}" did not parse as an amount.`);
    return negative ? -Number(digits) : Number(digits);
  }

  //-----| Frames, popups, downloads |-----//

  frame(selector: string): FrameLocator {
    return this.page.frameLocator(selector);
  }

  /** Promise.all, not await-then-wait: a synchronously opened popup would be missed. */
  async openPopup(trigger: () => Promise<void>, timeout = 30_000): Promise<Page> {
    const [popup] = await Promise.all([this.page.waitForEvent("popup", { timeout }), trigger()]);
    await popup.waitForLoadState();
    return popup;
  }

  async download(trigger: () => Promise<void>, timeout = 30_000): Promise<Download> {
    const [download] = await Promise.all([this.page.waitForEvent("download", { timeout }), trigger()]);
    return download;
  }

  /** For parsers that take a buffer. Leaves no temp file behind. */
  async downloadAndRead(trigger: () => Promise<void>): Promise<Buffer> {
    const download = await this.download(trigger);
    const chunks: Buffer[] = [];
    for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }

  //-----| Keyboard & Input |-----//

  async typeAndEnter(field: Locator, value: string): Promise<void> {
    await field.click();
    await field.fill(value);
    await field.press("Enter");
  }

  /** For controlled inputs that ignore `fill("")`. */
  async clearField(field: Locator): Promise<void> {
    await field.click();
    await field.press("ControlOrMeta+A");
    await field.press("Delete");
  }
}

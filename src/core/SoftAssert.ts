import { expect, type Locator } from "@playwright/test";

/** Collects non-fatal check failures; `assertAll()` throws them together at the end of a scenario. */
export class SoftAssert {
  private readonly failures: string[] = [];

  async isVisible(locator: Locator, label = "locator"): Promise<void> {
    await this.record(label, "not visible", () => expect(locator).toBeVisible());
  }

  async hasText(locator: Locator, text: string, label = "locator"): Promise<void> {
    await this.record(label, `expected text "${text}"`, () => expect(locator).toHaveText(text));
  }

  async containsText(locator: Locator, text: string, label = "locator"): Promise<void> {
    await this.record(label, `expected to contain "${text}"`, () => expect(locator).toContainText(text));
  }

  assertEqual<T>(actual: T, expected: T, label = "assertEqual"): void {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e) this.failures.push(`[${label}] expected ${e} but got ${a}`);
  }

  assertAll(): void {
    if (this.failures.length) {
      throw new Error(`Soft assertion failures (${this.failures.length}):\n${this.failures.join("\n")}`);
    }
  }

  private async record(label: string, what: string, check: () => Promise<void>): Promise<void> {
    try {
      await check();
    } catch (e) {
      this.failures.push(`[${label}] ${what}: ${String(e)}`);
    }
  }
}

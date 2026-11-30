import { expect, type Locator, type Page } from "@playwright/test";
import { ProjectBasePage } from "./ProjectBasePage";

/** The demo shop's sign-in form. Used by globalSetup (saved session) and by @NoSession login scenarios. */
export class LoginPage extends ProjectBasePage {
  readonly path = "/";
  readonly loadedIndicator: Locator;

  private readonly usernameField: Locator;
  private readonly passwordField: Locator;
  private readonly loginButton: Locator;
  readonly errorMessage: Locator;

  constructor(page: Page) {
    super(page);
    this.loginButton = this.byTestId("login-button", "Login button");
    this.loadedIndicator = this.loginButton;
    this.usernameField = this.byTestId("username", "Username field");
    this.passwordField = this.byTestId("password", "Password field");
    this.errorMessage = this.byTestId("error", "Login error message");
  }

  async submit(username: string, password: string): Promise<void> {
    await this.step(`Sign in as "${username || "(blank)"}"`, async () => {
      await this.usernameField.fill(username);
      await this.passwordField.fill(password);
      await this.loginButton.click();
    });
  }

  /** Signs in and fails loudly rather than saving a signed-out session. */
  async signIn(username: string, password: string): Promise<void> {
    await this.page.goto(this.url, { timeout: 60_000 });
    await this.submit(username, password);
    await expect(this.page, `sign-in as ${username} should reach the product list`).toHaveURL(/inventory\.html/, {
      timeout: 30_000,
    });
  }

  async expectError(message: string): Promise<void> {
    await this.step(`Verify the login error "${message}"`, async () => {
      await expect(this.errorMessage).toHaveText(message);
    });
  }
}

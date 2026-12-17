import { expect, test } from "@playwright/test";

test("landing page is served in the language from the URL", async ({ page }) => {
  await page.goto("/pl");
  await expect(page.getByTestId("navbar-register-button").first()).toHaveText(/Zarejestruj/i);

  await page.goto("/en");
  await expect(page.getByTestId("navbar-register-button").first()).toHaveText(/Register/i);
});

test("switching the language keeps the current page", async ({ page }) => {
  await page.goto("/en/auth/login");

  await page.getByTestId("navbar-locale-switch").first().click();
  await page.getByRole("menuitem", { name: /Polski|Polish/i }).click();

  await expect(page).toHaveURL(/\/pl\/auth\/login/);
  await expect(page.getByRole("button", { name: "Zaloguj" })).toBeVisible();
});

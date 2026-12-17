import { expect, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

test.describe("access control", () => {
  test("anonymous user is redirected from the dashboard to login", async ({ page }) => {
    await page.goto("/en/dashboard");

    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test("anonymous user is redirected from the staff area to login", async ({ page }) => {
    await page.goto("/en/dashboard/training");

    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test("customer cannot open the staff training area", async ({ page }) => {
    await loginAs(page, E2E.customer.email);

    await page.goto("/en/dashboard/training");

    // The staff layout calls notFound(); in streaming mode the HTTP status can still be 200.
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page.getByText(E2E.publishedTraining.name)).toHaveCount(0);
  });

  test("trainer can open the staff training area", async ({ page }) => {
    await loginAs(page, E2E.trainer.email);

    await page.goto("/en/dashboard/training");

    await expect(page.getByRole("button", { name: "Create Training" })).toBeVisible();
  });

  test("wrong password keeps the user on the login page", async ({ page }) => {
    await page.goto("/en/auth/login");
    await page.locator("#email").fill(E2E.customer.email);
    await page.locator("#password").fill("WrongPassword1!");
    await page.getByRole("button", { name: "Login" }).click();

    await expect(page).toHaveURL(/\/auth\/login/);
  });
});

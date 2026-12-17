import { expect, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

test("a customer lands on the training hub, not the coach console", async ({ page }) => {
  await loginAs(page, E2E.customer.email);

  await expect(page.getByText("Training Hub")).toBeVisible();
  await expect(page.getByText("Coach Console")).toHaveCount(0);
});

test("a trainer lands on the coach console and can open the exercise library", async ({ page }) => {
  await loginAs(page, E2E.trainer.email);

  await expect(page.getByText("Coach Console")).toBeVisible();
  await expect(page.getByText("Training Hub")).toHaveCount(0);

  await page.getByRole("link", { name: "Exercises Library" }).click();
  await expect(page).toHaveURL(/\/dashboard\/exercise$/);
  await expect(page.getByRole("row").filter({ hasText: E2E.exercises[0] })).toBeVisible();
});

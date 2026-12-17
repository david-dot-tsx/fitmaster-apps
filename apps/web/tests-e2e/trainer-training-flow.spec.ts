import { expect, type Page, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

/** Adds one exercise row in the current day-creator block and fills it. */
const addExercise = async (page: Page, exerciseName: string) => {
  await page.getByRole("button", { name: /Add Next Exercise/i }).click();

  const row = page.locator('[data-state="open"]').filter({ hasText: "Exercise" }).last();
  await row.getByRole("combobox").filter({ hasText: "Select an exercise" }).click();
  await page.getByRole("option", { name: exerciseName }).click();
  await row.getByRole("combobox").filter({ hasText: "Select a workout type" }).click();
  await page.getByRole("option", { name: "Strength" }).click();
};

const changeStatus = async (page: Page, trainingName: string, status: string) => {
  const row = page.getByRole("row").filter({ hasText: trainingName });
  await row.getByRole("combobox", { name: "Update training status" }).click();
  await page.getByRole("option", { name: status, exact: true }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
};

test("trainer creates a training, builds a day and publishes it", async ({ page }) => {
  test.slow(); // several dev-mode page compilations on a cold server
  const trainingName = `E2E Flow ${Date.now()}`;

  await loginAs(page, E2E.trainer.email);
  await page.goto("/en/dashboard/training");

  // 1. Create the training (lands in the "Unpublished" tab as DRAFT).
  await page.getByRole("button", { name: "Create Training" }).click();
  await page.locator("#name").fill(trainingName);
  await page.locator("#description").fill("Created by Playwright");
  await page.getByRole("button", { name: "create", exact: true }).click();
  const trainingRow = page.getByRole("row").filter({ hasText: trainingName });
  await expect(trainingRow).toBeVisible();
  await expect(trainingRow).toContainText("DRAFT");

  // 2. Open the training and start the day creator.
  await trainingRow.getByText(trainingName).click();
  await expect(page).toHaveURL(/\/dashboard\/training\/[0-9a-f-]+$/);
  await page.getByRole("link", { name: /Add Day/i }).click();
  await expect(page).toHaveURL(/\/day\/create$/);

  // 3. Warm up (min 1), main workout (min 2), cool down (optional), summary.
  await addExercise(page, E2E.exercises[2]);
  await page.getByRole("button", { name: /Continue/i }).click();

  await addExercise(page, E2E.exercises[0]);
  await addExercise(page, E2E.exercises[1]);
  await page.getByRole("button", { name: /Continue/i }).click();

  await page.getByRole("button", { name: /Continue/i }).click();

  await page.getByRole("button", { name: /Finalize Training Day/i }).click();
  await expect(page).toHaveURL(/\/dashboard\/training\/[0-9a-f-]+$/);
  await expect(page.getByText(E2E.exercises[0]).first()).toBeVisible();

  // 4. Publish following the trainer flow: DRAFT → READY_TO_PUBLISH → PUBLISHED.
  await page.goto("/en/dashboard/training");
  await changeStatus(page, trainingName, "READY_TO_PUBLISH");
  await expect(page.getByRole("row").filter({ hasText: trainingName })).toContainText(
    "READY_TO_PUBLISH",
  );
  await changeStatus(page, trainingName, "PUBLISHED");

  await page.getByRole("tab", { name: /^Published$/i }).click();
  await expect(page.getByRole("row").filter({ hasText: trainingName })).toBeVisible();
});

test("a training without days cannot be published", async ({ page }) => {
  test.slow();
  const trainingName = `E2E Empty ${Date.now()}`;

  await loginAs(page, E2E.trainer.email);
  await page.goto("/en/dashboard/training");
  await page.getByRole("button", { name: "Create Training" }).click();
  await page.locator("#name").fill(trainingName);
  await page.getByRole("button", { name: "create", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: trainingName })).toBeVisible();

  await changeStatus(page, trainingName, "READY_TO_PUBLISH");
  await expect(page.getByRole("row").filter({ hasText: trainingName })).toContainText(
    "READY_TO_PUBLISH",
  );
  await changeStatus(page, trainingName, "PUBLISHED");

  // Server rejects it with PUBLISHED_TRAINING_WITHOUT_DAYS; the training stays unpublished.
  await expect(page.getByRole("row").filter({ hasText: trainingName })).toContainText(
    "READY_TO_PUBLISH",
  );
});

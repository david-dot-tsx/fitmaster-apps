import { expect, type Locator, type Page, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

const exerciseRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByText(name, { exact: true }) });

/**
 * The edit/delete actions are icon-only buttons (names only in tooltips),
 * rendered as the last two buttons of the row.
 */
const rowActions = (row: Locator) => ({
  edit: row.getByRole("button").nth(-2),
  delete: row.getByRole("button").last(),
});

const pickOption = async (page: Page, combobox: Locator, option: string) => {
  await combobox.click();
  await page.getByRole("option", { name: option, exact: true }).click();
};

test.beforeEach(async ({ page }) => {
  await loginAs(page, E2E.trainer.email);
  await page.goto("/en/dashboard/exercise");
  await expect(page.getByRole("button", { name: "Create Exercise" })).toBeVisible();
});

test("trainer creates, edits and deletes an exercise", async ({ page }) => {
  test.slow();
  const name = `E2E Lunge ${Date.now()}`;
  const renamed = `${name} (walking)`;

  // Create
  await page.getByRole("button", { name: "Create Exercise" }).click();
  const createDialog = page.getByRole("dialog");
  await createDialog.locator("#name").fill(name);
  await pickOption(page, createDialog.getByRole("combobox").nth(0), "Medium");
  await pickOption(page, createDialog.getByRole("combobox").nth(1), "Legs");
  await createDialog.locator("#description").fill("Step forward, both knees at 90°.");
  await createDialog.getByRole("button", { name: "create", exact: true }).click();

  await expect(createDialog).toBeHidden();
  await expect(exerciseRow(page, name)).toBeVisible();

  // Edit
  await rowActions(exerciseRow(page, name)).edit.click();
  const editDialog = page.getByRole("dialog");
  await expect(editDialog.locator("#name")).toHaveValue(name);
  await editDialog.locator("#name").fill(renamed);
  await editDialog.getByRole("button", { name: "update", exact: true }).click();

  await expect(editDialog).toBeHidden();
  await expect(exerciseRow(page, renamed)).toBeVisible();
  await expect(exerciseRow(page, name)).toHaveCount(0);

  // Delete
  await rowActions(exerciseRow(page, renamed)).delete.click();
  const deleteDialog = page.getByRole("alertdialog");
  await expect(deleteDialog).toContainText(renamed);
  await deleteDialog.getByRole("button", { name: "Confirm Delete" }).click();

  await expect(deleteDialog).toBeHidden();
  await expect(exerciseRow(page, renamed)).toHaveCount(0);

  // Survives a reload, i.e. it really is gone on the server.
  await page.reload();
  await expect(page.getByRole("button", { name: "Create Exercise" })).toBeVisible();
  await expect(exerciseRow(page, renamed)).toHaveCount(0);
});

test("the create form does not submit without the required fields", async ({ page }) => {
  let createCalls = 0;
  page.on("request", (request) => {
    if (request.url().includes("exercise.create")) createCalls += 1;
  });

  await page.getByRole("button", { name: "Create Exercise" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "create", exact: true }).click();

  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
  expect(createCalls).toBe(0);
});

test("an exercise used in a training cannot be deleted", async ({ page }) => {
  const usedExercise = E2E.exercises[0];

  await rowActions(exerciseRow(page, usedExercise)).delete.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm Delete" }).click();

  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.reload();
  await expect(exerciseRow(page, usedExercise)).toBeVisible();
});

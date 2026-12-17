import { expect, type Page } from "@playwright/test";

/** Mirrors packages/db/prisma/e2e-seed.ts (seeded in global-setup). */
export const E2E = {
  password: "Password123!",
  trainer: { email: "trainer@e2e.dev" },
  customer: { email: "customer@e2e.dev" },
  publishedTraining: { name: "E2E Published Training" },
  exercises: ["E2E Squat", "E2E Push-up", "E2E Plank"],
} as const;

export const loginAs = async (page: Page, email: string, password: string = E2E.password) => {
  await page.goto("/en/auth/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  const loginButton = page.getByRole("button", { name: "Login" });
  await expect(loginButton).toBeEnabled();

  await Promise.all([page.waitForURL(/\/dashboard/, { timeout: 20_000 }), loginButton.click()]);
  // The session is established once the server-rendered navbar shows the logout action.
  await expect(page.getByTestId("navbar-logout-button").first()).toBeAttached({ timeout: 20_000 });
};

import { expect, type Page, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

const AUTH_COOKIES = ["token", "refreshToken"];

const logout = async (page: Page) => {
  await page.getByTestId("navbar-logout-button").first().click();
  await expect(page).not.toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("navbar-login-button").first()).toBeVisible();
};

test("logout clears the auth cookies and locks the dashboard again", async ({ page, context }) => {
  await loginAs(page, E2E.customer.email);
  const before = (await context.cookies()).map(({ name }) => name);
  expect(before).toEqual(expect.arrayContaining(AUTH_COOKIES));

  await logout(page);

  const after = (await context.cookies()).filter(({ name }) => AUTH_COOKIES.includes(name));
  expect(after).toEqual([]);

  await page.goto("/en/dashboard");
  await expect(page).toHaveURL(/\/auth\/login/);
});

test("logout revokes the refresh token on the server", async ({ page, context }) => {
  await loginAs(page, E2E.trainer.email);

  // Control: the refresh endpoint accepts the current session...
  const refreshed = await page.request.post("/api/auth/refresh");
  expect(refreshed.status()).toBe(200);
  const refreshCookie = (await context.cookies()).find(({ name }) => name === "refreshToken");
  expect(refreshCookie?.value).toBeTruthy();

  await logout(page);

  // ...but the same refresh token replayed after logout is rejected.
  await context.addCookies([refreshCookie!]);
  const replayed = await page.request.post("/api/auth/refresh");
  expect(replayed.status()).toBe(401);
});

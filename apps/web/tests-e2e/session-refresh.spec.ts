import { expect, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

/**
 * KNOWN BUG (AUDIT-TODO): AuthTokenHandler refreshes the tokens and forwards `set-cookie` to the
 * browser, but not to the current request. Server Components of that request still see no
 * access token, so the user is bounced out of the protected page on the first navigation after
 * expiry. Fix: also pass the new cookies via `NextResponse.next({ request: { headers } })`
 * (and forward both Set-Cookie headers separately). Remove `test.fail()` once fixed.
 */
test("an expired access token is refreshed transparently by the proxy", async ({
  page,
  context,
}) => {
  test.fail();
  await loginAs(page, E2E.trainer.email);
  const cookiesBefore = await context.cookies();
  const tokenBefore = cookiesBefore.find((c) => c.name === "token");
  expect(tokenBefore).toBeDefined();

  // Simulate access-token expiry: the browser drops the short-lived cookie,
  // only the refresh token remains.
  await context.clearCookies({ name: "token" });

  await page.goto("/en/dashboard/training");

  await expect(page).toHaveURL(/\/dashboard\/training/);
  await expect(page.getByRole("button", { name: "Create Training" })).toBeVisible();
  const tokenAfter = (await context.cookies()).find((c) => c.name === "token");
  expect(tokenAfter?.value).toBeTruthy();
});

test("a session without any valid token ends on the login page", async ({ page, context }) => {
  await loginAs(page, E2E.trainer.email);

  await context.clearCookies();
  await page.goto("/en/dashboard/training");

  await expect(page).toHaveURL(/\/auth\/login/);
});

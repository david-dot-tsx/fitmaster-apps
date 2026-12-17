import { expect, test } from "@playwright/test";

import { E2E, loginAs } from "./fixtures";

/**
 * Regression test for the SSR session leak (AUDIT-TODO, critical): `trpcServerClient` used to
 * batch SSR calls of different users made in the same tick into one HTTP request carrying only
 * one user's cookies. Fixed by using `httpLink` in `src/lib/trpc/client-server.ts`; the
 * deterministic unit test is `src/lib/trpc/__tests__/client-server.test.ts`.
 */
test("concurrent SSR requests never share a session", async ({ browser }) => {
  test.setTimeout(240_000);
  const customer = await (await browser.newContext()).newPage();
  const trainer = await (await browser.newContext()).newPage();
  await loginAs(customer, E2E.customer.email);
  await loginAs(trainer, E2E.trainer.email);

  for (let i = 0; i < 40; i++) {
    await Promise.all([
      customer.goto("/en/dashboard/training"),
      trainer.goto("/en/dashboard/training"),
    ]);

    await expect(customer.getByRole("button", { name: "Create Training" })).toHaveCount(0);
  }
});

import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";
import { Gender, Role } from "@repo/db/types";

import { API_PROCEDURE_ERRORS } from "../../src/consts/api-procedure-errors";
import { callerFor, createTestCaller } from "../helpers/caller";
import { createCustomer, createUser } from "../helpers/factories";

const profileInput = (nickname = "new-athlete") => ({
  nickname,
  bio: null,
  firstName: "Jan",
  lastName: "Kowalski",
  birthDate: new Date("1990-01-15"),
  gender: Gender.MALE,
  imageUrl: null,
  height: 182,
  weight: 78,
  goal: "Run a marathon",
});

describe("profile.createCustomerProfile (onboarding)", () => {
  it("creates the profile together with the customer profile", async () => {
    const user = await createUser({ role: Role.CUSTOMER });

    const created = await callerFor(user).profile.createCustomerProfile(profileInput());

    expect(created).toMatchObject({
      userId: user.id,
      nickname: "new-athlete",
      customerProfile: { height: 182, weight: 78, goal: "Run a marathon" },
    });
    const stored = await prisma.customerProfile.findFirstOrThrow({
      where: { profile: { userId: user.id } },
    });
    expect(stored.totalPoints).toBe(0);
  });

  it("rejects a second onboarding with CONFLICT", async () => {
    const { user } = await createCustomer();

    await expect(
      callerFor(user).profile.createCustomerProfile(profileInput()),
    ).rejects.toMatchObject({ code: "CONFLICT", message: API_PROCEDURE_ERRORS.CONFLICT });
    await expect(prisma.profile.count({ where: { userId: user.id } })).resolves.toBe(1);
  });

  it("validates the input", async () => {
    const user = await createUser({ role: Role.CUSTOMER });

    await expect(
      callerFor(user).profile.createCustomerProfile({ ...profileInput("ab"), height: 180.5 }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(prisma.profile.count()).resolves.toBe(0);
  });

  it("is not available to anonymous users", async () => {
    await expect(
      createTestCaller().caller.profile.createCustomerProfile(profileInput()),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("profile.getCustomerProfile", () => {
  it.each([
    ["userId", (c: Awaited<ReturnType<typeof createCustomer>>) => ({ userId: c.user.id })],
    ["email", (c: Awaited<ReturnType<typeof createCustomer>>) => ({ email: c.user.email })],
    [
      "nickname",
      (c: Awaited<ReturnType<typeof createCustomer>>) => ({ nickname: c.profile.nickname }),
    ],
  ])("finds a customer by %s", async (_, filter) => {
    const viewer = await createCustomer();
    const target = await createCustomer();

    const profile = await callerFor(viewer.user).profile.getCustomerProfile(filter(target));

    expect(profile).toMatchObject({
      userId: target.user.id,
      nickname: target.profile.nickname,
      customerProfile: { height: 180, weight: 80 },
    });
  });

  /**
   * KNOWN ISSUE: a missing profile fails output parsing and leaks as INTERNAL_SERVER_ERROR.
   * Remove `.fails` once an unknown user answers NOT_FOUND.
   */
  it.fails("answers NOT_FOUND for an unknown user", async () => {
    const { user } = await createCustomer();

    await expect(
      callerFor(user).profile.getCustomerProfile({ userId: randomUUID() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  /**
   * KNOWN ISSUE: with no filter the `where` is empty and the first profile in the table is
   * returned. Remove `.fails` once at least one filter is required.
   */
  it.fails("does not return an arbitrary profile when no filter is given", async () => {
    const viewer = await createCustomer();
    await createCustomer();

    await expect(callerFor(viewer.user).profile.getCustomerProfile({})).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});

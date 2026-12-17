import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";
import { Role } from "@repo/db/types";

import { API_PROCEDURE_ERRORS } from "../../src/consts/api-procedure-errors";
import { callerFor, createTestCaller } from "../helpers/caller";
import { createCustomer, createUser, DEFAULT_PASSWORD } from "../helpers/factories";

const anonymous = () => createTestCaller().caller;

describe("user.create (public registration)", () => {
  it("creates a CUSTOMER by default and stores a hashed password", async () => {
    const created = await anonymous().user.create({
      email: "new@test.dev",
      password: DEFAULT_PASSWORD,
    });

    expect(created.role).toBe(Role.CUSTOMER);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
    expect(stored.passwordHash).toBeTruthy();
    expect(stored.passwordHash).not.toBe(DEFAULT_PASSWORD);
  });

  it("rejects a duplicated email with CONFLICT", async () => {
    const existing = await createUser();

    await expect(
      anonymous().user.create({ email: existing.email, password: DEFAULT_PASSWORD }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: API_PROCEDURE_ERRORS.USER_ALREADY_EXISTS,
    });
  });

  it.each([Role.TRAINER, Role.ADMIN])(
    "ignores a requested %s role and registers a CUSTOMER",
    async (role) => {
      const email = `${role.toLowerCase()}@test.dev`;

      const created = await anonymous().user.create({
        email,
        password: DEFAULT_PASSWORD,
        // Not part of the input type: simulates a hand-crafted request.
        ...({ role } as object),
      });

      expect(created.role).toBe(Role.CUSTOMER);
      const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(stored.role).toBe(Role.CUSTOMER);
    },
  );

  it("a self-registered user has no access to staff procedures", async () => {
    const email = "wannabe-trainer@test.dev";
    await anonymous().user.create({
      email,
      password: DEFAULT_PASSWORD,
      ...({ role: Role.TRAINER } as object),
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });

    await expect(callerFor(user).training.listStaff({})).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("user.me", () => {
  it("returns the current user with profile", async () => {
    const { user, profile } = await createCustomer({ nickname: "me-nick" });

    const me = await callerFor(user).user.me();

    expect(me).toMatchObject({ id: user.id, email: user.email });
    expect(me.profile?.nickname).toBe(profile.nickname);
  });
});

describe("user.getById (staff)", () => {
  it("returns public user fields without the password hash", async () => {
    const trainer = await createUser({ role: Role.TRAINER });
    const { user } = await createCustomer();

    const found = await callerFor(trainer).user.getById({ id: user.id });

    expect(found).toEqual({
      id: user.id,
      email: user.email,
      role: Role.CUSTOMER,
      createdAt: user.createdAt,
    });
  });

  it("answers NOT_FOUND for an unknown user", async () => {
    const trainer = await createUser({ role: Role.TRAINER });

    await expect(callerFor(trainer).user.getById({ id: randomUUID() })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: API_PROCEDURE_ERRORS.NOT_FOUND,
    });
  });

  it("is forbidden for customers", async () => {
    const { user } = await createCustomer();

    await expect(callerFor(user).user.getById({ id: user.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("role middlewares", () => {
  it("rejects anonymous calls to protected procedures with UNAUTHORIZED", async () => {
    await expect(anonymous().user.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects a CUSTOMER on staff procedures with FORBIDDEN", async () => {
    const { user } = await createCustomer();

    await expect(callerFor(user).user.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(callerFor(user).training.listStaff({})).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it.each([Role.TRAINER, Role.ADMIN])("allows %s on staff procedures", async (role) => {
    const staff = await createUser({ role });

    await expect(callerFor(staff).user.list()).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: staff.id })]),
    );
  });

  /**
   * KNOWN ISSUE (AUDIT-TODO): role-specific middlewares answer UNAUTHORIZED,
   * which clients treat as an expired session. Remove `.fails` once they return FORBIDDEN.
   */
  it.fails("rejects a TRAINER on customer-only procedures with FORBIDDEN", async () => {
    const trainer = await createUser({ role: Role.TRAINER });

    await expect(callerFor(trainer).training.session.myTrainings()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

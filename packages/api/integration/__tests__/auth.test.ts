import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";

import { API_PROCEDURE_ERRORS } from "../../src/consts/api-procedure-errors";
import { hashRefreshToken } from "../../src/server/utils/refresh-token";
import { createTestCaller } from "../helpers/caller";
import { createUser, DEFAULT_PASSWORD } from "../helpers/factories";

const login = async (email: string, password = DEFAULT_PASSWORD) => {
  const { caller } = createTestCaller();

  return caller.auth.login({ email, password });
};

describe("auth.login", () => {
  it("returns tokens, sets cookies and stores only the hashed refresh token", async () => {
    const user = await createUser();
    const { caller, utils } = createTestCaller();

    const result = await caller.auth.login({ email: user.email, password: DEFAULT_PASSWORD });

    expect(result.token).toBe(`signed-token:${user.id}`);
    expect(utils.signToken).toHaveBeenCalledWith({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    expect(utils.setAuthToken).toHaveBeenCalledWith(result.token);
    expect(utils.setAuthRefreshToken).toHaveBeenCalledWith(result.refreshToken);

    const sessions = await prisma.session.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.refreshToken).toBe(hashRefreshToken(result.refreshToken));
    expect(sessions[0]!.refreshToken).not.toBe(result.refreshToken);
    expect(sessions[0]!.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("rejects a wrong password", async () => {
    const user = await createUser();

    await expect(login(user.email, "WrongPassword1!")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: API_PROCEDURE_ERRORS.INVALID_CREDENTIALS,
    });
    expect(await prisma.session.count()).toBe(0);
  });

  it("rejects an unknown email with the same error (no user enumeration)", async () => {
    await expect(login("nobody@test.dev")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: API_PROCEDURE_ERRORS.INVALID_CREDENTIALS,
    });
  });

  it("rejects invalid input before touching the database", async () => {
    await expect(login("not-an-email", "short")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("auth.refreshToken", () => {
  it("rotates the refresh token and invalidates the previous one", async () => {
    const user = await createUser();
    const first = await login(user.email);
    const { caller, utils } = createTestCaller();

    const second = await caller.auth.refreshToken({ refreshToken: first.refreshToken });

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(utils.setAuthRefreshToken).toHaveBeenCalledWith(second.refreshToken);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);

    await expect(
      createTestCaller().caller.auth.refreshToken({ refreshToken: first.refreshToken }),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: API_PROCEDURE_ERRORS.SESSION_EXPIRED_OR_INVALID,
    });
  });

  it("rejects an expired session", async () => {
    const user = await createUser();
    const { refreshToken } = await login(user.email);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await expect(
      createTestCaller().caller.auth.refreshToken({ refreshToken }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects an unknown refresh token", async () => {
    await expect(
      createTestCaller().caller.auth.refreshToken({ refreshToken: randomUUID() }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects a refresh from a different user agent", async () => {
    const user = await createUser();
    const { refreshToken } = await login(user.email);

    await expect(
      createTestCaller({ userAgent: "other-browser" }).caller.auth.refreshToken({ refreshToken }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", message: API_PROCEDURE_ERRORS.SESSION_INVALID });
  });
});

describe("auth.logout", () => {
  it("deletes the session and clears auth cookies", async () => {
    const user = await createUser();
    const { refreshToken } = await login(user.email);
    const { caller, utils } = createTestCaller();

    await caller.auth.logout({ refreshToken });

    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect(utils.clearAuth).toHaveBeenCalledOnce();
  });

  /**
   * KNOWN BUG (AUDIT-TODO): logout with an already removed session returns 500
   * and never clears cookies. Remove `.fails` once fixed.
   */
  it.fails("clears cookies even when the session no longer exists", async () => {
    const { caller, utils } = createTestCaller();

    await caller.auth.logout({ refreshToken: "already-gone" });

    expect(utils.clearAuth).toHaveBeenCalledOnce();
  });
});

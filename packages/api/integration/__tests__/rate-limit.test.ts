import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";

import { API_PROCEDURE_ERRORS } from "../../src/consts/api-procedure-errors";
import { RATE_LIMITS } from "../../src/server/rate-limit";
import { createTestCaller } from "../helpers/caller";
import { createUser, DEFAULT_PASSWORD } from "../helpers/factories";

const TOO_MANY = { code: "TOO_MANY_REQUESTS", message: API_PROCEDURE_ERRORS.TOO_MANY_REQUESTS };

const callerFromIp = (ip = "203.0.113.1") => createTestCaller({ ip }).caller;

/** Runs `attempt` `times` times, ignoring the procedure's own errors. */
const exhaust = async (times: number, attempt: () => Promise<unknown>) => {
  for (let i = 0; i < times; i++) {
    await attempt().catch(() => undefined);
  }
};

describe("auth.login rate limit", () => {
  const { max } = RATE_LIMITS.login;

  it(`blocks the ${max + 1}th attempt for the same email, even with the right password`, async () => {
    const user = await createUser();
    const caller = callerFromIp();
    await exhaust(max, () => caller.auth.login({ email: user.email, password: "WrongPass1!" }));

    await expect(
      caller.auth.login({ email: user.email, password: DEFAULT_PASSWORD }),
    ).rejects.toMatchObject(TOO_MANY);
    expect(await prisma.session.count()).toBe(0);
  });

  it("treats the email case-insensitively", async () => {
    const user = await createUser();
    const caller = callerFromIp();
    await exhaust(max, () =>
      caller.auth.login({ email: user.email.toUpperCase(), password: "WrongPass1!" }),
    );

    await expect(
      caller.auth.login({ email: user.email, password: DEFAULT_PASSWORD }),
    ).rejects.toMatchObject(TOO_MANY);
  });

  it("does not block other accounts or other IPs", async () => {
    const victim = await createUser();
    const other = await createUser();
    await exhaust(max, () =>
      callerFromIp().auth.login({ email: victim.email, password: "WrongPass1!" }),
    );

    await expect(
      callerFromIp().auth.login({ email: other.email, password: DEFAULT_PASSWORD }),
    ).resolves.toHaveProperty("token");
    await expect(
      callerFromIp("198.51.100.7").auth.login({ email: victim.email, password: DEFAULT_PASSWORD }),
    ).resolves.toHaveProperty("token");
  });
});

describe("auth.refreshToken rate limit", () => {
  it(`blocks the IP after ${RATE_LIMITS.refreshToken.max} attempts`, async () => {
    const caller = callerFromIp();
    await exhaust(RATE_LIMITS.refreshToken.max, () =>
      caller.auth.refreshToken({ refreshToken: "unknown-token" }),
    );

    await expect(caller.auth.refreshToken({ refreshToken: "unknown-token" })).rejects.toMatchObject(
      TOO_MANY,
    );
    await expect(
      callerFromIp("198.51.100.7").auth.refreshToken({ refreshToken: "unknown-token" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("user.create rate limit", () => {
  const { max } = RATE_LIMITS.register;
  const register = (i: number, ip?: string) =>
    callerFromIp(ip).user.create({ email: `user-${i}@test.dev`, password: DEFAULT_PASSWORD });

  it(`blocks registration from one IP after ${max} accounts`, async () => {
    for (let i = 0; i < max; i++) {
      await register(i);
    }

    await expect(register(max)).rejects.toMatchObject(TOO_MANY);
    expect(await prisma.user.count()).toBe(max);
    await expect(register(max, "198.51.100.7")).resolves.toHaveProperty("id");
  });
});

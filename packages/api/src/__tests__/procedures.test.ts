import { describe, expect, it } from "vitest";

import { Role } from "@repo/validators";

import {
  adminProcedure,
  customerProcedure,
  protectedProcedure,
  publicProcedure,
  router,
  staffProcedure,
  trainerProcedure,
} from "../server/trpc";
import type { SessionUser, TRPCContext } from "../server/types";

/**
 * Role middlewares exercised on a throwaway router, without a database.
 */
const testRouter = router({
  public: publicProcedure.query(() => "ok"),
  protected: protectedProcedure.query(({ ctx }) => ctx.sessionUser.id),
  admin: adminProcedure.query(() => "ok"),
  trainer: trainerProcedure.query(() => "ok"),
  customer: customerProcedure.query(() => "ok"),
  staff: staffProcedure.query(() => "ok"),
});

type ProcedureName = Exclude<keyof typeof testRouter._def.procedures, "public" | "protected">;

const callerAs = (role: SessionUser["role"] | null) => {
  const sessionUser = role ? { id: `${role}-id`, email: `${role}@test.dev`, role } : null;

  return testRouter.createCaller({ sessionUser } as unknown as TRPCContext);
};

const call = (role: SessionUser["role"] | null, procedure: ProcedureName) =>
  callerAs(role)[procedure]();

describe("tRPC procedures", () => {
  it("lets anyone call a public procedure", async () => {
    await expect(callerAs(null).public()).resolves.toBe("ok");
  });

  it("rejects anonymous calls to every non-public procedure with UNAUTHORIZED", async () => {
    for (const procedure of ["admin", "trainer", "customer", "staff"] as const) {
      await expect(call(null, procedure)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
    await expect(callerAs(null).protected()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("passes the session user to protected procedures", async () => {
    await expect(callerAs(Role.CUSTOMER).protected()).resolves.toBe(`${Role.CUSTOMER}-id`);
  });

  it.each([
    ["admin", Role.ADMIN],
    ["trainer", Role.TRAINER],
    ["customer", Role.CUSTOMER],
  ] as const)("lets the matching role call the %s procedure", async (procedure, role) => {
    await expect(call(role, procedure)).resolves.toBe("ok");
  });

  it.each([Role.ADMIN, Role.TRAINER])("lets %s call staff procedures", async (role) => {
    await expect(call(role, "staff")).resolves.toBe("ok");
  });

  it("rejects a customer on staff procedures with FORBIDDEN", async () => {
    await expect(call(Role.CUSTOMER, "staff")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it.each([
    ["admin", Role.TRAINER],
    ["admin", Role.CUSTOMER],
    ["trainer", Role.CUSTOMER],
    ["trainer", Role.ADMIN],
    ["customer", Role.TRAINER],
    ["customer", Role.ADMIN],
  ] as const)(
    "does not let a non-matching role into the %s procedure (%s)",
    async (procedure, role) => {
      await expect(call(role, procedure)).rejects.toBeDefined();
    },
  );

  /**
   * KNOWN ISSUE (AUDIT-TODO): role-specific middlewares answer UNAUTHORIZED for a signed-in
   * user with the wrong role; clients treat that as an expired session and try to refresh.
   * Remove `.fails` once they answer FORBIDDEN like staffProcedure.
   */
  it.fails.each([
    ["admin", Role.TRAINER],
    ["trainer", Role.CUSTOMER],
    ["customer", Role.TRAINER],
  ] as const)("answers FORBIDDEN in the %s procedure for %s", async (procedure, role) => {
    await expect(call(role, procedure)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

import { initTRPC, TRPCError } from "@trpc/server";
import { type OpenApiMeta } from "trpc-to-openapi";
import superjson from "superjson";

import { type Role as RoleType, Role } from "@repo/validators";

import { API_PROCEDURE_ERRORS } from "../consts/api-procedure-errors";
import { rateLimiter, type RateLimitRule } from "./rate-limit";
import type { TRPCContext } from "./types";

/**
 * Initialization of tRPC backend
 * Should be done only once per backend!
 */
const t = initTRPC.context<TRPCContext>().meta<OpenApiMeta>().create({
  transformer: superjson,
});

/**
 * isAuthed middleware to check if the user is authenticated
 */
const isAuthed = t.middleware(({ next, ctx }) => {
  if (!ctx.sessionUser) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You must be authenticated to access this resource.",
    });
  }

  return next({
    ctx: {
      sessionUser: ctx.sessionUser,
    },
  });
});

const isAdmin = isAuthed.unstable_pipe(({ next, ctx }) => {
  if (ctx.sessionUser.role !== "ADMIN") {
    throw new TRPCError({
      code: "UNAUTHORIZED",
    });
  }

  return next({ ctx });
});

const isTrainer = isAuthed.unstable_pipe(({ next, ctx }) => {
  if (ctx.sessionUser.role !== "TRAINER") {
    throw new TRPCError({
      code: "UNAUTHORIZED",
    });
  }

  return next({ ctx });
});

const isCustomer = isAuthed.unstable_pipe(({ next, ctx }) => {
  if (ctx.sessionUser.role !== "CUSTOMER") {
    throw new TRPCError({
      code: "UNAUTHORIZED",
    });
  }

  return next({ ctx });
});

const hasRole = (roles: RoleType[]) =>
  isAuthed.unstable_pipe(({ next, ctx }) => {
    if (!roles.includes(ctx.sessionUser.role)) {
      throw new TRPCError({
        code: "FORBIDDEN",
      });
    }

    return next({ ctx });
  });

/**
 * Rate limit middleware. Use it after `.input()` so `getKey` receives the validated input.
 * Every call counts, including each call of a batched HTTP request.
 */
export const rateLimit = <TInput>(
  name: string,
  rule: RateLimitRule,
  getKey: (opts: { ctx: TRPCContext; input: TInput }) => string,
) =>
  t.middleware(({ ctx, input, next }) => {
    const result = rateLimiter.hit(`${name}:${getKey({ ctx, input: input as TInput })}`, rule);

    if (!result.allowed) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: API_PROCEDURE_ERRORS.TOO_MANY_REQUESTS,
      });
    }

    return next();
  });

/**
 * Export reusable router and procedure helpers
 * that can be used throughout the router
 */
export const router = t.router;
export const publicProcedure = t.procedure;
export const protectedProcedure = t.procedure.use(isAuthed);
export const adminProcedure = t.procedure.use(isAdmin);
export const trainerProcedure = t.procedure.use(isTrainer);
export const customerProcedure = t.procedure.use(isCustomer);
export const staffProcedure = t.procedure.use(hasRole([Role.ADMIN, Role.TRAINER]));

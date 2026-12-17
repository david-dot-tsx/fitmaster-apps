import { type Mock, vi } from "vitest";

import { prisma } from "@repo/db/prisma";

import { appRouter } from "../../src/server/app-router";
import type { SessionUser, TRPCContext } from "../../src/server/types";

export const TEST_USER_AGENT = "vitest-agent";
export const REFRESH_TOKEN_TTL_SECONDS = 60 * 60;

type CreateTestCallerOptions = {
  sessionUser?: SessionUser | null;
  userAgent?: string;
  ip?: string;
};

type SpiedUtils = { [K in keyof TRPCContext["utils"]]: Mock<TRPCContext["utils"][K]> };

/**
 * Builds a tRPC caller with a real Prisma client and spied transport utilities
 * (cookies, JWT signing), so routers can be exercised without Fastify.
 */
export const createTestCaller = ({
  sessionUser = null,
  userAgent = TEST_USER_AGENT,
  ip = "127.0.0.1",
}: CreateTestCallerOptions = {}) => {
  const utils: SpiedUtils = {
    signToken: vi.fn(async (payload: SessionUser) => `signed-token:${payload.id}`),
    clearAuth: vi.fn(),
    setAuthToken: vi.fn(),
    setAuthRefreshToken: vi.fn(),
  };

  const ctx: TRPCContext = {
    prisma,
    sessionUser,
    sessionDeviceType: undefined,
    client: {
      userAgent,
      ip,
      deviceInfo: { name: "test-device", os: "test-os" },
    },
    utils,
    config: { refreshTokenExpiresInSeconds: REFRESH_TOKEN_TTL_SECONDS },
  };

  const caller: ReturnType<typeof appRouter.createCaller> = appRouter.createCaller(ctx);

  return { caller, ctx, utils };
};

/** Shortcut: caller authenticated as the given user. */
export const callerFor = (user: { id: string; email: string; role: SessionUser["role"] }) =>
  createTestCaller({ sessionUser: { id: user.id, email: user.email, role: user.role } }).caller;

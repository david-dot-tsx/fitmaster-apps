import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

import { API_HEADERS_KEYS } from "@repo/api/headers";
import { AUTH_COOKIES_NAMES } from "@repo/api/cookies";
import type * as ApiServer from "@repo/api/server";

/**
 * HTTP-level tests of the real Fastify plugins (jwt, cookie, cors, tRPC adapter and context)
 * with a small test router instead of the app router, so no database is needed.
 */

const env = vi.hoisted(() => ({
  NODE_ENV: "test" as string,
  TRPC_PATH: "trpc",
  CORS_ORIGIN: "https://app.fitmaster.test",
  JWT_SECRET: "test-jwt-secret",
  JWT_TOKEN_EXPIRES_IN_SECONDS: 900,
  JWT_REFRESH_TOKEN_EXPIRES_IN_SECONDS: 3600,
  COOKIE_SECRET: "test-cookie-secret-test-cookie-secret",
  COOKIE_TOKEN_MAX_AGE_IN_SECONDS: 900,
  COOKIE_REFRESH_TOKEN_MAX_AGE_IN_SECONDS: 604800,
}));

vi.mock("@/env", () => ({ env }));
vi.mock("@repo/db/prisma", () => ({ prisma: {} }));

vi.mock("@repo/api/server", async (importOriginal) => {
  const actual = await importOriginal<typeof ApiServer>();
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<ApiServer.TRPCContext>().create();

  const testRouter = t.router({
    whoami: t.procedure.query(({ ctx }) => ctx.sessionUser),
    client: t.procedure.query(({ ctx }) => ({
      deviceType: ctx.sessionDeviceType ?? null,
      userAgent: ctx.client.userAgent ?? null,
    })),
    issueTokens: t.procedure.mutation(async ({ ctx }) => {
      const token = await ctx.utils.signToken({
        id: "user-1",
        email: "user@test.dev",
        role: "CUSTOMER",
      });
      ctx.utils.setAuthToken(token);
      ctx.utils.setAuthRefreshToken("refresh-1");

      return { token };
    }),
    clear: t.procedure.mutation(({ ctx }) => {
      ctx.utils.clearAuth();

      return null;
    }),
  });

  return { ...actual, appRouter: testRouter };
});

let app: FastifyInstance | undefined;

const buildApp = async () => {
  vi.resetModules();
  const { default: Fastify } = await import("fastify");
  const server = Fastify();
  await server.register((await import("@/plugins/auth")).default);
  await server.register((await import("@/plugins/cors")).default);
  await server.register((await import("@/plugins/cookie")).default);
  await server.register((await import("@/plugins/trpc")).default);
  await server.ready();
  app = server;

  return server;
};

afterEach(async () => {
  await app?.close();
  app = undefined;
  env.NODE_ENV = "test";
});

const SESSION_USER = { id: "user-1", email: "user@test.dev", role: "CUSTOMER" } as const;

const whoami = (server: FastifyInstance, headers: Record<string, string> = {}) =>
  server
    .inject({ method: "GET", url: `/${env.TRPC_PATH}/whoami`, headers })
    .then((res) => res.json().result.data);

const issueTokens = (server: FastifyInstance) =>
  server.inject({
    method: "POST",
    url: `/${env.TRPC_PATH}/issueTokens`,
    headers: { "content-type": "application/json" },
    payload: {},
  });

describe("auth cookies over HTTP", () => {
  it("sets httpOnly, secure, SameSite=None token and refresh cookies", async () => {
    const server = await buildApp();

    const res = await issueTokens(server);

    expect(res.statusCode).toBe(200);
    const byName = Object.fromEntries(res.cookies.map((cookie) => [cookie.name, cookie]));
    expect(byName[AUTH_COOKIES_NAMES.TOKEN]).toMatchObject({
      value: res.json().result.data.token,
      httpOnly: true,
      secure: true,
      sameSite: "None",
      path: "/",
      maxAge: env.COOKIE_TOKEN_MAX_AGE_IN_SECONDS,
    });
    expect(byName[AUTH_COOKIES_NAMES.REFRESH_TOKEN]).toMatchObject({
      value: "refresh-1",
      httpOnly: true,
      secure: true,
      maxAge: env.COOKIE_REFRESH_TOKEN_MAX_AGE_IN_SECONDS,
    });
  });

  it("drops the secure flag only for NODE_ENV=local", async () => {
    env.NODE_ENV = "local";
    const server = await buildApp();

    const res = await issueTokens(server);

    expect(res.cookies.every((cookie) => !cookie.secure)).toBe(true);
  });

  it("signs a JWT with the session user and the configured lifetime", async () => {
    const server = await buildApp();

    const { token } = (await issueTokens(server)).json().result.data;
    const decoded = server.jwt.verify<typeof SESSION_USER & { iat: number; exp: number }>(token);

    expect(decoded).toMatchObject(SESSION_USER);
    expect(decoded.exp - decoded.iat).toBe(env.JWT_TOKEN_EXPIRES_IN_SECONDS);
  });

  it("expires both cookies on clearAuth", async () => {
    const server = await buildApp();

    const res = await server.inject({
      method: "POST",
      url: `/${env.TRPC_PATH}/clear`,
      headers: { "content-type": "application/json" },
      payload: {},
    });

    const cleared = res.cookies.filter((cookie) => cookie.value === "");
    expect(cleared.map(({ name }) => name).sort()).toEqual(
      [AUTH_COOKIES_NAMES.REFRESH_TOKEN, AUTH_COOKIES_NAMES.TOKEN].sort(),
    );
    for (const cookie of cleared) {
      expect(cookie.expires!.getTime()).toBeLessThanOrEqual(Date.now());
    }
  });
});

describe("session resolution", () => {
  it("authenticates with the token cookie", async () => {
    const server = await buildApp();
    const token = server.jwt.sign(SESSION_USER);

    await expect(whoami(server, { cookie: `token=${token}` })).resolves.toEqual(SESSION_USER);
  });

  it("authenticates with a Bearer header (mobile)", async () => {
    const server = await buildApp();
    const token = server.jwt.sign(SESSION_USER);

    await expect(whoami(server, { authorization: `Bearer ${token}` })).resolves.toEqual(
      SESSION_USER,
    );
  });

  it("prefers the cookie over the Bearer header", async () => {
    const server = await buildApp();
    const cookieToken = server.jwt.sign(SESSION_USER);
    const headerToken = server.jwt.sign({ ...SESSION_USER, id: "someone-else" });

    await expect(
      whoami(server, { cookie: `token=${cookieToken}`, authorization: `Bearer ${headerToken}` }),
    ).resolves.toMatchObject({ id: SESSION_USER.id });
  });

  it.each<[string, (server: FastifyInstance) => string]>([
    [
      "has a tampered signature",
      (server) => `${server.jwt.sign(SESSION_USER).split(".").slice(0, 2).join(".")}.forged`,
    ],
    [
      "is expired",
      (server) =>
        server.jwt.sign(
          { ...SESSION_USER, iat: Math.floor(Date.now() / 1000) - 120 },
          { expiresIn: 60 },
        ),
    ],
    ["has an unexpected payload", (server) => server.jwt.sign({ id: 1 })],
  ])("treats the request as anonymous when the token %s", async (_, makeToken) => {
    const server = await buildApp();

    await expect(
      whoami(server, { authorization: `Bearer ${makeToken(server)}` }),
    ).resolves.toBeNull();
  });

  it("passes the client type and user agent to the context", async () => {
    const server = await buildApp();

    const res = await server.inject({
      method: "GET",
      url: `/${env.TRPC_PATH}/client`,
      headers: { [API_HEADERS_KEYS.X_CLIENT_TYPE]: "mobile", "user-agent": "FitMaster/1.0" },
    });

    expect(res.json().result.data).toEqual({ deviceType: "mobile", userAgent: "FitMaster/1.0" });
  });
});

describe("CORS", () => {
  it("allows credentialed requests from the configured origin", async () => {
    const server = await buildApp();

    const res = await server.inject({
      method: "OPTIONS",
      url: `/${env.TRPC_PATH}/whoami`,
      headers: {
        origin: env.CORS_ORIGIN,
        "access-control-request-method": "GET",
      },
    });

    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(env.CORS_ORIGIN);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("never reflects a foreign origin", async () => {
    const server = await buildApp();

    const res = await server.inject({
      method: "OPTIONS",
      url: `/${env.TRPC_PATH}/whoami`,
      headers: { origin: "https://evil.test", "access-control-request-method": "GET" },
    });

    expect(res.headers["access-control-allow-origin"]).not.toBe("https://evil.test");
  });
});

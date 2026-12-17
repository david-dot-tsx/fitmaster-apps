import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * OpenAPI / REST layer generated from the real app router (no database: every request
 * below is rejected or answered before Prisma is touched).
 */

const env = vi.hoisted(() => ({
  NODE_ENV: "test",
  HOST: "0.0.0.0",
  PORT: 3001,
  TRPC_PATH: "trpc",
  SWAGGER_PATH: "docs",
  JWT_SECRET: "test-jwt-secret",
  JWT_TOKEN_EXPIRES_IN_SECONDS: 900,
  JWT_REFRESH_TOKEN_EXPIRES_IN_SECONDS: 3600,
  COOKIE_SECRET: "test-cookie-secret-test-cookie-secret",
  COOKIE_TOKEN_MAX_AGE_IN_SECONDS: 900,
  COOKIE_REFRESH_TOKEN_MAX_AGE_IN_SECONDS: 604800,
}));

vi.mock("@/env", () => ({ env }));
vi.mock("@repo/db/prisma", () => ({ prisma: {} }));

let server: FastifyInstance;

beforeAll(async () => {
  server = Fastify();
  await server.register((await import("@/plugins/auth")).default);
  await server.register((await import("@/plugins/cookie")).default);
  await server.register((await import("@/plugins/swagger")).default);
  await server.ready();
});

afterAll(async () => {
  await server.close();
});

describe("OpenAPI document", () => {
  it("is served and lists the app router procedures", async () => {
    const res = await server.inject({ method: "GET", url: "/openapi.json" });

    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json().paths)).toEqual(
      expect.arrayContaining(["/auth.login", "/exercise.list", "/training.listPublished"]),
    );
  });

  it("serves the Swagger UI under SWAGGER_PATH", async () => {
    const res = await server.inject({ method: "GET", url: `/${env.SWAGGER_PATH}/` });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
  });

  /**
   * KNOWN ISSUE (AUDIT-TODO): `basePath: \`/env.TRPC_PATH\`` is a string literal, so REST
   * routes are mounted under "/env.TRPC_PATH" instead of "/trpc".
   * Remove `.fails` once the template literal is fixed.
   */
  it.fails("mounts REST routes under TRPC_PATH", async () => {
    const res = await server.inject({ method: "GET", url: `/${env.TRPC_PATH}/exercise.list` });

    expect(res.statusCode).toBe(401);
  });
});

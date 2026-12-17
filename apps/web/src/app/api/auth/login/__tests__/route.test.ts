import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_PROCEDURE_ERRORS } from "@repo/api/client";

import { POST } from "@/app/api/auth/login/route";

const login = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth-cookie-builder", () => ({ AuthCookieBuilder: {} }));
vi.mock("@/lib/trpc/client-server", () => ({
  trpcServerClient: { auth: { login: { mutate: login } } },
}));

const request = () =>
  new Request("http://localhost/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "a@b.dev", password: "Password123!" }),
  });

describe("POST /api/auth/login errors", () => {
  beforeEach(() => {
    login.mockReset();
  });

  it.each([
    [API_PROCEDURE_ERRORS.INVALID_CREDENTIALS, 401],
    [API_PROCEDURE_ERRORS.TOO_MANY_REQUESTS, 429],
  ])("forwards %s as HTTP %i", async (message, status) => {
    login.mockRejectedValue(new Error(message));

    const res = await POST(request());

    expect(res.status).toBe(status);
    await expect(res.json()).resolves.toEqual({ error: { message } });
  });

  it("hides unexpected errors behind a 500", async () => {
    login.mockRejectedValue(new Error("db down"));

    const res = await POST(request());

    expect(res.status).toBe(500);
  });
});

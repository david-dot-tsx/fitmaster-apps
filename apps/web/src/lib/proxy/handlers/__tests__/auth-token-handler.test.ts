// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AUTH_COOKIES_NAMES } from "@repo/api/cookies";

import { AuthTokenHandler } from "@/lib/proxy/handlers/auth-token-handler";
import { type HandlerBag } from "@/lib/proxy/handlers/abstract-handler";
import { hasSessionTokensAction } from "@/actions/session.actions";

vi.mock("server-only", () => ({}));
vi.mock("@/actions/session.actions", () => ({ hasSessionTokensAction: vi.fn() }));

const hasTokens = vi.mocked(hasSessionTokensAction);
const fetchMock = vi.fn();

const bag = (path: string): HandlerBag => ({
  request: new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: { cookie: "refreshToken=abc" },
  }),
  redirectUrl: null,
  cookiesBag: [],
  headersBag: {},
});

const run = (path: string) => new AuthTokenHandler().handle(bag(path));

describe("AuthTokenHandler", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    hasTokens.mockReset();
  });

  it("passes through when both tokens are present", async () => {
    hasTokens.mockResolvedValue({ hasToken: true, hasRefreshToken: true });

    const result = await run("/en/dashboard");

    expect(result.redirectUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes an expired access token and forwards the new cookies", async () => {
    hasTokens.mockResolvedValue({ hasToken: false, hasRefreshToken: true });
    fetchMock.mockResolvedValue(
      new Response(null, { status: 200, headers: { "set-cookie": "token=new; Path=/" } }),
    );

    const result = await run("/en/dashboard");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/auth/refresh",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ cookie: "refreshToken=abc" }),
      }),
    );
    expect(result.redirectUrl).toBeNull();
    expect(result.headersBag["set-cookie"]).toBe("token=new; Path=/");
  });

  it("redirects to login and clears both cookies when the refresh fails", async () => {
    hasTokens.mockResolvedValue({ hasToken: false, hasRefreshToken: true });
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    const result = await run("/en/dashboard");

    expect(result.redirectUrl?.pathname).toBe("/auth/login");
    expect(result.cookiesBag).toEqual([
      { name: AUTH_COOKIES_NAMES.TOKEN, value: undefined },
      { name: AUTH_COOKIES_NAMES.REFRESH_TOKEN, value: undefined },
    ]);
  });

  it("redirects to login when the refresh request throws", async () => {
    hasTokens.mockResolvedValue({ hasToken: false, hasRefreshToken: true });
    fetchMock.mockRejectedValue(new Error("network down"));

    const result = await run("/en/dashboard");

    expect(result.redirectUrl?.pathname).toBe("/auth/login");
  });

  it.each(["/", "/en", "/en/auth/login", "/pl/auth/register"])(
    "lets anonymous users reach public path %s",
    async (path) => {
      hasTokens.mockResolvedValue({ hasToken: false, hasRefreshToken: false });

      const result = await run(path);

      expect(result.redirectUrl).toBeNull();
    },
  );

  it.each(["/en/dashboard", "/en/dashboard/training"])(
    "redirects anonymous users from protected path %s",
    async (path) => {
      hasTokens.mockResolvedValue({ hasToken: false, hasRefreshToken: false });

      const result = await run(path);

      expect(result.redirectUrl?.pathname).toBe("/auth/login");
    },
  );
});

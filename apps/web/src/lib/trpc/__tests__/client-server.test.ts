// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";

import superjson from "superjson";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression test for the SSR session leak: concurrent server-side calls made on behalf of
 * different users must each carry their own cookies. Next.js resolves `cookies()` from the
 * async context of the current request; AsyncLocalStorage reproduces that here.
 */

// Read lazily by the `next/headers` mock below, only after the module is initialised.
const requestCookies = new AsyncLocalStorage<string>();

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_API_URL: "http://backend.test", NEXT_PUBLIC_API_TRPC_PATH: "/trpc" },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ toString: () => requestCookies.getStore() ?? "" }),
}));

const fetchMock = vi.fn();

/** Fake backend: `user.me` answers with the user named in the `token` cookie. */
const respond = (url: string, init: RequestInit) => {
  const cookie = new Headers(init.headers).get("cookie") ?? "";
  const userId = /token=([^;]+)/.exec(cookie)?.[1] ?? null;
  const result = { result: { data: superjson.serialize({ id: userId }) } };
  const isBatch = new URL(url).searchParams.get("batch") === "1";
  const operations = isBatch ? new URL(url).pathname.split("/").pop()!.split(",") : [null];

  return new Response(JSON.stringify(isBatch ? operations.map(() => result) : result), {
    headers: { "content-type": "application/json" },
  });
};

const asUser = <T>(userId: string, fn: () => Promise<T>) =>
  requestCookies.run(`token=${userId}; refreshToken=r-${userId}`, fn);

describe("server tRPC client", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => respond(url, init));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("never mixes cookies of concurrent requests from different users", async () => {
    const { trpcServerClient } = await import("@/lib/trpc/client-server");

    const [customer, trainer] = await Promise.all([
      asUser("customer", () => trpcServerClient.user.me.query()),
      asUser("trainer", () => trpcServerClient.user.me.query()),
    ]);

    expect(customer).toEqual({ id: "customer" });
    expect(trainer).toEqual({ id: "trainer" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("forwards the request cookies to the backend", async () => {
    const { trpcServerClient } = await import("@/lib/trpc/client-server");

    await asUser("trainer", () => trpcServerClient.user.me.query());

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain("http://backend.test/trpc/user.me");
    expect(new Headers(init.headers).get("cookie")).toBe("token=trainer; refreshToken=r-trainer");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthRefreshFetch, type FetchLike } from "@/lib/trpc/auth-refresh-fetch";

const REFRESH_URL = "https://api.test/trpc/auth.refreshToken";
const API_URL = "https://api.test/trpc/user.me";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const refreshSuccess = (token = "new-token", refreshToken = "new-refresh") =>
  json({ result: { data: { json: { token, refreshToken } } } });

const setup = (refreshToken: string | null = "old-refresh") => {
  const fetchImpl = vi.fn<FetchLike>();
  const onRefreshed = vi.fn(async () => {});
  const onRefreshFailed = vi.fn(async () => {});
  const authFetch = createAuthRefreshFetch({
    refreshUrl: REFRESH_URL,
    getRefreshToken: () => refreshToken,
    onRefreshed,
    onRefreshFailed,
    fetchImpl,
  });

  return { authFetch, fetchImpl, onRefreshed, onRefreshFailed };
};

describe("createAuthRefreshFetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns successful responses untouched", async () => {
    const { authFetch, fetchImpl, onRefreshed } = setup();
    fetchImpl.mockResolvedValueOnce(json({ ok: true }));

    const response = await authFetch(API_URL, { method: "GET" });

    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl).toHaveBeenCalledWith(API_URL, { method: "GET", credentials: "omit" });
    expect(onRefreshed).not.toHaveBeenCalled();
  });

  it("does not try to refresh without a refresh token", async () => {
    const { authFetch, fetchImpl } = setup(null);
    fetchImpl.mockResolvedValueOnce(json({}, 401));

    const response = await authFetch(API_URL);

    expect(response.status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("on 401 refreshes the tokens, stores them and retries with the new access token", async () => {
    const { authFetch, fetchImpl, onRefreshed } = setup();
    fetchImpl
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(refreshSuccess())
      .mockResolvedValueOnce(json({ ok: true }));

    const response = await authFetch(API_URL, { headers: { "x-client": "mobile" } });

    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenNthCalledWith(2, REFRESH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ json: { refreshToken: "old-refresh" } }),
    });
    expect(onRefreshed).toHaveBeenCalledWith({ token: "new-token", refreshToken: "new-refresh" });
    expect(fetchImpl).toHaveBeenNthCalledWith(3, API_URL, {
      headers: { "x-client": "mobile", Authorization: "Bearer new-token" },
    });
  });

  it("logs the user out and returns the original 401 when the refresh is rejected", async () => {
    const { authFetch, fetchImpl, onRefreshed, onRefreshFailed } = setup();
    fetchImpl
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ error: { json: { message: "SESSION_EXPIRED" } } }, 401));

    const response = await authFetch(API_URL);

    expect(response.status).toBe(401);
    expect(onRefreshFailed).toHaveBeenCalledOnce();
    expect(onRefreshed).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("logs the user out when the refresh payload has an unexpected shape", async () => {
    const { authFetch, fetchImpl, onRefreshFailed } = setup();
    fetchImpl
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ result: { data: { json: { token: 1 } } } }));

    await authFetch(API_URL);

    expect(onRefreshFailed).toHaveBeenCalledOnce();
  });

  /**
   * KNOWN ISSUE (AUDIT / SENIOR-ROADMAP): parallel 401s each send their own refresh request with
   * the same refresh token. The server rotates the token on the first one, so the second fails and
   * logs the user out. Expected: a single shared ("single-flight") refresh. Remove `.fails` once fixed.
   */
  it.fails("shares one refresh between concurrent 401 responses", async () => {
    const { authFetch, fetchImpl } = setup();
    fetchImpl.mockImplementation(async (input) =>
      String(input) === REFRESH_URL ? refreshSuccess() : json({}, 401),
    );

    await Promise.all([authFetch(API_URL), authFetch(API_URL)]);

    const refreshCalls = fetchImpl.mock.calls.filter(([input]) => String(input) === REFRESH_URL);
    expect(refreshCalls).toHaveLength(1);
  });
});

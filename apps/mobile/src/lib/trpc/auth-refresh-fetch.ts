import { authRefreshTokenOutputSchema, type AuthTokens } from "@repo/validators";

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type CreateAuthRefreshFetchOptions = {
  /** Full URL of the `auth.refreshToken` procedure. */
  refreshUrl: string;
  getRefreshToken: () => string | null;
  onRefreshed: (tokens: AuthTokens) => Promise<void>;
  onRefreshFailed: () => Promise<void>;
  fetchImpl?: FetchLike;
};

/**
 * fetch wrapper for the tRPC link: on 401 it exchanges the refresh token for new tokens
 * and retries the original request once with the new access token.
 */
export const createAuthRefreshFetch = ({
  refreshUrl,
  getRefreshToken,
  onRefreshed,
  onRefreshFailed,
  fetchImpl = fetch,
}: CreateAuthRefreshFetchOptions) => {
  return async (url: RequestInfo | URL, options?: RequestInit): Promise<Response> => {
    const response = await fetchImpl(url, {
      ...options,
      credentials: "omit", // TODO: Change to "include" when the backend is ready
    });
    const refreshToken = getRefreshToken();

    if (response.status !== 401 || !refreshToken) {
      return response;
    }

    const refreshTokensResponse = await fetchImpl(refreshUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ json: { refreshToken } }),
    });
    const data = (await refreshTokensResponse.json()) as {
      result?: { data?: { json?: unknown } };
    };
    const parsedTokens = authRefreshTokenOutputSchema.safeParse(data.result?.data?.json);

    if (!parsedTokens.success) {
      await onRefreshFailed();

      return response;
    }

    await onRefreshed(parsedTokens.data);

    return fetchImpl(url, {
      ...options,
      headers: {
        ...options?.headers,
        Authorization: `Bearer ${parsedTokens.data.token}`,
      },
    });
  };
};

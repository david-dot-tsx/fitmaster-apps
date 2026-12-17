import { beforeEach, describe, expect, it, vi } from "vitest";

import { AUTH_COOKIES_NAMES } from "@repo/api/cookies";

import { useAuthStore } from "@/providers/auth/auth.store";
import { AUTH_STATUS } from "@/providers/auth/types";

const secureStore = vi.hoisted(() => {
  const data = new Map<string, string>();

  return {
    data,
    getItemAsync: vi.fn(async (key: string) => data.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => void data.set(key, value)),
    deleteItemAsync: vi.fn(async (key: string) => void data.delete(key)),
  };
});

vi.mock("expo-secure-store", () => secureStore);

const actions = () => useAuthStore.getState().actions;
const state = () => useAuthStore.getState().state;

describe("auth store", () => {
  beforeEach(() => {
    secureStore.data.clear();
    vi.clearAllMocks();
    useAuthStore.setState({
      state: { authStatus: AUTH_STATUS.LOADING, token: null, refreshToken: null },
    });
  });

  it("starts in the LOADING state", () => {
    expect(state()).toEqual({ authStatus: AUTH_STATUS.LOADING, token: null, refreshToken: null });
  });

  it("setAuthenticated persists both tokens in SecureStore and updates the state", async () => {
    await actions().setAuthenticated("token-1", "refresh-1");

    expect(secureStore.data.get(AUTH_COOKIES_NAMES.TOKEN)).toBe("token-1");
    expect(secureStore.data.get(AUTH_COOKIES_NAMES.REFRESH_TOKEN)).toBe("refresh-1");
    expect(state()).toEqual({
      authStatus: AUTH_STATUS.AUTHENTICATED,
      token: "token-1",
      refreshToken: "refresh-1",
    });
  });

  it("setUnauthenticated removes the tokens and resets the state", async () => {
    await actions().setAuthenticated("token-1", "refresh-1");

    await actions().setUnauthenticated();

    expect(secureStore.data.size).toBe(0);
    expect(state()).toEqual({
      authStatus: AUTH_STATUS.UNAUTHENTICATED,
      token: null,
      refreshToken: null,
    });
  });

  it("loadTokens reads persisted tokens (e.g. after an app restart)", async () => {
    secureStore.data.set(AUTH_COOKIES_NAMES.TOKEN, "persisted-token");
    secureStore.data.set(AUTH_COOKIES_NAMES.REFRESH_TOKEN, "persisted-refresh");

    await expect(actions().loadTokens()).resolves.toEqual({
      token: "persisted-token",
      refreshToken: "persisted-refresh",
    });
  });

  it("does not update the state when persisting fails", async () => {
    secureStore.setItemAsync.mockRejectedValueOnce(new Error("keychain locked"));

    await expect(actions().setAuthenticated("token-1", "refresh-1")).rejects.toThrow();

    expect(state().authStatus).toBe(AUTH_STATUS.LOADING);
  });
});

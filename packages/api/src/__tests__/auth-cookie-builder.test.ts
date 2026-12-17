import { describe, expect, it } from "vitest";

import { AUTH_COOKIES_NAMES } from "../cookies/const";
import { AuthCookieBuilder } from "../cookies/get-auth-cookie-settings";

const builder = (secure = true) =>
  new AuthCookieBuilder({ tokenMaxAgeInSeconds: 60, refreshTokenMaxAgeInSeconds: 3600, secure });

describe("AuthCookieBuilder", () => {
  it("uses the access-token max age for the token cookie", () => {
    const { name, value, cookieSettings } = builder().getAuthCookieSettings({
      name: AUTH_COOKIES_NAMES.TOKEN,
      value: "abc",
    });

    expect({ name, value }).toEqual({ name: AUTH_COOKIES_NAMES.TOKEN, value: "abc" });
    expect(cookieSettings.maxAge).toBe(60);
  });

  it("uses the refresh max age for the refresh-token cookie", () => {
    const { cookieSettings } = builder().getAuthCookieSettings({
      name: AUTH_COOKIES_NAMES.REFRESH_TOKEN,
      value: "abc",
    });

    expect(cookieSettings.maxAge).toBe(3600);
  });

  it("always sets httpOnly and a root path, honours secure and sameSite", () => {
    const { cookieSettings } = builder(false).getAuthCookieSettings({
      name: AUTH_COOKIES_NAMES.TOKEN,
      value: "abc",
      sameSite: "lax",
    });

    expect(cookieSettings).toMatchObject({
      httpOnly: true,
      path: "/",
      secure: false,
      sameSite: "lax",
    });
  });

  it("defaults sameSite to none (web and API on different domains)", () => {
    const { cookieSettings } = builder().getAuthCookieSettings({
      name: AUTH_COOKIES_NAMES.TOKEN,
      value: "abc",
    });

    expect(cookieSettings.sameSite).toBe("none");
  });
});

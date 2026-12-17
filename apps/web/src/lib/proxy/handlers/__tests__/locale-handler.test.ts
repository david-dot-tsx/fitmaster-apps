// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { type HandlerBag } from "@/lib/proxy/handlers/abstract-handler";
import { LocaleHandler } from "@/lib/proxy/handlers/locale-handler";
import { COOKIES_NAMES } from "@/consts/cookies";

vi.mock("server-only", () => ({}));

const ORIGIN = "http://localhost:3000";

const run = (
  path: string,
  {
    cookieLocale,
    acceptLanguage,
    redirectUrl = null,
  }: { cookieLocale?: string; acceptLanguage?: string; redirectUrl?: string | null } = {},
) => {
  const headers: Record<string, string> = {};
  if (cookieLocale) headers.cookie = `${COOKIES_NAMES.LOCALE}=${cookieLocale}`;
  if (acceptLanguage) headers["accept-language"] = acceptLanguage;

  const bag: HandlerBag = {
    request: new NextRequest(new URL(path, ORIGIN), { headers }),
    redirectUrl: redirectUrl ? new URL(redirectUrl, ORIGIN) : null,
    cookiesBag: [],
    headersBag: {},
  };

  return new LocaleHandler().handle(bag);
};

const redirectPath = (result: HandlerBag) =>
  result.redirectUrl ? result.redirectUrl.pathname + result.redirectUrl.search : null;

describe("LocaleHandler", () => {
  it("leaves an already localized path untouched", async () => {
    const result = await run("/es/dashboard", { cookieLocale: "pl", acceptLanguage: "en" });

    expect(result.redirectUrl).toBeNull();
    expect(result.cookiesBag).toEqual([]);
  });

  it("redirects to the locale stored in the cookie", async () => {
    const result = await run("/dashboard", { cookieLocale: "es", acceptLanguage: "pl" });

    expect(redirectPath(result)).toBe("/es/dashboard");
  });

  it("uses the browser language when there is no cookie", async () => {
    const result = await run("/dashboard", { acceptLanguage: "es-ES,es;q=0.9,en;q=0.8" });

    expect(redirectPath(result)).toBe("/es/dashboard");
  });

  it("remembers the chosen locale in a cookie for a year", async () => {
    const result = await run("/", { acceptLanguage: "en-GB" });

    expect(redirectPath(result)).toBe("/en/");
    expect(result.cookiesBag).toHaveLength(1);
    const [cookie] = result.cookiesBag;
    expect(cookie).toMatchObject({ name: COOKIES_NAMES.LOCALE, value: "en" });
    const expires = cookie!.cookieSettings!.expires as Date;
    const days = (expires.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(364);
    expect(days).toBeLessThan(367);
  });

  it("localizes a redirect set by an earlier handler", async () => {
    const result = await run("/en/dashboard", { redirectUrl: "/auth/login" });

    expect(redirectPath(result)).toBe("/en/auth/login");
  });

  it("keeps a redirect that is already localized", async () => {
    const result = await run("/dashboard", { cookieLocale: "pl", redirectUrl: "/es/auth/login" });

    expect(redirectPath(result)).toBe("/es/auth/login");
  });

  /**
   * KNOWN ISSUE: `accept-language` returns its first registered language ("pl") when the header
   * is missing or unsupported, so `initOptions.fallbackLng` ("en") is never reached.
   * Remove `.fails` once the handler falls back to the configured fallback locale.
   */
  it.fails("falls back to English without a usable browser language", async () => {
    const missing = await run("/dashboard");
    const unsupported = await run("/dashboard", { acceptLanguage: "de-DE,de;q=0.9" });

    expect(redirectPath(missing)).toBe("/en/dashboard");
    expect(redirectPath(unsupported)).toBe("/en/dashboard");
  });

  /**
   * KNOWN ISSUE: the redirect URL is built from the pathname only, so query params are lost
   * (e.g. a shared link with filters). Remove `.fails` once the search is preserved.
   */
  it.fails("keeps the query string when adding the locale", async () => {
    const result = await run("/dashboard/training?status=PUBLISHED", { cookieLocale: "en" });

    expect(redirectPath(result)).toBe("/en/dashboard/training?status=PUBLISHED");
  });

  /**
   * KNOWN ISSUE: locale detection uses `startsWith("/pl")` without a segment boundary, so any
   * route starting with "pl", "en" or "es" (e.g. "/plans", "/english") is taken as localized.
   * Remove `.fails` once detection checks the whole first segment.
   */
  it.fails(
    "does not mistake a route starting with a locale code for a localized path",
    async () => {
      const result = await run("/plans", { cookieLocale: "en" });

      expect(redirectPath(result)).toBe("/en/plans");
    },
  );
});

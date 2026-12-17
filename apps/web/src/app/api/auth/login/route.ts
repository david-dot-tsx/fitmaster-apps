import { NextResponse } from "next/server";

import { API_PROCEDURE_ERRORS } from "@repo/api/client";

import { trpcServerClient } from "@/lib/trpc/client-server";
import { AuthCookieBuilder } from "@/lib/auth-cookie-builder";

export async function POST(request: Request) {
  const body = await request.json();

  try {
    const { email, password } = body;
    const data = await trpcServerClient.auth.login.mutate({ email, password });

    const response = NextResponse.json({ success: true });

    const { name, value, cookieSettings } = AuthCookieBuilder.getAuthTokenCookieSettings(
      data.token,
    );
    response.cookies.set(name, value, cookieSettings);

    const {
      name: refreshTokenName,
      value: refreshTokenValue,
      cookieSettings: refreshTokenCookieSettings,
    } = AuthCookieBuilder.getAuthRefreshTokenCookieSettings(data.refreshToken);
    response.cookies.set(refreshTokenName, refreshTokenValue, refreshTokenCookieSettings);

    return response;
  } catch (error) {
    if (error instanceof Error && error.message === API_PROCEDURE_ERRORS.INVALID_CREDENTIALS) {
      return NextResponse.json({ error: { message: error.message } }, { status: 401 });
    }
    if (error instanceof Error && error.message === API_PROCEDURE_ERRORS.TOO_MANY_REQUESTS) {
      return NextResponse.json({ error: { message: error.message } }, { status: 429 });
    }

    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

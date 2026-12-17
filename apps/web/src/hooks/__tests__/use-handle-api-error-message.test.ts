import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { API_PROCEDURE_ERRORS } from "@repo/api/client";

import { useHandleApiErrorMessage } from "@/hooks/use-handle-api-error-message";

vi.mock("@/lib/i18n/i18n", () => ({
  useT: () => ({ t: (key: string) => `t(${key})` }),
}));

const setup = () =>
  renderHook(() => useHandleApiErrorMessage()).result.current.handleApiErrorMessage;

describe("useHandleApiErrorMessage", () => {
  it("translates a known API error and calls its onMatch handler", () => {
    const onMatch = vi.fn();
    const fallback = vi.fn();

    const message = setup()(API_PROCEDURE_ERRORS.USER_ALREADY_EXISTS, {
      onMatch: { USER_ALREADY_EXISTS: onMatch },
      default: fallback,
    });

    expect(message).toBe("t(api-errors:USER_ALREADY_EXISTS)");
    expect(onMatch).toHaveBeenCalledWith("t(api-errors:USER_ALREADY_EXISTS)");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("falls back to the default handler for a known error without onMatch", () => {
    const fallback = vi.fn();

    setup()(API_PROCEDURE_ERRORS.INVALID_CREDENTIALS, { default: fallback });

    expect(fallback).toHaveBeenCalledWith("t(api-errors:INVALID_CREDENTIALS)");
  });

  it.each([["SOMETHING_UNEXPECTED"], [undefined]])("uses the generic message for %s", (error) => {
    const fallback = vi.fn();

    const message = setup()(error, { default: fallback });

    expect(message).toBe("t(errors.generic.description)");
    expect(fallback).toHaveBeenCalledWith("t(errors.generic.description)");
  });

  it("works without any handlers", () => {
    expect(setup()(API_PROCEDURE_ERRORS.INVALID_CREDENTIALS)).toBe(
      "t(api-errors:INVALID_CREDENTIALS)",
    );
  });
});

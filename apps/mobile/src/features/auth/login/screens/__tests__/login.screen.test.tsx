import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Controller } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LoginScreen } from "@/features/auth/login/screens/login.screen";

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  loginStatus: "idle" as "idle" | "pending" | "success" | "error",
  push: vi.fn(),
}));

const { passthrough, empty, pressable } = vi.hoisted(() => ({
  passthrough:
    (tag: "div" | "span") =>
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(tag, null, children),
  empty: () => null,
  pressable: ({
    children,
    onPress,
    testID,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => React.createElement("button", { onClick: onPress, "data-testid": testID }, children),
}));

vi.mock("react-native", () => ({
  KeyboardAvoidingView: passthrough("div"),
  ScrollView: passthrough("div"),
  Platform: { OS: "android" },
}));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("lucide-react-native", () => ({ LogIn: empty }));
vi.mock("@/lib/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("@/providers/auth/auth-context", () => ({
  useAuthContext: () => ({ login: mocks.login, loginStatus: mocks.loginStatus }),
}));
vi.mock("@/components/layout/screen-wrapper", () => ({ ScreenWrapper: passthrough("div") }));
vi.mock("@/components/ui/vstack", () => ({ VStack: passthrough("div") }));
vi.mock("@/components/ui/hstack", () => ({ HStack: passthrough("div") }));
vi.mock("@/components/ui/section", () => ({ Section: passthrough("div") }));
vi.mock("@/components/ui/button", () => ({ Button: pressable, ButtonText: passthrough("span") }));
vi.mock("@/components/ui/link", () => ({ Link: pressable, LinkText: passthrough("span") }));
/** Gluestack inputs need a native renderer; a plain input bound to the same form field. */
vi.mock("@/components/form/form-input", () => {
  const formInput = ({ name, testID }: { name: string; testID?: string }) => (
    <Controller
      name={name}
      render={({ field, fieldState }) => (
        <>
          <input
            data-testid={testID}
            value={field.value ?? ""}
            disabled={field.disabled}
            onChange={(event) => field.onChange(event.target.value)}
          />
          {fieldState.error && <span role="alert">{fieldState.error.message}</span>}
        </>
      )}
    />
  );

  return { FormInput: formInput };
});

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
const submit = () => fireEvent.click(screen.getByTestId("login-form-submit-button"));

describe("LoginScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loginStatus = "idle";
  });

  it("does not log in with an invalid email or a missing password", async () => {
    render(<LoginScreen />);

    type("login-form-email-input", "not-an-email");
    submit();

    expect((await screen.findAllByRole("alert")).length).toBeGreaterThanOrEqual(1);
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it("logs in with the entered credentials", async () => {
    render(<LoginScreen />);

    type("login-form-email-input", "customer@test.dev");
    type("login-form-password-input", "Password123!");
    submit();

    await waitFor(() => expect(mocks.login).toHaveBeenCalled());
    expect(mocks.login.mock.calls[0]![0]).toEqual({
      email: "customer@test.dev",
      password: "Password123!",
    });
  });

  it("locks the inputs while the login is pending", () => {
    mocks.loginStatus = "pending";
    render(<LoginScreen />);

    expect(screen.getByTestId<HTMLInputElement>("login-form-email-input").disabled).toBe(true);
    expect(screen.getByTestId<HTMLInputElement>("login-form-password-input").disabled).toBe(true);
  });

  it("links to registration and password recovery", () => {
    render(<LoginScreen />);

    fireEvent.click(screen.getByTestId("login-form-register-link"));
    fireEvent.click(screen.getByTestId("login-form-forgot-password-link"));

    expect(mocks.push.mock.calls).toEqual([["/auth/register"], ["/auth/forgot-password"]]);
  });
});

import React, { type AnchorHTMLAttributes } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_PROCEDURE_ERRORS } from "@repo/api/client";

import LoginPage from "@/app/[locale]/auth/login/page";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) =>
    React.createElement("a", { href, ...props }, children),
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/lib/i18n/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/layout/page-wrapper", () => {
  const pageWrapper = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;

  return { PageWrapper: pageWrapper };
});

const fetchMock = vi.mocked(global.fetch);

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <LoginPage />
    </QueryClientProvider>,
  );
  const field = (id: string) => view.container.querySelector<HTMLInputElement>(`#${id}`)!;

  return {
    field,
    fill: (email: string, password: string) => {
      fireEvent.change(field("email"), { target: { value: email } });
      fireEvent.change(field("password"), { target: { value: password } });
    },
    submit: () => fireEvent.submit(view.container.querySelector("form")!),
    submitButton: () => view.container.querySelector<HTMLButtonElement>("button[type=submit]")!,
  };
};

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
  });

  it("does not call the API with an invalid email", async () => {
    const page = renderPage();

    page.fill("not-an-email", "Password123!");
    page.submit();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the credentials and goes to the dashboard on success", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true }));
    const page = renderPage();

    page.fill("trainer@test.dev", "Password123!");
    page.submit();

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/dashboard"));
    expect(mocks.refresh).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "trainer@test.dev", password: "Password123!" }),
      }),
    );
    // Stays disabled after success so the form cannot be sent twice while navigating.
    expect(page.submitButton()).toBeDisabled();
  });

  it("marks the email field and shows a toast for invalid credentials", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { error: { message: API_PROCEDURE_ERRORS.INVALID_CREDENTIALS } }),
    );
    const page = renderPage();

    page.fill("trainer@test.dev", "WrongPassword1!");
    page.submit();

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining("INVALID_CREDENTIALS")),
    );
    expect(await screen.findByText(/INVALID_CREDENTIALS/)).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(page.submitButton()).toBeEnabled();
  });

  it("shows a generic error when the server fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { error: "Internal server error" }));
    const page = renderPage();

    page.fill("trainer@test.dev", "Password123!");
    page.submit();

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("errors.generic.description"),
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

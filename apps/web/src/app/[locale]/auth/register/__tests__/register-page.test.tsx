import React, { type AnchorHTMLAttributes } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_PROCEDURE_ERRORS } from "@repo/api/client";

import RegisterPage from "@/app/[locale]/auth/register/page";

const mocks = vi.hoisted(() => ({
  createUser: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) =>
    React.createElement("a", { href, ...props }, children),
}));
vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));
vi.mock("@/lib/i18n/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/layout/page-wrapper", () => {
  const pageWrapper = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;

  return { PageWrapper: pageWrapper };
});
vi.mock("@/lib/trpc/client", () => ({
  useTRPC: () => ({
    user: {
      create: {
        mutationOptions: (options: object) => ({ ...options, mutationFn: mocks.createUser }),
      },
    },
  }),
}));

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RegisterPage />
    </QueryClientProvider>,
  );
  const field = (id: string) => view.container.querySelector<HTMLInputElement>(`#${id}`)!;

  return {
    fill: (values: Record<string, string>) => {
      for (const [id, value] of Object.entries(values)) {
        fireEvent.change(field(id), { target: { value } });
      }
    },
    submit: () => fireEvent.submit(view.container.querySelector("form")!),
  };
};

const VALID = {
  email: "new@test.dev",
  password: "Password123!",
  passwordConfirmation: "Password123!",
};

describe("RegisterPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows a validation error and does not call the API when passwords differ", async () => {
    const page = renderPage();

    page.fill({ ...VALID, passwordConfirmation: "Different123!" });
    page.submit();

    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it("registers a customer and redirects to login", async () => {
    mocks.createUser.mockResolvedValue({ id: "1" });
    const page = renderPage();

    page.fill(VALID);
    page.submit();

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/auth/login"));
    const payload = mocks.createUser.mock.calls[0]![0];
    expect(payload).toMatchObject({ email: VALID.email, password: VALID.password });
    expect(payload).not.toHaveProperty("role");
    expect(mocks.toastSuccess).toHaveBeenCalled();
  });

  it("does not offer a role choice", () => {
    renderPage();

    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByText(/trainer/i)).not.toBeInTheDocument();
  });

  it("marks the email field when the user already exists", async () => {
    mocks.createUser.mockRejectedValue(new Error(API_PROCEDURE_ERRORS.USER_ALREADY_EXISTS));
    const page = renderPage();

    page.fill(VALID);
    page.submit();

    expect(await screen.findByText("api-errors:USER_ALREADY_EXISTS")).toBeInTheDocument();
    expect(mocks.toastError).toHaveBeenCalledWith("api-errors:USER_ALREADY_EXISTS");
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

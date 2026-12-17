import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useFormContext } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OnboardingScreen } from "@/features/profile/onboarding/screens/onboarding.screen";
import {
  stepOrder,
  useCreateProfileStore,
} from "@/features/profile/onboarding/store/create-profile.store";

/**
 * Real OnboardingScreen + StepStage + store + validation schema; only the React Native UI,
 * the mutation and the router are replaced.
 */

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  outcome: "success" as "success" | "error",
  replace: vi.fn(),
}));

const { passthrough, empty } = vi.hoisted(() => ({
  passthrough:
    (tag: "div" | "span") =>
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(tag, null, children),
  empty: () => null,
}));

vi.mock("i18next", () => ({ t: (key: string) => key }));
vi.mock("lucide-react-native", () => ({ UserRound: empty }));
vi.mock("react-native", () => ({ View: passthrough("div") }));
vi.mock("moti", () => ({ AnimatePresence: passthrough("div"), MotiView: passthrough("div") }));
vi.mock("expo-router", () => ({ router: { replace: mocks.replace } }));
vi.mock("@/utils/get-random-image-url", () => ({
  getRandomImageUrl: () => "https://img.test/a.png",
}));
vi.mock("@/components/ui/hstack", () => ({ HStack: passthrough("div") }));
vi.mock("@/components/progress-bar", () => ({ ProgressBar: empty }));
vi.mock("@/components/layout/screen-wrapper", () => ({ ScreenWrapper: passthrough("div") }));
vi.mock("@/features/profile/onboarding/components/steps/step-counter", () => {
  const stepCounter = ({ currentStep, maxSteps }: { currentStep: number; maxSteps: number }) => (
    <span data-testid="step-counter">{`${currentStep}/${maxSteps}`}</span>
  );

  return { StepCounter: stepCounter };
});
vi.mock("@/features/profile/onboarding/components/create-profile-renderer", () => {
  const renderer = function CreateProfileRenderer({ currentStep }: { currentStep: string }) {
    const { setValue, formState } = useFormContext();

    return (
      <div>
        <span data-testid="current-step">{currentStep}</span>
        {Object.keys(formState.errors).length > 0 && <span role="alert">invalid</span>}
        <button
          type="button"
          onClick={() => {
            setValue("nickname", "athlete");
            setValue("gender", "MALE");
          }}
        >
          fill introduction
        </button>
      </div>
    );
  };

  return { CreateProfileRenderer: renderer };
});
vi.mock("@/features/profile/onboarding/components/step-navigation", () => {
  const stepNavigation = ({
    next,
    previous,
    handleSubmit,
    isFirstStep,
    isLastStep,
  }: {
    next: () => void;
    previous: () => void;
    handleSubmit: () => void;
    isFirstStep: () => boolean;
    isLastStep: () => boolean;
  }) => (
    <div>
      {!isFirstStep() && <button onClick={previous}>Previous</button>}
      {isLastStep() ? (
        <button onClick={handleSubmit}>Submit</button>
      ) : (
        <button onClick={next}>Next</button>
      )}
    </div>
  );

  return { StepNavigation: stepNavigation };
});
vi.mock("@/features/profile/onboarding/components/submit-error-modal", () => {
  const modal = ({
    isOpen,
    onTryAgain,
    onRestartForm,
  }: {
    isOpen: boolean;
    onTryAgain: () => void;
    onRestartForm: () => void;
  }) =>
    isOpen ? (
      <div role="dialog">
        <button onClick={onTryAgain}>Try again</button>
        <button onClick={onRestartForm}>Restart</button>
      </div>
    ) : null;

  return { SubmitErrorModal: modal };
});
vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    profile: {
      createCustomerProfile: {
        useMutation: () => ({
          mutate: (vars: unknown, callbacks: { onSuccess?: () => void; onError?: () => void }) => {
            mocks.mutate(vars);
            if (mocks.outcome === "success") callbacks.onSuccess?.();
            else callbacks.onError?.();
          },
        }),
      },
    },
  },
}));

const currentStep = () => screen.getByTestId("current-step").textContent;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const goToStep = async (index: number) => {
  for (let i = 0; i < index; i++) {
    const expected = stepOrder[i + 1];
    click("Next");
    await waitFor(() => expect(currentStep()).toBe(expected));
  }
};

describe("OnboardingScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.outcome = "success";
    useCreateProfileStore.getState().reset();
  });

  it("starts at step 1 of 6 without a Previous button", () => {
    render(<OnboardingScreen />);

    expect(currentStep()).toBe(stepOrder[0]);
    expect(screen.getByTestId("step-counter").textContent).toBe(`1/${stepOrder.length}`);
    expect(screen.queryByRole("button", { name: "Previous" })).toBeNull();
  });

  it("does not leave the introduction until nickname and gender are valid", async () => {
    render(<OnboardingScreen />);

    click("Next");

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(currentStep()).toBe(stepOrder[0]);
  });

  it("moves forward and back once the step is valid", async () => {
    render(<OnboardingScreen />);
    click("fill introduction");

    await goToStep(1);
    expect(screen.getByTestId("step-counter").textContent).toBe(`2/${stepOrder.length}`);

    click("Previous");
    await waitFor(() => expect(currentStep()).toBe(stepOrder[0]));
  });

  it("submits the whole profile on the last step and opens the completed screen", async () => {
    render(<OnboardingScreen />);
    click("fill introduction");
    await goToStep(stepOrder.length - 1);

    click("Submit");

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/onboarding/completed"));
    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        nickname: "athlete",
        gender: "MALE",
        height: 180,
        weight: 70,
        imageUrl: "https://img.test/a.png",
      }),
    );
  });

  it("offers a retry and a restart when saving fails", async () => {
    mocks.outcome = "error";
    render(<OnboardingScreen />);
    click("fill introduction");
    await goToStep(stepOrder.length - 1);

    click("Submit");
    await screen.findByRole("dialog");
    click("Try again");
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(2));
    expect(mocks.replace).not.toHaveBeenCalled();

    await screen.findByRole("dialog");
    click("Restart");
    await waitFor(() => expect(currentStep()).toBe(stepOrder[0]));
    expect(screen.queryByRole("dialog")).toBeNull();

    // The form was reset too: the introduction is empty again.
    click("Next");
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  /**
   * KNOWN ISSUE: Next validates and then moves in requestAnimationFrame, with no guard
   * against a second tap. A double tap skips the following step without validating it
   * (and on the second-to-last step leaves the flow entirely, see the store test).
   * Remove `.fails` once navigation is locked while a step change is pending.
   */
  it.fails("a double tap on Next moves only one step", async () => {
    render(<OnboardingScreen />);
    click("fill introduction");

    const next = screen.getByRole("button", { name: "Next" });
    fireEvent.click(next);
    fireEvent.click(next);

    await waitFor(() => expect(currentStep()).not.toBe(stepOrder[0]));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(currentStep()).toBe(stepOrder[1]);
  });
});

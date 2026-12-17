import { beforeEach, describe, expect, it } from "vitest";

import {
  CUSTOMER_PROFILE_CREATE_STEPS as STEPS,
  stepFields,
} from "@/features/profile/onboarding/consts/steps";
import {
  stepOrder,
  useCreateProfileStore,
} from "@/features/profile/onboarding/store/create-profile.store";

const store = () => useCreateProfileStore.getState();

const goTo = (index: number) => {
  for (let i = 0; i < index; i++) store().nextStep();
};

describe("create profile store", () => {
  beforeEach(() => {
    store().reset();
  });

  it("starts at the introduction, which is the first step", () => {
    expect(store().currentStep).toBe(STEPS.INTRODUCTION);
    expect(store().isFirstStep()).toBe(true);
    expect(store().isLastStep()).toBe(false);
  });

  it("walks forward and back through the steps in order", () => {
    const visited = [store().currentStep];
    for (let i = 1; i < stepOrder.length; i++) {
      store().nextStep();
      visited.push(store().currentStep);
    }

    expect(visited).toEqual(stepOrder);
    expect(store().isLastStep()).toBe(true);

    store().previousStep();
    expect(store().currentStep).toBe(stepOrder.at(-2));
  });

  it("reports the index of every step", () => {
    stepOrder.forEach((step, index) => expect(store().getStepIndex(step)).toBe(index));
  });

  it("goes back to the first step on reset", () => {
    goTo(3);

    store().reset();

    expect(store().currentStep).toBe(STEPS.INTRODUCTION);
  });

  it("every step in the flow has a list of fields to validate", () => {
    for (const step of stepOrder) {
      expect(stepFields[step]).toBeDefined();
    }
    // Every step defined in the constants is part of the flow.
    expect([...stepOrder].sort()).toEqual(Object.values(STEPS).sort());
  });

  /**
   * KNOWN ISSUE: nextStep / previousStep have no bounds check and set `currentStep` to
   * undefined past either end, which renders an empty step. The UI currently hides the
   * buttons there, but a double tap during the step animation can still get through.
   * Remove `.fails` once the store clamps the step.
   */
  it.fails("stays within the flow at both ends", () => {
    store().previousStep();
    expect(store().currentStep).toBe(stepOrder[0]);

    goTo(stepOrder.length + 1);
    expect(store().currentStep).toBe(stepOrder.at(-1));
  });
});

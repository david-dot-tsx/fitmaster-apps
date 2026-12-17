import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { WorkoutType } from "@repo/validators";

import { DAY_CREATOR_STEPS } from "@/features/staff-training/training-day-creator/consts/steps";
import { useDayCreatorStore } from "@/features/staff-training/training-day-creator/store/day-creator.store";

const store = () => useDayCreatorStore.getState();

const exercise = () => ({
  exerciseId: randomUUID(),
  workoutType: WorkoutType.STRENGTH,
  reps: 10,
  duration: null,
  distance: null,
  weight: null,
});

describe("useDayCreatorStore", () => {
  beforeEach(() => {
    store().resetStore();
  });

  it("starts at the warm-up step with empty blocks", () => {
    expect(store().currentStep).toBe(DAY_CREATOR_STEPS.WARM_UP);
    expect(store().getCurrentStepData()).toEqual({ exercises: [] });
    expect(store().isLastStep()).toBe(false);
  });

  it("iterates WARM_UP → MAIN_WORKOUT → COOL_DOWN → SUMMARY and back", () => {
    expect(store().getStepIterator().previous).toBeUndefined();

    const visited = [store().currentStep];
    while (store().getStepIterator().next) {
      store().getStepIterator().next!();
      visited.push(store().currentStep);
    }

    expect(visited).toEqual([
      DAY_CREATOR_STEPS.WARM_UP,
      DAY_CREATOR_STEPS.MAIN_WORKOUT,
      DAY_CREATOR_STEPS.COOL_DOWN,
      DAY_CREATOR_STEPS.SUMMARY,
    ]);
    expect(store().isLastStep()).toBe(true);

    store().getStepIterator().previous!();
    expect(store().currentStep).toBe(DAY_CREATOR_STEPS.COOL_DOWN);
  });

  it("saves data per step without overwriting other steps", () => {
    const warmUp = { exercises: [exercise()] };
    store().saveCurrentStepData(warmUp);
    store().getStepIterator().next!();
    const main = { exercises: [exercise(), exercise()] };
    store().saveCurrentStepData(main);

    expect(store().getCurrentStepData()).toEqual(main);
    store().setCurrentStep(DAY_CREATOR_STEPS.WARM_UP);
    expect(store().getCurrentStepData()).toEqual(warmUp);
  });

  it("returns no step data on the summary step", () => {
    store().setCurrentStep(DAY_CREATOR_STEPS.SUMMARY);

    expect(store().getCurrentStepData()).toBeUndefined();
  });

  it("builds a valid API input from the collected blocks", () => {
    store().saveCurrentStepData({ exercises: [exercise()] });
    store().setCurrentStep(DAY_CREATOR_STEPS.MAIN_WORKOUT);
    store().saveCurrentStepData({ exercises: [exercise(), exercise()] });

    const input = store().getTrainingDayCreateInput();

    expect(input.workoutBlocks.WARM_UP.exercises).toHaveLength(1);
    expect(input.workoutBlocks.MAIN_WORKOUT.exercises).toHaveLength(2);
    expect(input.workoutBlocks.COOL_DOWN.exercises).toHaveLength(0);
  });

  it("throws when the collected blocks do not satisfy the minimums", () => {
    expect(() => store().getTrainingDayCreateInput()).toThrow();
  });

  it("resetStore restores the initial state", () => {
    store().saveCurrentStepData({ exercises: [exercise()] });
    store().setCurrentStep(DAY_CREATOR_STEPS.SUMMARY);

    store().resetStore();

    expect(store().currentStep).toBe(DAY_CREATOR_STEPS.WARM_UP);
    expect(store().workoutData.WARM_UP.exercises).toHaveLength(0);
  });
});

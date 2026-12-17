import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";
import { Role, TrainingStatus, WorkoutBlockType, WorkoutType } from "@repo/db/types";
import { type TrainingDayCreateInput } from "@repo/validators";

import { callerFor } from "../helpers/caller";
import { createCustomer, createExercise, createTraining, createUser } from "../helpers/factories";

const exerciseEntry = (exerciseId: string, reps: number) => ({
  exerciseId,
  workoutType: WorkoutType.STRENGTH,
  reps,
  duration: null,
  distance: null,
  weight: null,
});

const dayInput = async (trainingId: string): Promise<TrainingDayCreateInput> => {
  const [warmUp, squat, press, stretch] = await Promise.all([
    createExercise("Jumping jacks"),
    createExercise("Squat"),
    createExercise("Press"),
    createExercise("Stretch"),
  ]);

  return {
    trainingId,
    workoutBlocks: {
      [WorkoutBlockType.WARM_UP]: { exercises: [exerciseEntry(warmUp.id, 20)] },
      [WorkoutBlockType.MAIN_WORKOUT]: {
        exercises: [exerciseEntry(squat.id, 5), exerciseEntry(press.id, 8)],
      },
      [WorkoutBlockType.COOL_DOWN]: { exercises: [exerciseEntry(stretch.id, 1)] },
    },
  };
};

const setup = async () => {
  const caller = callerFor(await createUser({ role: Role.TRAINER }));
  const training = await createTraining({ status: TrainingStatus.DRAFT, days: [] });

  return { caller, training };
};

describe("trainingDay.create", () => {
  it("creates the day with exercises of every block, ordered within the block", async () => {
    const { caller, training } = await setup();
    const input = await dayInput(training.id);

    const { id } = await caller.trainingDay.create(input);

    const day = await prisma.trainingDay.findUniqueOrThrow({
      where: { id },
      include: { workoutExercises: { include: { exercise: true } } },
    });
    expect(day.order).toBe(1);

    const byBlock = (block: WorkoutBlockType) =>
      day.workoutExercises
        .filter((exercise) => exercise.workoutBlockType === block)
        .sort((a, b) => a.order - b.order)
        .map(({ exercise, order, reps }) => ({ name: exercise.name, order, reps }));

    expect(byBlock(WorkoutBlockType.WARM_UP)).toEqual([
      { name: "Jumping jacks", order: 1, reps: 20 },
    ]);
    expect(byBlock(WorkoutBlockType.MAIN_WORKOUT)).toEqual([
      { name: "Squat", order: 1, reps: 5 },
      { name: "Press", order: 2, reps: 8 },
    ]);
    expect(byBlock(WorkoutBlockType.COOL_DOWN)).toEqual([{ name: "Stretch", order: 1, reps: 1 }]);
  });

  it("appends days with increasing order", async () => {
    const { caller, training } = await setup();

    await caller.trainingDay.create(await dayInput(training.id));
    await caller.trainingDay.create(await dayInput(training.id));
    await caller.trainingDay.create(await dayInput(training.id));

    const days = await prisma.trainingDay.findMany({
      where: { trainingId: training.id },
      orderBy: { order: "asc" },
    });
    expect(days.map(({ order }) => order)).toEqual([1, 2, 3]);
  });

  it("requires the minimum number of exercises per block", async () => {
    const { caller, training } = await setup();
    const input = await dayInput(training.id);

    await expect(
      caller.trainingDay.create({
        ...input,
        workoutBlocks: {
          ...input.workoutBlocks,
          [WorkoutBlockType.MAIN_WORKOUT]: {
            exercises: input.workoutBlocks.MAIN_WORKOUT.exercises.slice(0, 1),
          },
        },
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(prisma.trainingDay.count()).resolves.toBe(0);
  });

  it("is forbidden for customers", async () => {
    const { training } = await setup();
    const { user } = await createCustomer();

    await expect(
      callerFor(user).trainingDay.create(await dayInput(training.id)),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("trainingDay.getTrainingsDays", () => {
  it("returns days in order with exercises grouped by block", async () => {
    const { caller, training } = await setup();
    await caller.trainingDay.create(await dayInput(training.id));
    await caller.trainingDay.create(await dayInput(training.id));

    const days = await caller.trainingDay.getTrainingsDays({ trainingId: training.id });

    expect(days.map(({ order }) => order)).toEqual([1, 2]);
    expect(days[0]!.workoutBlocks.WARM_UP).toHaveLength(1);
    expect(days[0]!.workoutBlocks.MAIN_WORKOUT).toHaveLength(2);
    expect(days[0]!.workoutBlocks.COOL_DOWN).toHaveLength(1);
    expect(days[0]!.workoutBlocks.MAIN_WORKOUT.every((e) => e.exercise.name)).toBe(true);
  });

  it("returns an empty list for a training without days", async () => {
    const { caller, training } = await setup();

    await expect(caller.trainingDay.getTrainingsDays({ trainingId: training.id })).resolves.toEqual(
      [],
    );
  });
});

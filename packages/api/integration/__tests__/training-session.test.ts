import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";
import {
  TrainingDaySessionStatus,
  TrainingSessionStatus,
  WorkoutBlockType,
  WorkoutExerciseSessionStatus,
  WorkoutType,
} from "@repo/db/types";

import { getBaseTrainingSessionStats } from "../../src/routers/training/session/training-session-base-stats";
import { callerFor } from "../helpers/caller";
import { createCustomer, createExercise, createTraining } from "../helpers/factories";

type Caller = ReturnType<typeof callerFor>;

/** Customer enrolled in a training and with the first day started. */
const setupStartedDay = async (days = [{ [WorkoutBlockType.MAIN_WORKOUT]: 2 }]) => {
  const customer = await createCustomer();
  const caller = callerFor(customer.user);
  const training = await createTraining({ days });
  const { id: trainingSessionId } = await caller.training.session.new({ trainingId: training.id });
  const day = await caller.training.session.startDay({ trainingSessionId });

  return { customer, caller, training, trainingSessionId, day };
};

const completeCurrentDay = async (caller: Caller, trainingSessionId: string) => {
  const day = await caller.training.session.startDay({ trainingSessionId });
  for (const exercise of day.workoutExerciseSessions) {
    await caller.training.session.startExercise({ workoutExerciseSessionId: exercise.id });
    await caller.training.session.completeExercise({
      workoutExerciseSessionId: exercise.id,
      timeSpentMiliseconds: 1000,
    });
  }

  return day;
};

describe("training.session.new", () => {
  it("enrols the customer in a training", async () => {
    const { user, customerProfile } = await createCustomer();
    const training = await createTraining();

    const { id } = await callerFor(user).training.session.new({ trainingId: training.id });

    const session = await prisma.trainingSession.findUniqueOrThrow({ where: { id } });
    expect(session).toMatchObject({
      customerProfileId: customerProfile.id,
      trainingId: training.id,
      status: TrainingSessionStatus.NOT_STARTED,
    });
  });

  it("requires a customer profile (onboarding finished)", async () => {
    const { user } = await createCustomer();
    await prisma.customerProfile.deleteMany();
    const training = await createTraining();

    await expect(
      callerFor(user).training.session.new({ trainingId: training.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("training.session.startDay", () => {
  it("snapshots the day template and moves the session to IN_PROGRESS", async () => {
    const { day, trainingSessionId } = await setupStartedDay();

    expect(day.status).toBe(TrainingDaySessionStatus.IN_PROGRESS);
    expect(day.workoutExerciseSessions).toHaveLength(2);
    expect(day.workoutExerciseSessions.every((e) => e.targetReps === 10)).toBe(true);
    expect(day.stats).toMatchObject({ currentDay: 1, totalDays: 1, todaysExercisesAmount: 2 });

    const session = await prisma.trainingSession.findUniqueOrThrow({
      where: { id: trainingSessionId },
    });
    expect(session.status).toBe(TrainingSessionStatus.IN_PROGRESS);
  });

  it("is idempotent: a second call returns the same day", async () => {
    const { caller, day, trainingSessionId } = await setupStartedDay();

    const again = await caller.training.session.startDay({ trainingSessionId });

    expect(again.id).toBe(day.id);
    expect(await prisma.trainingDaySession.count()).toBe(1);
  });

  it("returns a day already completed today instead of starting the next one", async () => {
    const { caller, trainingSessionId } = await setupStartedDay([
      { MAIN_WORKOUT: 1 },
      { MAIN_WORKOUT: 1 },
    ]);
    const completedDay = await completeCurrentDay(caller, trainingSessionId);

    const again = await caller.training.session.startDay({ trainingSessionId });

    expect(again.id).toBe(completedDay.id);
    expect(again.stats.hasUserCompletedThisDay).toBe(true);
  });

  it("does not let a customer start another customer's session", async () => {
    const { trainingSessionId } = await setupStartedDay();
    const intruder = await createCustomer();

    await expect(
      callerFor(intruder.user).training.session.startDay({ trainingSessionId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  /**
   * KNOWN ISSUE (AUDIT-TODO): the next day is picked with `trainingDay.findFirst` without
   * `orderBy`, so the database decides. Days stored out of order expose it.
   * Remove `.fails` once startDay orders by `trainingDay.order`.
   */
  it.fails("starts the day with the lowest order first", async () => {
    const customer = await createCustomer();
    const caller = callerFor(customer.user);
    const training = await createTraining({ days: [] });
    const exercise = await createExercise();
    // Insert day 2 before day 1 so physical order differs from `order`.
    const dayIds: Record<number, string> = {};
    for (const order of [2, 1]) {
      const { id } = await prisma.trainingDay.create({
        data: {
          trainingId: training.id,
          order,
          workoutExercises: {
            create: {
              exerciseId: exercise.id,
              workoutBlockType: WorkoutBlockType.MAIN_WORKOUT,
              workoutType: WorkoutType.STRENGTH,
              order: 1,
              reps: 10,
            },
          },
        },
      });
      dayIds[order] = id;
    }
    const { id: trainingSessionId } = await caller.training.session.new({
      trainingId: training.id,
    });

    const day = await caller.training.session.startDay({ trainingSessionId });

    expect(day.trainingDayId).toBe(dayIds[1]);
  });
});

describe("exercise flow", () => {
  it("walks the current exercise pointer through the day", async () => {
    const { caller, trainingSessionId } = await setupStartedDay();

    const before = await caller.training.session.getCurrentExercise({ trainingSessionId });
    expect(before).toMatchObject({ exercisesLeftAmount: 2, totalExercisesAmount: 2 });
    const firstId = before.currentExercise!.id;

    const started = await caller.training.session.startExercise({
      workoutExerciseSessionId: firstId,
    });
    expect(started.status).toBe(WorkoutExerciseSessionStatus.IN_PROGRESS);
    expect(started.startedAt).toBeInstanceOf(Date);

    const completed = await caller.training.session.completeExercise({
      workoutExerciseSessionId: firstId,
      timeSpentMiliseconds: 4200,
    });
    expect(completed).toMatchObject({
      status: WorkoutExerciseSessionStatus.COMPLETED,
      timeSpent: 4200,
    });

    const after = await caller.training.session.getCurrentExercise({ trainingSessionId });
    expect(after.exercisesLeftAmount).toBe(1);
    expect(after.currentExercise!.id).not.toBe(firstId);
  });

  it("refuses to complete an already completed exercise", async () => {
    const { caller, day } = await setupStartedDay();
    const exerciseId = day.workoutExerciseSessions[0]!.id;
    const input = { workoutExerciseSessionId: exerciseId, timeSpentMiliseconds: 1 };
    await caller.training.session.completeExercise(input);

    await expect(caller.training.session.completeExercise(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("completes the day and the whole training after the last exercise", async () => {
    const { caller, trainingSessionId, day } = await setupStartedDay();

    await completeCurrentDay(caller, trainingSessionId);

    const daySession = await prisma.trainingDaySession.findUniqueOrThrow({ where: { id: day.id } });
    expect(daySession.status).toBe(TrainingDaySessionStatus.COMPLETED);
    expect(daySession.finishedAt).toBeInstanceOf(Date);

    const session = await prisma.trainingSession.findUniqueOrThrow({
      where: { id: trainingSessionId },
    });
    expect(session.status).toBe(TrainingSessionStatus.COMPLETED);
  });

  /**
   * KNOWN BUG (found by this test): completeExercise counts only day sessions that already exist,
   * so finishing day 1 of 2 marks the whole training COMPLETED. Remove `.fails` once fixed.
   */
  it.fails("keeps the training IN_PROGRESS while other days remain", async () => {
    const { caller, trainingSessionId } = await setupStartedDay([
      { MAIN_WORKOUT: 1 },
      { MAIN_WORKOUT: 1 },
    ]);

    await completeCurrentDay(caller, trainingSessionId);

    const session = await prisma.trainingSession.findUniqueOrThrow({
      where: { id: trainingSessionId },
    });
    expect(session.status).toBe(TrainingSessionStatus.IN_PROGRESS);
  });
});

describe("myTrainings and stats", () => {
  it("lists the customer's sessions with stats", async () => {
    const { caller, trainingSessionId } = await setupStartedDay([
      { MAIN_WORKOUT: 1 },
      { MAIN_WORKOUT: 1 },
    ]);
    // A session of someone else must not leak into the list.
    await setupStartedDay();

    const mine = await caller.training.session.myTrainings();

    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      id: trainingSessionId,
      stats: { currentDay: 1, totalDays: 2, hasUserCompletedThisDay: false },
    });
  });

  it("getBaseTrainingSessionStats reports a day completed today", async () => {
    const { caller, trainingSessionId } = await setupStartedDay();
    await completeCurrentDay(caller, trainingSessionId);

    const stats = await getBaseTrainingSessionStats(prisma, { trainingSessionId, totalDays: 1 });

    expect(stats).toEqual({ currentDay: 1, totalDays: 1, hasUserCompletedThisDay: true });
  });

  it("getBaseTrainingSessionStats defaults to day 1 for a fresh session", async () => {
    const customer = await createCustomer();
    const training = await createTraining();
    const { id } = await callerFor(customer.user).training.session.new({ trainingId: training.id });

    const stats = await getBaseTrainingSessionStats(prisma, {
      trainingSessionId: id,
      totalDays: 3,
    });

    expect(stats).toEqual({ currentDay: 1, totalDays: 3, hasUserCompletedThisDay: false });
  });
});

/**
 * KNOWN SECURITY ISSUE (AUDIT-TODO, IDOR): these procedures do not check that the exercise /
 * session belongs to the caller. Each test documents the expected behaviour and is marked
 * `.fails` until the ownership check is added — then remove `.fails`.
 */
describe("ownership (IDOR)", () => {
  it.fails("startExercise rejects another customer's exercise", async () => {
    const { day } = await setupStartedDay();
    const intruder = await createCustomer();

    await expect(
      callerFor(intruder.user).training.session.startExercise({
        workoutExerciseSessionId: day.workoutExerciseSessions[0]!.id,
      }),
    ).rejects.toBeDefined();
  });

  it.fails("completeExercise rejects another customer's exercise", async () => {
    const { day } = await setupStartedDay();
    const intruder = await createCustomer();

    await expect(
      callerFor(intruder.user).training.session.completeExercise({
        workoutExerciseSessionId: day.workoutExerciseSessions[0]!.id,
        timeSpentMiliseconds: 1,
      }),
    ).rejects.toBeDefined();
  });

  it.fails("getCurrentExercise does not reveal another customer's progress", async () => {
    const { trainingSessionId } = await setupStartedDay();
    const intruder = await createCustomer();

    await expect(
      callerFor(intruder.user).training.session.getCurrentExercise({ trainingSessionId }),
    ).rejects.toBeDefined();
  });
});

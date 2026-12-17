import { randomUUID } from "node:crypto";

import * as argon2 from "argon2";

import { prisma } from "@repo/db/prisma";
import {
  BodyPart,
  Difficulty,
  Gender,
  Role,
  TrainingStatus,
  WorkoutBlockType,
  WorkoutType,
} from "@repo/db/types";

export const DEFAULT_PASSWORD = "Password123!";

const uniqueEmail = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}@test.dev`;

export const createUser = async ({
  role = Role.CUSTOMER,
  email = uniqueEmail(role.toLowerCase()),
  password = DEFAULT_PASSWORD,
}: { role?: Role; email?: string; password?: string } = {}) => {
  return prisma.user.create({
    data: { email, role, passwordHash: await argon2.hash(password) },
  });
};

/** User + Profile + CustomerProfile, i.e. a customer after onboarding. */
export const createCustomer = async ({
  nickname = `athlete-${randomUUID().slice(0, 6)}`,
  totalPoints = 0,
}: { nickname?: string; totalPoints?: number } = {}) => {
  const user = await createUser({ role: Role.CUSTOMER });
  const profile = await prisma.profile.create({
    data: {
      userId: user.id,
      nickname,
      birthDate: new Date("1995-05-05"),
      gender: Gender.OTHER,
      customerProfile: { create: { height: 180, weight: 80, totalPoints } },
    },
    include: { customerProfile: true },
  });

  return { user, profile, customerProfile: profile.customerProfile! };
};

export const createExercise = (name = `Exercise ${randomUUID().slice(0, 6)}`) =>
  prisma.exercise.create({
    data: {
      name,
      difficulty: Difficulty.EASY,
      bodyPart: BodyPart.LEGS,
      imageUrl: "https://example.com/exercise.png",
    },
  });

type DayBlueprint = Partial<Record<WorkoutBlockType, number>>;

const DEFAULT_DAY: DayBlueprint = {
  [WorkoutBlockType.WARM_UP]: 1,
  [WorkoutBlockType.MAIN_WORKOUT]: 2,
};

/**
 * Creates a training with days; each day blueprint says how many exercises per block.
 * `days: []` creates a training without days.
 */
export const createTraining = async ({
  status = TrainingStatus.PUBLISHED,
  name = `Training ${randomUUID().slice(0, 6)}`,
  days = [DEFAULT_DAY],
}: { status?: TrainingStatus; name?: string; days?: DayBlueprint[] } = {}) => {
  const exercise = await createExercise();

  return prisma.training.create({
    data: {
      name,
      status,
      trainingDays: {
        create: days.map((blueprint, dayIndex) => ({
          order: dayIndex + 1,
          workoutExercises: {
            create: Object.entries(blueprint).flatMap(([blockType, count]) =>
              Array.from({ length: count ?? 0 }, (_, order) => ({
                exerciseId: exercise.id,
                workoutBlockType: blockType as WorkoutBlockType,
                workoutType: WorkoutType.STRENGTH,
                order,
                reps: 10,
              })),
            ),
          },
        })),
      },
    },
    include: { trainingDays: { orderBy: { order: "asc" } } },
  });
};

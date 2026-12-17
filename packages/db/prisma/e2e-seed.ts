/**
 * Deterministic fixtures for end-to-end tests (Playwright / Maestro).
 * Run against an empty test database only:
 *   DATABASE_URL=... pnpm --filter @repo/db db:seed:e2e
 */
import {
  BodyPart,
  Difficulty,
  Gender,
  Role,
  TrainingStatus,
  WorkoutBlockType,
  WorkoutType,
} from "@prisma/client";

import { prisma } from "../src/client";

/** argon2id hash of "Password123!" (precomputed so this package needs no argon2 dependency). */
const PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$MKDhL+YDLml2evb/jt6Faw$U/ROcig9TtLR28W+XP8AqsQbgowSL7B5h6KUphrj/Y4";

export const E2E_FIXTURES = {
  password: "Password123!",
  trainer: { email: "trainer@e2e.dev" },
  customer: { email: "customer@e2e.dev", nickname: "e2e-athlete" },
  publishedTraining: { name: "E2E Published Training" },
  exercises: ["E2E Squat", "E2E Push-up", "E2E Plank"],
} as const;

async function main() {
  await prisma.user.create({
    data: { email: E2E_FIXTURES.trainer.email, role: Role.TRAINER, passwordHash: PASSWORD_HASH },
  });

  await prisma.user.create({
    data: {
      email: E2E_FIXTURES.customer.email,
      role: Role.CUSTOMER,
      passwordHash: PASSWORD_HASH,
      profile: {
        create: {
          nickname: E2E_FIXTURES.customer.nickname,
          birthDate: new Date("1995-05-05"),
          gender: Gender.OTHER,
          customerProfile: { create: { height: 180, weight: 80 } },
        },
      },
    },
  });

  const exercises = await Promise.all(
    E2E_FIXTURES.exercises.map((name) =>
      prisma.exercise.create({
        data: {
          name,
          difficulty: Difficulty.EASY,
          bodyPart: BodyPart.LEGS,
          imageUrl: "https://picsum.photos/id/1/512/512",
        },
      }),
    ),
  );

  await prisma.training.create({
    data: {
      name: E2E_FIXTURES.publishedTraining.name,
      status: TrainingStatus.PUBLISHED,
      trainingDays: {
        create: {
          order: 1,
          workoutExercises: {
            create: [
              { block: WorkoutBlockType.WARM_UP, exercise: exercises[2]! },
              { block: WorkoutBlockType.MAIN_WORKOUT, exercise: exercises[0]! },
              { block: WorkoutBlockType.MAIN_WORKOUT, exercise: exercises[1]! },
            ].map(({ block, exercise }, order) => ({
              exerciseId: exercise.id,
              workoutBlockType: block,
              workoutType: WorkoutType.STRENGTH,
              reps: 10,
              order,
            })),
          },
        },
      },
    },
  });
}

main()
  .catch((error) => {
    console.error("E2E seed failed", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

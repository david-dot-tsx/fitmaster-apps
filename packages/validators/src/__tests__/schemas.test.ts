import { describe, expect, it } from "vitest";

import { Gender, Role, WorkoutType } from "@repo/db/types";

import {
  authLoginInputSchema,
  customerProfileCreateFormSchema,
  leaderboardListInputSchema,
  trainingDayCreateInputSchema,
  userCreateInputFormSchema,
  userCreateInputSchema,
  workoutBlockMainWorkoutSchema,
} from "../index";

const PASSWORD = "Password123!";

let uuidCounter = 0;
/** Deterministic RFC 4122 v4 UUIDs (the package has no Node typings). */
const randomUUID = () => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, "0")}`;

describe("credentials / registration", () => {
  it("accepts valid credentials", () => {
    expect(authLoginInputSchema.safeParse({ email: "a@b.dev", password: PASSWORD }).success).toBe(
      true,
    );
  });

  it.each([
    ["invalid email", { email: "nope", password: PASSWORD }],
    ["too short password", { email: "a@b.dev", password: "short" }],
    ["too long password", { email: "a@b.dev", password: "x".repeat(65) }],
  ])("rejects %s", (_, input) => {
    expect(authLoginInputSchema.safeParse(input).success).toBe(false);
  });

  it("registration form requires matching passwords and reports it on the confirmation field", () => {
    const result = userCreateInputFormSchema.safeParse({
      email: "a@b.dev",
      password: PASSWORD,
      passwordConfirmation: "Different123!",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["passwordConfirmation"]);
  });

  it.each([Role.ADMIN, Role.TRAINER, Role.CUSTOMER])(
    "registration input strips a requested %s role",
    (role) => {
      const result = userCreateInputSchema.safeParse({
        email: "a@b.dev",
        password: PASSWORD,
        role,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ email: "a@b.dev", password: PASSWORD });
    },
  );

  it("registration form has no role field", () => {
    const result = userCreateInputFormSchema.safeParse({
      email: "a@b.dev",
      password: PASSWORD,
      passwordConfirmation: PASSWORD,
      role: Role.TRAINER,
    });

    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("role");
  });
});

describe("trainingDayCreateInputSchema", () => {
  const exercise = () => ({
    exerciseId: randomUUID(),
    workoutType: WorkoutType.STRENGTH,
    reps: 10,
    duration: null,
    distance: null,
    weight: null,
  });

  const day = (warmUp: number, main: number, coolDown: number) => ({
    trainingId: randomUUID(),
    workoutBlocks: {
      WARM_UP: { exercises: Array.from({ length: warmUp }, exercise) },
      MAIN_WORKOUT: { exercises: Array.from({ length: main }, exercise) },
      COOL_DOWN: { exercises: Array.from({ length: coolDown }, exercise) },
    },
  });

  it("accepts the minimal valid day (1 warm-up, 2 main, 0 cool-down)", () => {
    expect(trainingDayCreateInputSchema.safeParse(day(1, 2, 0)).success).toBe(true);
  });

  it.each([
    ["no warm-up", day(0, 2, 0), "WARM_UP"],
    ["only one main exercise", day(1, 1, 0), "MAIN_WORKOUT"],
  ])("rejects a day with %s", (_, input, block) => {
    const result = trainingDayCreateInputSchema.safeParse(input);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toContain(block);
  });

  it("form block schema rejects a missing workout type", () => {
    const result = workoutBlockMainWorkoutSchema.safeParse({
      exercises: [exercise(), { ...exercise(), workoutType: null }],
    });

    expect(result.success).toBe(false);
  });
});

describe("customerProfileCreateFormSchema (onboarding)", () => {
  const valid = {
    bio: null,
    nickname: "athlete",
    firstName: null,
    lastName: null,
    birthDate: new Date("1995-01-01"),
    gender: Gender.FEMALE,
    imageUrl: null,
    height: 170,
    weight: 60,
    goal: null,
  };

  it("accepts a complete profile", () => {
    expect(customerProfileCreateFormSchema.safeParse(valid).success).toBe(true);
  });

  it("requires a gender to be chosen", () => {
    const result = customerProfileCreateFormSchema.safeParse({ ...valid, gender: null });

    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("gender"))).toBe(true);
  });

  it.each([
    ["nickname too short", { nickname: "ab" }],
    ["nickname too long", { nickname: "x".repeat(21) }],
    ["fractional height", { height: 170.5 }],
  ])("rejects %s", (_, override) => {
    expect(customerProfileCreateFormSchema.safeParse({ ...valid, ...override }).success).toBe(
      false,
    );
  });
});

describe("pagination inputs", () => {
  it("defaults the leaderboard page size and caps it at 100", () => {
    expect(leaderboardListInputSchema.parse({}).limit).toBe(25);
    expect(leaderboardListInputSchema.safeParse({ limit: 101 }).success).toBe(false);
  });
});

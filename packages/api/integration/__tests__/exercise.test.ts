import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";
import { BodyPart, Difficulty, Role } from "@repo/db/types";

import { callerFor, createTestCaller } from "../helpers/caller";
import { createCustomer, createExercise, createTraining, createUser } from "../helpers/factories";

const exerciseInput = (overrides: Partial<{ name: string; description: string | null }> = {}) => ({
  name: "Back squat",
  difficulty: Difficulty.MEDIUM,
  bodyPart: BodyPart.LEGS,
  description: "Bar on the upper back, hips below knees.",
  imageUrl: "https://example.com/squat.png",
  ...overrides,
});

const trainer = () => createUser({ role: Role.TRAINER });

describe("exercise CRUD (staff)", () => {
  it("creates an exercise", async () => {
    const caller = callerFor(await trainer());

    const created = await caller.exercise.create(exerciseInput());

    expect(created).toMatchObject({ id: expect.any(String), ...exerciseInput() });
    await expect(prisma.exercise.count()).resolves.toBe(1);
  });

  it("updates an exercise", async () => {
    const caller = callerFor(await trainer());
    const { id } = await caller.exercise.create(exerciseInput());

    const updated = await caller.exercise.update({
      id,
      ...exerciseInput({ name: "Front squat", description: null }),
    });

    expect(updated).toMatchObject({ id, name: "Front squat", description: null });
  });

  it("deletes an unused exercise", async () => {
    const caller = callerFor(await trainer());
    const { id } = await caller.exercise.create(exerciseInput());

    await expect(caller.exercise.delete({ id })).resolves.toEqual({ id });
    await expect(prisma.exercise.findUnique({ where: { id } })).resolves.toBeNull();
  });

  it("keeps an exercise that is used in a training day", async () => {
    const caller = callerFor(await trainer());
    await createTraining();
    const used = await prisma.exercise.findFirstOrThrow();

    await expect(caller.exercise.delete({ id: used.id })).rejects.toBeDefined();
    await expect(prisma.exercise.findUnique({ where: { id: used.id } })).resolves.not.toBeNull();
  });

  /**
   * KNOWN ISSUE: the foreign key violation leaks as INTERNAL_SERVER_ERROR.
   * Remove `.fails` once deleting a used exercise answers CONFLICT.
   */
  it.fails("answers CONFLICT when deleting an exercise used in a training day", async () => {
    const caller = callerFor(await trainer());
    await createTraining();
    const used = await prisma.exercise.findFirstOrThrow();

    await expect(caller.exercise.delete({ id: used.id })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  /**
   * KNOWN ISSUE: Prisma's "record not found" leaks as INTERNAL_SERVER_ERROR.
   * Remove `.fails` once update/delete answer NOT_FOUND for an unknown id.
   */
  it.fails("answers NOT_FOUND when updating an unknown exercise", async () => {
    const caller = callerFor(await trainer());

    await expect(
      caller.exercise.update({ id: randomUUID(), ...exerciseInput() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects invalid input with BAD_REQUEST", async () => {
    const caller = callerFor(await trainer());

    await expect(
      caller.exercise.create({ ...exerciseInput(), name: "", imageUrl: "not-a-url" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("exercise access control", () => {
  it("forbids a customer to create, update or delete exercises", async () => {
    const { user } = await createCustomer();
    const caller = callerFor(user);
    const existing = await createExercise();

    await expect(caller.exercise.create(exerciseInput())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      caller.exercise.update({ id: existing.id, ...exerciseInput() }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.exercise.delete({ id: existing.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("rejects anonymous reads with UNAUTHORIZED", async () => {
    await expect(createTestCaller().caller.exercise.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

describe("exercise queries (any signed-in user)", () => {
  it("lets a customer read a single exercise", async () => {
    const { user } = await createCustomer();
    const exercise = await createExercise("Plank");

    await expect(callerFor(user).exercise.getById({ id: exercise.id })).resolves.toMatchObject({
      id: exercise.id,
      name: "Plank",
    });
  });

  it("answers NOT_FOUND for an unknown exercise", async () => {
    const { user } = await createCustomer();

    await expect(callerFor(user).exercise.getById({ id: randomUUID() })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("lists exercises newest first", async () => {
    const { user } = await createCustomer();
    const older = await createExercise("Older");
    await prisma.exercise.update({
      where: { id: older.id },
      data: { createdAt: new Date("2020-01-01") },
    });
    const newer = await createExercise("Newer");

    const list = await callerFor(user).exercise.list();

    expect(list.map(({ id }) => id)).toEqual([newer.id, older.id]);
  });
});

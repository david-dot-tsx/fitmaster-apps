import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { prisma } from "@repo/db/prisma";
import { Role, TrainingStatus } from "@repo/db/types";

import { API_PROCEDURE_ERRORS } from "../../src/consts/api-procedure-errors";
import { callerFor } from "../helpers/caller";
import { createCustomer, createTraining, createUser } from "../helpers/factories";

const trainerCaller = async () => callerFor(await createUser({ role: Role.TRAINER }));
const adminCaller = async () => callerFor(await createUser({ role: Role.ADMIN }));

describe("training CRUD (staff)", () => {
  it("creates a training as DRAFT", async () => {
    const caller = await trainerCaller();

    const training = await caller.training.create({
      name: "Push day",
      description: null,
      imageUrl: null,
    });

    expect(training.status).toBe(TrainingStatus.DRAFT);
    expect(await prisma.training.count()).toBe(1);
  });

  it("updates and deletes a training", async () => {
    const caller = await trainerCaller();
    const training = await createTraining({ status: TrainingStatus.DRAFT, days: [] });

    const updated = await caller.training.update({
      id: training.id,
      data: { name: "Renamed", description: "desc", imageUrl: null },
    });
    expect(updated.name).toBe("Renamed");

    await expect(caller.training.delete({ id: training.id })).resolves.toEqual({
      id: training.id,
    });
    expect(await prisma.training.count()).toBe(0);
  });

  it("returns NOT_FOUND for an unknown training", async () => {
    const caller = await trainerCaller();

    await expect(caller.training.getById({ id: randomUUID() })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("filters the staff list by status", async () => {
    const caller = await trainerCaller();
    await createTraining({ status: TrainingStatus.DRAFT });
    await createTraining({ status: TrainingStatus.PUBLISHED });

    const drafts = await caller.training.listStaff({ status: [TrainingStatus.DRAFT] });

    expect(drafts.map((t) => t.status)).toEqual([TrainingStatus.DRAFT]);
  });
});

describe("training.updateStatus", () => {
  it("refuses to publish a training without days", async () => {
    const caller = await adminCaller();
    const training = await createTraining({ status: TrainingStatus.READY_TO_PUBLISH, days: [] });

    await expect(
      caller.training.updateStatus({ trainingId: training.id, status: TrainingStatus.PUBLISHED }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: API_PROCEDURE_ERRORS.PUBLISHED_TRAINING_WITHOUT_DAYS,
    });
  });

  it("lets a trainer follow the allowed flow DRAFT → READY_TO_PUBLISH → PUBLISHED", async () => {
    const caller = await trainerCaller();
    const training = await createTraining({ status: TrainingStatus.DRAFT });

    await caller.training.updateStatus({
      trainingId: training.id,
      status: TrainingStatus.READY_TO_PUBLISH,
    });
    const published = await caller.training.updateStatus({
      trainingId: training.id,
      status: TrainingStatus.PUBLISHED,
    });

    expect(published.status).toBe(TrainingStatus.PUBLISHED);
  });

  it("forbids a trainer to skip steps (DRAFT → PUBLISHED)", async () => {
    const caller = await trainerCaller();
    const training = await createTraining({ status: TrainingStatus.DRAFT });

    await expect(
      caller.training.updateStatus({ trainingId: training.id, status: TrainingStatus.PUBLISHED }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lets an admin make any transition", async () => {
    const caller = await adminCaller();
    const training = await createTraining({ status: TrainingStatus.HIDDEN });

    const result = await caller.training.updateStatus({
      trainingId: training.id,
      status: TrainingStatus.PUBLISHED,
    });

    expect(result.status).toBe(TrainingStatus.PUBLISHED);
  });
});

describe("customer-facing training queries", () => {
  it("listPublished returns only PUBLISHED trainings with day counts", async () => {
    const { user } = await createCustomer();
    const published = await createTraining({ status: TrainingStatus.PUBLISHED, days: [{}, {}] });
    await createTraining({ status: TrainingStatus.DRAFT });
    await createTraining({ status: TrainingStatus.HIDDEN });

    const list = await callerFor(user).training.listPublished({});

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: published.id, totalDays: 2, trainingSessions: [] });
  });

  it("listPublished paginates with a cursor", async () => {
    const { user } = await createCustomer();
    for (let i = 0; i < 3; i++) await createTraining();
    const caller = callerFor(user);

    const firstPage = await caller.training.listPublished({ limit: 2 });
    const secondPage = await caller.training.listPublished({
      limit: 2,
      cursor: firstPage.at(-1)!.id,
    });

    expect(firstPage).toHaveLength(2);
    expect(secondPage).toHaveLength(1);
    expect(firstPage.map((t) => t.id)).not.toContain(secondPage[0]!.id);
  });

  it("getByIdCustomer hides non-published trainings", async () => {
    const { user } = await createCustomer();
    const draft = await createTraining({ status: TrainingStatus.DRAFT });

    await expect(callerFor(user).training.getByIdCustomer({ id: draft.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("getByIdCustomer returns the days amount and unique exercises", async () => {
    const { user } = await createCustomer();
    const day = { MAIN_WORKOUT: 2 };
    const training = await createTraining({ days: [day, day, day] });

    const result = await callerFor(user).training.getByIdCustomer({ id: training.id });

    expect(result.daysAmount).toBe(3);
    // The factory reuses one exercise for every slot.
    expect(result.exercises).toHaveLength(1);
  });
});

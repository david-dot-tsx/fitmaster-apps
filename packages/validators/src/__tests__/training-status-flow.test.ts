import { describe, expect, it } from "vitest";

import { Role, TrainingStatus } from "@repo/db/types";

import {
  canChangeStatus,
  TRAINER_TRAINING_STATUS_FLOW,
} from "../schemas/training/update-status.schema";

const ALL_STATUSES = Object.values(TrainingStatus);
const ALL_PAIRS = ALL_STATUSES.flatMap((from) => ALL_STATUSES.map((to) => [from, to] as const));

describe("canChangeStatus", () => {
  it.each(ALL_PAIRS)("ADMIN can change %s → %s", (from, to) => {
    expect(canChangeStatus(from, to, Role.ADMIN)).toBe(true);
  });

  it.each(ALL_PAIRS)("CUSTOMER can never change %s → %s", (from, to) => {
    expect(canChangeStatus(from, to, Role.CUSTOMER)).toBe(false);
  });

  it.each(ALL_PAIRS)("TRAINER %s → %s follows the trainer flow", (from, to) => {
    expect(canChangeStatus(from, to, Role.TRAINER)).toBe(
      TRAINER_TRAINING_STATUS_FLOW[from].includes(to),
    );
  });

  it("documents the key trainer rules", () => {
    expect(canChangeStatus(TrainingStatus.DRAFT, TrainingStatus.PUBLISHED, Role.TRAINER)).toBe(
      false,
    );
    expect(
      canChangeStatus(TrainingStatus.READY_TO_PUBLISH, TrainingStatus.PUBLISHED, Role.TRAINER),
    ).toBe(true);
    // HIDDEN is a dead end for trainers — only an admin can bring a training back.
    expect(TRAINER_TRAINING_STATUS_FLOW[TrainingStatus.HIDDEN]).toEqual([]);
  });

  it("never allows a trainer to stay in place (no self transitions)", () => {
    for (const status of ALL_STATUSES) {
      expect(TRAINER_TRAINING_STATUS_FLOW[status]).not.toContain(status);
    }
  });
});

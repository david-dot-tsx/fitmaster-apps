import { afterAll, beforeEach } from "vitest";

import { prisma } from "@repo/db/prisma";

import { resetDatabase } from "./db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

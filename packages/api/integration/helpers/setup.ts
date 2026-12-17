import { afterAll, beforeEach } from "vitest";

import { prisma } from "@repo/db/prisma";

import { rateLimiter } from "../../src/server/rate-limit";
import { resetDatabase } from "./db";

beforeEach(async () => {
  rateLimiter.reset();
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

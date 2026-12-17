import { prisma } from "@repo/db/prisma";

let tableNames: string[] | undefined;

/** Empties every application table (keeps migration history). */
export const resetDatabase = async () => {
  if (!tableNames) {
    const rows = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    `;
    tableNames = rows.map(({ tablename }) => `"public"."${tablename}"`);
  }

  if (tableNames.length > 0) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tableNames.join(", ")} CASCADE`);
  }
};

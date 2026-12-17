import { execSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { TEST_DATABASE_URL } from "./test-database-url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const composeFile = resolve(repoRoot, "docker-compose.test.yml");
const COMPOSE = `docker compose -p fitmaster-test -f "${composeFile}"`;

const run = (cmd: string) =>
  execSync(cmd, {
    cwd: repoRoot,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });

/**
 * When TEST_DATABASE_URL is provided (CI service container), use it as is.
 * Otherwise start an ephemeral Postgres from docker-compose.test.yml.
 */
export default function globalSetup() {
  const useDocker = !process.env.TEST_DATABASE_URL;

  if (useDocker) {
    run(`${COMPOSE} up -d --wait`);
  }

  run("pnpm --filter @repo/db exec prisma migrate deploy");

  return () => {
    if (useDocker && !process.env.KEEP_TEST_DB) {
      run(`${COMPOSE} down`);
    }
  };
}

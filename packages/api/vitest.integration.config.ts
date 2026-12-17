import { defineConfig } from "vitest/config";

import { TEST_DATABASE_URL } from "./integration/helpers/test-database-url";

/**
 * Integration tests: tRPC routers called through `createCaller` against a real PostgreSQL.
 * Run with `pnpm test:integration` (needs Docker locally, or TEST_DATABASE_URL in CI).
 */
export default defineConfig({
  test: {
    name: "api-integration",
    environment: "node",
    include: ["integration/__tests__/**/*.{test,spec}.ts"],
    globalSetup: ["./integration/helpers/global-setup.ts"],
    setupFiles: ["./integration/helpers/setup.ts"],
    env: { DATABASE_URL: TEST_DATABASE_URL },
    // All test files share one database, so they must not run concurrently.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 60_000,
  },
});

import { defineProject } from "vitest/config";

/**
 * Unit tests: pure logic, no database.
 * Picked up by the root `pnpm test`.
 */
export default defineProject({
  test: {
    name: "api",
    environment: "node",
    include: ["src/**/__tests__/**/*.{test,spec}.ts"],
  },
});

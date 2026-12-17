import { describe, expect, it } from "vitest";

import { generateRefreshToken, hashRefreshToken } from "../server/utils/refresh-token";

describe("refresh token utils", () => {
  it("generates 64 random bytes as hex", () => {
    const token = generateRefreshToken();

    expect(token).toMatch(/^[0-9a-f]{128}$/);
    expect(generateRefreshToken()).not.toBe(token);
  });

  it("hashes deterministically with SHA-256 and never returns the raw token", () => {
    const token = generateRefreshToken();

    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
    expect(hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).not.toBe(token);
  });
});

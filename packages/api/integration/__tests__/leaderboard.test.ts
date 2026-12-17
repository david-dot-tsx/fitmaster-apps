import { describe, expect, it } from "vitest";

import { callerFor } from "../helpers/caller";
import { createCustomer } from "../helpers/factories";

const seedLeaderboard = async () => {
  const players = [
    { nickname: "gold", totalPoints: 300 },
    { nickname: "silver", totalPoints: 200 },
    { nickname: "bronze", totalPoints: 100 },
    { nickname: "rookie", totalPoints: 0 },
  ];
  const created = [];
  for (const player of players) created.push(await createCustomer(player));

  return { viewer: callerFor(created[0]!.user) };
};

describe("leaderboard.list", () => {
  it("orders players by points with positions starting at 1", async () => {
    const { viewer } = await seedLeaderboard();

    const list = await viewer.leaderboard.list({});

    expect(list.map(({ nickname, position }) => [nickname, position])).toEqual([
      ["gold", 1],
      ["silver", 2],
      ["bronze", 3],
      ["rookie", 4],
    ]);
  });

  it("paginates with a cursor without repeating entries", async () => {
    const { viewer } = await seedLeaderboard();

    const firstPage = await viewer.leaderboard.list({ limit: 2 });
    const secondPage = await viewer.leaderboard.list({
      limit: 2,
      cursor: firstPage.at(-1)!.customerProfileId,
    });

    expect(firstPage.map((e) => e.nickname)).toEqual(["gold", "silver"]);
    expect(secondPage.map((e) => e.nickname)).toEqual(["bronze", "rookie"]);
  });

  /**
   * KNOWN BUG (AUDIT-TODO): position is computed as `index + 1` per page,
   * so the second page starts again from 1. Remove `.fails` once fixed.
   */
  it.fails("keeps absolute positions on the second page", async () => {
    const { viewer } = await seedLeaderboard();
    const firstPage = await viewer.leaderboard.list({ limit: 2 });

    const secondPage = await viewer.leaderboard.list({
      limit: 2,
      cursor: firstPage.at(-1)!.customerProfileId,
    });

    expect(secondPage.map((e) => e.position)).toEqual([3, 4]);
  });
});

describe("leaderboard.getPosition", () => {
  it("returns the position computed from players with more points", async () => {
    const { viewer } = await seedLeaderboard();

    await expect(viewer.leaderboard.getPosition({ nickname: "bronze" })).resolves.toMatchObject({
      nickname: "bronze",
      points: 100,
      position: 3,
    });
  });

  it("returns NOT_FOUND for an unknown nickname", async () => {
    const { viewer } = await seedLeaderboard();

    await expect(viewer.leaderboard.getPosition({ nickname: "ghost" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LeaderboardScreen } from "@/features/leaderboard/screens/leaderboard.screen";

type Entry = { customerProfileId: string; nickname: string; points: number };
type InfiniteOptions = { getNextPageParam: (lastPage: Entry[]) => string | undefined };

const mocks = vi.hoisted(() => ({
  list: {} as Record<string, unknown>,
  listOptions: undefined as unknown,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  me: { id: "user-me" } as { id: string } | undefined,
  myProfile: { nickname: "me" } as { nickname: string } | undefined,
  myPosition: undefined as
    | { customerProfileId: string; nickname: string; points: number; position: number }
    | undefined,
  queryCalls: {} as Record<string, { input: unknown; options: unknown }>,
}));

const { passthrough, empty } = vi.hoisted(() => ({
  passthrough:
    (tag: "div" | "span") =>
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(tag, null, children),
  empty: () => null,
}));

vi.mock("react-native", () => {
  const flatList = ({
    data,
    renderItem,
    ListEmptyComponent,
    ListFooterComponent,
    onEndReached,
  }: {
    data: unknown[];
    renderItem: (info: { item: unknown }) => React.ReactNode;
    ListEmptyComponent: React.ReactNode;
    ListFooterComponent: unknown;
    onEndReached: () => void;
  }) => (
    <div>
      {data.length === 0
        ? ListEmptyComponent
        : data.map((item, index) => <div key={index}>{renderItem({ item })}</div>)}
      {(ListFooterComponent as () => React.ReactNode)()}
      <button onClick={onEndReached}>end reached</button>
    </div>
  );

  const spinner = () => <span data-testid="spinner" />;

  return { View: passthrough("div"), FlatList: flatList, ActivityIndicator: spinner };
});
vi.mock("lucide-react-native", () => ({ TrophyIcon: empty }));
vi.mock("@/lib/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/text", () => ({ Text: passthrough("span") }));
vi.mock("@/components/layout/screen-wrapper", () => ({ ScreenWrapper: passthrough("div") }));
vi.mock("@/components/modules/query-error-handler/query-error-handler", () => {
  const errorHandler = ({ refetch }: { refetch: () => void }) => (
    <button onClick={refetch}>retry</button>
  );

  return { QueryErrorHandler: errorHandler };
});
vi.mock("@/features/leaderboard/components/leaderboard-row", () => {
  const row = ({
    nickname,
    points,
    position,
    isCurrentUser,
  }: Entry & { position: number; isCurrentUser: boolean }) => (
    <span data-testid="row" data-current={String(isCurrentUser)}>
      {`${position}. ${nickname} ${points}`}
    </span>
  );

  return { LeaderboardRow: row };
});
vi.mock("@/features/leaderboard/components/my-position-card", () => {
  const card = ({ position, nickname }: { position: number; nickname: string }) => (
    <span data-testid="my-position">{`${position}. ${nickname}`}</span>
  );

  return { MyPositionCard: card };
});
vi.mock("@/lib/trpc/client", () => {
  const query =
    (name: string, data: () => unknown) => (input: unknown, options?: { enabled?: boolean }) => {
      mocks.queryCalls[name] = { input, options };

      return { data: options?.enabled === false ? undefined : data() };
    };

  return {
    trpc: {
      user: { me: { useQuery: query("me", () => mocks.me) } },
      profile: {
        getCustomerProfile: { useQuery: query("profile", () => mocks.myProfile) },
      },
      leaderboard: {
        getPosition: { useQuery: query("position", () => mocks.myPosition) },
        list: {
          useInfiniteQuery: (_input: unknown, options: unknown) => {
            mocks.listOptions = options;

            return {
              fetchNextPage: mocks.fetchNextPage,
              refetch: mocks.refetch,
              isFetching: false,
              ...mocks.list,
            };
          },
        },
      },
    },
  };
});

const entries = (count: number, offset = 0): Entry[] =>
  Array.from({ length: count }, (_, i) => ({
    customerProfileId: `cp-${offset + i}`,
    nickname: `athlete-${offset + i}`,
    points: 1000 - offset - i,
  }));

const rows = () => screen.queryAllByTestId("row").map((row) => row.textContent);

describe("LeaderboardScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.me = { id: "user-me" };
    mocks.myProfile = { nickname: "me" };
    mocks.myPosition = undefined;
    mocks.queryCalls = {};
    mocks.list = { status: "success", data: { pages: [] }, hasNextPage: false };
  });

  it("numbers entries continuously across pages", () => {
    mocks.list = {
      status: "success",
      data: { pages: [entries(25), entries(2, 25)] },
      hasNextPage: false,
    };

    render(<LeaderboardScreen />);

    expect(rows()).toHaveLength(27);
    expect(rows()[0]).toBe("1. athlete-0 1000");
    expect(rows()[25]).toBe("26. athlete-25 975");
    expect(rows()[26]).toBe("27. athlete-26 974");
  });

  it("asks for the next page only after a full page", () => {
    render(<LeaderboardScreen />);
    const { getNextPageParam } = mocks.listOptions as InfiniteOptions;

    expect(getNextPageParam(entries(25))).toBe("cp-24");
    expect(getNextPageParam(entries(24))).toBeUndefined();
    expect(getNextPageParam([])).toBeUndefined();
  });

  it("loads more at the end of the list only when there is more and nothing is loading", () => {
    mocks.list = { status: "success", data: { pages: [entries(25)] }, hasNextPage: true };
    const { rerender } = render(<LeaderboardScreen />);

    fireEvent.click(screen.getByRole("button", { name: "end reached" }));
    expect(mocks.fetchNextPage).toHaveBeenCalledTimes(1);

    mocks.list = { ...mocks.list, isFetchingNextPage: true };
    rerender(<LeaderboardScreen />);
    fireEvent.click(screen.getByRole("button", { name: "end reached" }));
    expect(mocks.fetchNextPage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("spinner")).toBeTruthy();

    mocks.list = { ...mocks.list, isFetchingNextPage: false, hasNextPage: false };
    rerender(<LeaderboardScreen />);
    fireEvent.click(screen.getByRole("button", { name: "end reached" }));
    expect(mocks.fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("highlights the current user and shows their position card", () => {
    mocks.myPosition = {
      customerProfileId: "cp-1",
      nickname: "athlete-1",
      points: 999,
      position: 2,
    };
    mocks.list = { status: "success", data: { pages: [entries(3)] }, hasNextPage: false };

    render(<LeaderboardScreen />);

    const highlighted = screen
      .getAllByTestId("row")
      .filter((row) => row.dataset.current === "true")
      .map((row) => row.textContent);
    expect(highlighted).toEqual(["2. athlete-1 999"]);
    expect(screen.getByTestId("my-position").textContent).toBe("2. athlete-1");
  });

  it("looks up the position by the user's nickname, and only once it is known", () => {
    mocks.myProfile = undefined;
    render(<LeaderboardScreen />);

    expect(mocks.queryCalls.profile).toMatchObject({
      input: { userId: "user-me" },
      options: { enabled: true },
    });
    expect(mocks.queryCalls.position).toMatchObject({ options: { enabled: false } });
    expect(screen.queryByTestId("my-position")).toBeNull();
  });

  it("shows an empty state, a spinner and an error with retry", () => {
    const { rerender } = render(<LeaderboardScreen />);
    expect(screen.getByText(/noLeaderboardEntriesYet/)).toBeTruthy();

    mocks.list = { status: "pending" };
    rerender(<LeaderboardScreen />);
    expect(screen.getByTestId("spinner")).toBeTruthy();

    mocks.list = { status: "error" };
    rerender(<LeaderboardScreen />);
    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    expect(mocks.refetch).toHaveBeenCalled();
  });
});

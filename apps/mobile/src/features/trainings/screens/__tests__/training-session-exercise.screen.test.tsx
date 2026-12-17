import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkoutExerciseSessionStatus } from "@repo/validators";

import { TrainingSessionExerciseScreen } from "@/features/trainings/screens/training-session-exercise.screen";

type QueryState = {
  status: "pending" | "success" | "error";
  data?: {
    currentExercise: {
      id: string;
      status: WorkoutExerciseSessionStatus;
      workoutExercise: { workoutBlockType: string; exercise: { name: string } };
    } | null;
    exercisesLeftAmount: number;
    totalExercisesAmount: number;
  };
};

const mocks = vi.hoisted(() => ({
  query: { status: "pending" } as { status: string; data?: unknown },
  startExercise: vi.fn(),
  completeExercise: vi.fn(),
  invalidate: vi.fn(),
  push: vi.fn(),
  openToast: vi.fn(),
  stopWatch: {
    running: false,
    elapsed: 4200,
    toggleStopWatch: vi.fn(),
    resetStopWatch: vi.fn(),
    setRunning: vi.fn(),
  },
}));

/**
 * Helpers used inside vi.mock factories must be hoisted too.
 * React is only touched at render time, after imports are initialised.
 */
const { mutation, passthrough, empty } = vi.hoisted(() => {
  type MutationOptions = { onSuccess?: () => void; onSettled?: () => void };

  return {
    mutation: (spy: (vars: unknown) => void) => (options: MutationOptions) => ({
      status: "idle",
      mutate: (vars: unknown) => {
        spy(vars);
        options.onSuccess?.();
        options.onSettled?.();
      },
    }),
    passthrough:
      (tag: "div" | "span") =>
      ({ children }: { children?: React.ReactNode }) =>
        React.createElement(tag, null, children),
    empty: () => null,
  };
});

vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      training: { session: { getCurrentExercise: { invalidate: mocks.invalidate } } },
    }),
    training: {
      session: {
        getCurrentExercise: {
          useQuery: () => ({ ...mocks.query, isFetching: false, refetch: vi.fn() }),
        },
        startExercise: { useMutation: mutation(mocks.startExercise) },
        completeExercise: { useMutation: mutation(mocks.completeExercise) },
      },
    },
  },
}));

vi.mock("react-native", () => ({ View: passthrough("div"), ScrollView: passthrough("div") }));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("lucide-react-native", () => ({ DumbbellIcon: empty }));
vi.mock("@gluestack-ui/utils/nativewind-utils", () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
vi.mock("@/lib/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/layout/screen-wrapper", () => {
  const screenWrapper = ({
    header,
    children,
  }: {
    header: { title: string };
    children: React.ReactNode;
  }) => (
    <div>
      <h1>{header.title}</h1>
      {children}
    </div>
  );

  return { ScreenWrapper: screenWrapper };
});
vi.mock("@/components/ui/button", () => {
  const button = ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onPress} disabled={disabled}>
      {children}
    </button>
  );

  return { Button: button, ButtonText: passthrough("span"), ButtonSpinner: empty };
});
vi.mock("@/components/ui/text", () => ({ Text: passthrough("span") }));
vi.mock("@/components/ui/hstack", () => ({ HStack: passthrough("div") }));
vi.mock("@/components/ui/vstack", () => ({ VStack: passthrough("div") }));
vi.mock("@/components/ui/section", () => ({ Section: passthrough("div") }));
vi.mock("@/components/ui/icon", () => ({ Icon: empty }));
vi.mock("@/components/ui/spinner", () => ({ Spinner: empty }));
vi.mock("@/components/foldable-text", () => ({ FoldableText: empty }));
vi.mock("@/components/modules/content-hero/content-hero", () => ({ ContentHero: empty }));
vi.mock("@/features/trainings/components/session-exercise/exercise-trait-list", () => ({
  TraitList: empty,
}));
vi.mock("@/components/stop-watch", () => ({
  StopWatch: empty,
  useStopWatch: () => mocks.stopWatch,
}));
vi.mock("@/components/modules/toast-notifcation/toast-notification", () => ({
  useToastNotification: () => ({ openToast: mocks.openToast }),
}));
vi.mock("@/components/modules/query-error-handler/query-error-handler", () => {
  const queryErrorHandler = () => <div data-testid="query-error" />;

  return { QueryErrorHandler: queryErrorHandler };
});
vi.mock("@/hooks/use-handle-api-error-message", () => ({
  useHandleApiErrorMessage: () => ({ handleApiErrorMessage: vi.fn() }),
}));
vi.mock("@/features/trainings/constants/workout-block-display", () => ({
  getWorkoutBlockDisplay: () => ({
    label: "block-label",
    icon: empty,
    accentClass: "",
    pillBorderClass: "",
  }),
}));

const setQuery = (state: QueryState) => {
  mocks.query = state;
};

const exerciseState = (
  status: WorkoutExerciseSessionStatus,
  exercisesLeftAmount: number,
  totalExercisesAmount = 3,
): QueryState => ({
  status: "success",
  data: {
    currentExercise: {
      id: "exercise-session-1",
      status,
      workoutExercise: { workoutBlockType: "MAIN_WORKOUT", exercise: { name: "Squat" } },
    },
    exercisesLeftAmount,
    totalExercisesAmount,
  },
});

const renderScreen = () =>
  render(<TrainingSessionExerciseScreen trainingId="training-1" sessionId="session-1" />);

describe("TrainingSessionExerciseScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.stopWatch.running = false;
  });

  it("shows the exercise name and its position in the day", () => {
    setQuery(exerciseState(WorkoutExerciseSessionStatus.NOT_STARTED, 2));

    renderScreen();

    expect(screen.getByRole("heading").textContent).toBe("Squat");
    // 3 exercises, 2 not started yet and the current one is among them → exercise 2 of 3.
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("starts a not-started exercise and runs the stopwatch", () => {
    setQuery(exerciseState(WorkoutExerciseSessionStatus.NOT_STARTED, 2));
    renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "startExercise" }));

    expect(mocks.startExercise).toHaveBeenCalledWith({
      workoutExerciseSessionId: "exercise-session-1",
    });
    expect(mocks.stopWatch.toggleStopWatch).toHaveBeenCalledOnce();
    expect(mocks.invalidate).toHaveBeenCalled();
    expect(mocks.completeExercise).not.toHaveBeenCalled();
  });

  it("completes an in-progress exercise with the elapsed time and stays on the screen", () => {
    setQuery(exerciseState(WorkoutExerciseSessionStatus.IN_PROGRESS, 1));
    renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "completeExercise" }));

    expect(mocks.stopWatch.setRunning).toHaveBeenCalledWith(false);
    expect(mocks.completeExercise).toHaveBeenCalledWith({
      workoutExerciseSessionId: "exercise-session-1",
      timeSpentMiliseconds: 4200,
    });
    expect(mocks.stopWatch.resetStopWatch).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("navigates to the finished screen after the last exercise", () => {
    setQuery(exerciseState(WorkoutExerciseSessionStatus.IN_PROGRESS, 0));
    renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "completeExercise" }));

    expect(mocks.push).toHaveBeenCalledWith("/training/training-1/session/session-1/finished");
  });

  it("renders the error state when the query fails", () => {
    setQuery({ status: "error" });

    renderScreen();

    expect(screen.getByTestId("query-error")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

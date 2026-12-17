import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Controller } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BodyPart, Difficulty, type ExerciseUpdateInputForm } from "@repo/validators";

import { CreateExerciseDialog } from "@/features/staff-exercise/create-exercise-dialog";
import { EditExerciseDialog } from "@/features/staff-exercise/edit-exercise-dialog";

const mocks = vi.hoisted(() => ({
  createExercise: vi.fn(),
  updateExercise: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));
vi.mock("@/lib/i18n/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("react-i18next", () => {
  const trans = ({ values }: { values?: Record<string, string> }) => <>{values?.exerciseName}</>;

  return { Trans: trans };
});
vi.mock("@/lib/trpc/client", () => ({
  useTRPC: () => ({
    exercise: {
      create: {
        mutationOptions: (options: object) => ({ ...options, mutationFn: mocks.createExercise }),
      },
      update: {
        mutationOptions: (options: object) => ({ ...options, mutationFn: mocks.updateExercise }),
      },
      list: { queryOptions: () => ({ queryKey: ["exercise", "list"] }) },
      getById: {
        queryOptions: ({ id }: { id: string }) => ({ queryKey: ["exercise", "getById", id] }),
      },
    },
  }),
}));
/** Radix Select does not run in jsdom; a native select bound to the same form field. */
vi.mock("@/components/form/form-select", () => {
  const formSelect = ({
    name,
    options,
  }: {
    name: string;
    options: { value: string; children: React.ReactNode }[];
  }) => {
    return (
      <Controller
        name={name}
        render={({ field, fieldState }) => (
          <>
            <select
              id={name}
              value={field.value ?? ""}
              onChange={(event) => field.onChange(event.target.value)}
            >
              <option value="" />
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.children}
                </option>
              ))}
            </select>
            {fieldState.error && <span role="alert">{name} invalid</span>}
          </>
        )}
      />
    );
  };

  return { FormSelect: formSelect };
});

const renderWithClient = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
  const view = render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

  return { ...view, invalidateQueries };
};

const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
const change = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector("form")!);

describe("CreateExerciseDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const open = () => {
    const view = renderWithClient(<CreateExerciseDialog />);
    fireEvent.click(screen.getByRole("button", { name: /dialog\.exercise\.create\.button/ }));

    return view;
  };

  it("requires name, difficulty and body part before calling the API", async () => {
    open();

    submit();

    expect(await screen.findAllByRole("alert")).toHaveLength(3);
    expect(mocks.createExercise).not.toHaveBeenCalled();
  });

  it("creates the exercise, refreshes the list and closes", async () => {
    mocks.createExercise.mockResolvedValue({ id: "new-id" });
    const { invalidateQueries } = open();

    change("name", "Lunge");
    change("difficulty", Difficulty.MEDIUM);
    change("bodyPart", BodyPart.LEGS);
    change("description", "Step forward.");
    submit();

    await waitFor(() => expect(mocks.createExercise).toHaveBeenCalled());
    expect(mocks.createExercise.mock.calls[0]![0]).toEqual({
      name: "Lunge",
      difficulty: Difficulty.MEDIUM,
      bodyPart: BodyPart.LEGS,
      description: "Step forward.",
      imageUrl: expect.stringMatching(/^https?:\/\//),
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.toastSuccess).toHaveBeenCalled();
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["exercise", "list"] });
  });

  it("keeps the dialog open and shows a toast when the API fails", async () => {
    mocks.createExercise.mockRejectedValue(new Error("boom"));
    open();

    change("name", "Lunge");
    change("difficulty", Difficulty.EASY);
    change("bodyPart", BodyPart.LEGS);
    submit();

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("errors.generic.description"),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("starts with an empty form after reopening", async () => {
    open();
    change("name", "Draft name");
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /dialog\.exercise\.create\.button/ }));

    expect(field("name")).toHaveValue("");
  });
});

describe("EditExerciseDialog", () => {
  const exercise: ExerciseUpdateInputForm = {
    id: "3f1c2b8a-6d5e-4a7b-9c0d-1e2f3a4b5c6d",
    name: "Squat",
    difficulty: Difficulty.HARD,
    bodyPart: BodyPart.LEGS,
    description: null,
    imageUrl: "https://example.com/squat.png",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderDialog = () => {
    const onOpenChange = vi.fn();
    const onSuccess = vi.fn();
    const view = renderWithClient(
      <EditExerciseDialog
        exercise={exercise}
        open
        onOpenChange={onOpenChange}
        onSuccess={onSuccess}
      />,
    );

    return { ...view, onOpenChange, onSuccess };
  };

  it("is prefilled with the exercise", () => {
    renderDialog();

    expect(field("name")).toHaveValue("Squat");
    expect(field("difficulty")).toHaveValue(Difficulty.HARD);
    expect(screen.getByRole("dialog")).toHaveTextContent("Squat");
  });

  it("sends the changed exercise with its id and refreshes list and details", async () => {
    mocks.updateExercise.mockResolvedValue(exercise);
    const { onOpenChange, onSuccess, invalidateQueries } = renderDialog();

    change("name", "Front squat");
    submit();

    await waitFor(() => expect(mocks.updateExercise).toHaveBeenCalled());
    expect(mocks.updateExercise.mock.calls[0]![0]).toEqual({ ...exercise, name: "Front squat" });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["exercise", "list"] });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["exercise", "getById", exercise.id],
    });
  });

  it("does not submit an empty name", async () => {
    renderDialog();

    change("name", "");
    submit();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(mocks.updateExercise).not.toHaveBeenCalled();
  });

  it("closes with an error toast when the update fails", async () => {
    mocks.updateExercise.mockRejectedValue(new Error("boom"));
    const { onOpenChange, onSuccess } = renderDialog();

    change("name", "Front squat");
    submit();

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("errors.generic.description"),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();
  });
});

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrainingSessionFinishedScreen } from "@/features/trainings/screens/training-session-finished.screen";

const mocks = vi.hoisted(() => ({ replace: vi.fn() }));

const { passthrough } = vi.hoisted(() => ({
  passthrough:
    (tag: "div" | "span") =>
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(tag, null, children),
}));

vi.mock("react-native", () => ({ View: passthrough("div"), Text: passthrough("span") }));
vi.mock("expo-router", () => ({ router: { replace: mocks.replace } }));
vi.mock("@/lib/i18n", () => ({ useT: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/layout/screen-wrapper", () => ({ ScreenWrapper: passthrough("div") }));
vi.mock("@/components/ui/heading", () => ({ Heading: passthrough("span") }));
vi.mock("@/components/ui/vstack", () => ({ VStack: passthrough("div") }));
vi.mock("@/components/ui/button", () => {
  const button = ({ children, onPress }: { children?: React.ReactNode; onPress?: () => void }) => (
    <button onClick={onPress}>{children}</button>
  );

  return { Button: button, ButtonText: passthrough("span") };
});

describe("TrainingSessionFinishedScreen", () => {
  it("congratulates and replaces the session stack with the main screen", () => {
    render(<TrainingSessionFinishedScreen trainingId="t-1" sessionId="s-1" />);

    expect(screen.getByText("trainingFinished")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "getBackToMainScreen" }));

    // replace (not push): the back gesture must not return into the finished session.
    expect(mocks.replace).toHaveBeenCalledWith("/main");
  });
});

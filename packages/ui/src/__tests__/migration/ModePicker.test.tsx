import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ModePicker } from "../../migration/ModePicker";

describe("ModePicker", () => {
  it("renders two mode buttons and emits the chosen mode", async () => {
    const onPick = vi.fn();
    render(<ModePicker onPick={onPick} suggestedMode="author" />);
    expect(screen.getByRole("button", { name: /author mode/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /consumer mode/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /consumer mode/i }));
    expect(onPick).toHaveBeenCalledWith("consumer");
  });

  it("marks the suggested mode visually", () => {
    render(<ModePicker onPick={() => undefined} suggestedMode="author" />);
    expect(screen.getByRole("button", { name: /author mode/i })).toHaveAttribute(
      "data-suggested",
      "true"
    );
  });
});

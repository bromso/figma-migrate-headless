import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ValueMapEditor } from "../../migration/author/ValueMapEditor";

describe("ValueMapEditor", () => {
  it("renders one row per old value and calls onChange with the new value", () => {
    const onChange = vi.fn();
    render(
      <ValueMapEditor
        oldValues={["Small", "Large"]}
        valueMap={{ Small: "sm" }}
        rightLabel="New mode id"
        onChange={onChange}
      />
    );
    expect(screen.getByDisplayValue("sm")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Large"), { target: { value: "lg" } });
    expect(onChange).toHaveBeenLastCalledWith({ Small: "sm", Large: "lg" });
  });

  it("autofills empty rows when the autofill button is clicked", async () => {
    const onChange = vi.fn();
    render(
      <ValueMapEditor
        oldValues={["Small", "Large"]}
        valueMap={{}}
        rightLabel="New mode id"
        onChange={onChange}
        autofill={(v) => v.toLowerCase().slice(0, 2)}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: /autofill/i }));
    expect(onChange).toHaveBeenCalledWith({ Small: "sm", Large: "la" });
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ScopePicker } from "../../migration/consumer/ScopePicker";

describe("ScopePicker", () => {
  it("renders three scopes with their counts and calls onScan", async () => {
    const onScan = vi.fn();
    render(
      <ScopePicker
        counts={{ selection: 24, page: 102, file: 980 }}
        chosen="selection"
        onChange={() => undefined}
        onScan={onScan}
      />
    );
    expect(screen.getByText(/Current selection \(24 nodes\)/)).toBeInTheDocument();
    expect(screen.getByText(/Current page/)).toBeInTheDocument();
    expect(screen.getByText(/Whole file/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /scan/i }));
    expect(onScan).toHaveBeenCalledOnce();
  });
});

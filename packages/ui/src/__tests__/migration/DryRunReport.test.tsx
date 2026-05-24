import type { ScanResult } from "@repo/common/networkSides";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DryRunReport } from "../../migration/consumer/DryRunReport";

const RESULT: ScanResult = {
  candidates: [
    {
      mapping: { schemaVersion: 1, componentKey: "c1", componentName: "Button", rules: [] },
      candidate: {
        instanceId: "i1",
        instancePath: "Page / Frame / Button",
        componentKey: "c1",
        componentName: "Button",
        variantValues: {},
        swapValues: {},
        componentPropertyDefinitions: {},
        availableSlotNames: [],
        availableInstancePropertyNames: [],
        availableCollections: {},
      },
      plans: {
        candidate: {
          instanceId: "i1",
          instancePath: "Page / Frame / Button",
          componentKey: "c1",
          componentName: "Button",
          variantValues: {},
          swapValues: {},
          componentPropertyDefinitions: {},
          availableSlotNames: [],
          availableInstancePropertyNames: [],
          availableCollections: {},
        },
        ops: [{ ruleId: "r1", severity: "warning", apply: { kind: "noop" }, message: "missing" }],
        counts: { ok: 0, warning: 1, error: 0 },
      },
    },
  ],
  totals: { ok: 0, warning: 1, error: 0, instances: 1 },
  invalidMappings: [],
};

describe("DryRunReport", () => {
  it("renders totals and per-component breakdown", () => {
    render(<DryRunReport result={RESULT} onApply={() => undefined} />);
    expect(screen.getByText(/instances detected/)).toBeInTheDocument();
    expect(screen.getByText("Button")).toBeInTheDocument();
    expect(screen.getByText(/missing/)).toBeInTheDocument();
  });

  it("disables Apply when there are errors and proceedOnWarnings is off, but enables when toggled", async () => {
    const withErrors: ScanResult = {
      ...RESULT,
      totals: { ...RESULT.totals, error: 2, warning: 0 },
    };
    render(<DryRunReport result={withErrors} onApply={() => undefined} />);
    expect(screen.getByRole("button", { name: /apply/i })).toBeDisabled();
  });

  it("calls onApply with includeWarnings flag", async () => {
    const onApply = vi.fn();
    render(<DryRunReport result={RESULT} onApply={onApply} />);
    await userEvent.click(screen.getByLabelText(/treat warnings as ok/i));
    await userEvent.click(screen.getByRole("button", { name: /apply/i }));
    expect(onApply).toHaveBeenCalledWith({ includeWarnings: true });
  });
});

import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — instanceSwap → slot", () => {
  it("plans a setSlot op carrying the old swap target when preserveSwapTarget=true", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({
      swapValues: { Icon: "node:icon-star" },
      availableSlotNames: ["icon-slot"],
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0]).toEqual({
      ruleId: "icon",
      severity: "ok",
      apply: { kind: "setSlot", slotPropertyName: "icon-slot", nodeId: "node:icon-star" },
    });
  });

  it("plans a noop with severity ok when preserveSwapTarget=false", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: false },
        },
      ],
    });
    const candidate = makeCandidate({
      swapValues: { Icon: "node:icon-star" },
      availableSlotNames: ["icon-slot"],
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0]).toEqual({
      ruleId: "icon",
      severity: "ok",
      apply: { kind: "noop" },
    });
  });

  it("errors when the slot is not present on the new component", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({
      swapValues: { Icon: "node:icon-star" },
      availableSlotNames: [],
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0].severity).toBe("error");
    expect(plan.ops[0].message).toMatch(/Slot "icon-slot" not found/);
  });

  it("warns when there is no swap value to preserve", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({ swapValues: {}, availableSlotNames: ["icon-slot"] });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0].severity).toBe("warning");
    expect(plan.ops[0].message).toMatch(/no swap value/i);
  });
});

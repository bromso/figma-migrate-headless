import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — drop", () => {
  it("plans a noop with severity ok when the orphan property is present", () => {
    const mapping = makeMapping({
      rules: [{ id: "state", from: { kind: "variant", property: "State" }, to: { kind: "drop" } }],
    });
    const plan = planMigration(makeCandidate({ variantValues: { State: "hover" } }), mapping);
    expect(plan.ops[0]).toEqual({ ruleId: "state", severity: "ok", apply: { kind: "noop" } });
  });

  it("plans a noop with severity ok even when the orphan property is absent", () => {
    const mapping = makeMapping({
      rules: [{ id: "state", from: { kind: "variant", property: "State" }, to: { kind: "drop" } }],
    });
    const plan = planMigration(makeCandidate({ variantValues: {} }), mapping);
    expect(plan.ops[0]).toEqual({ ruleId: "state", severity: "ok", apply: { kind: "noop" } });
  });
});

import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — variant → instanceProperty", () => {
  const rule = {
    id: "type",
    from: { kind: "variant" as const, property: "Type" },
    to: {
      kind: "instanceProperty" as const,
      propertyName: "type",
      valueMap: { Primary: "primary", Secondary: "secondary" },
    },
  };
  const mapping = makeMapping({ rules: [rule] });

  it("plans a setInstanceProperty op when value maps and prop exists", () => {
    const plan = planMigration(
      makeCandidate({
        variantValues: { Type: "Primary" },
        availableInstancePropertyNames: ["type"],
      }),
      mapping
    );
    expect(plan.ops[0]).toEqual({
      ruleId: "type",
      severity: "ok",
      apply: { kind: "setInstanceProperty", propertyName: "type", value: "primary" },
    });
  });

  it("errors when the new instance property doesn't exist", () => {
    const plan = planMigration(
      makeCandidate({ variantValues: { Type: "Primary" }, availableInstancePropertyNames: [] }),
      mapping
    );
    expect(plan.ops[0].severity).toBe("error");
    expect(plan.ops[0].message).toMatch(/Instance property "type" not found/);
  });

  it("warns on unmapped value", () => {
    const plan = planMigration(
      makeCandidate({
        variantValues: { Type: "Ghost" },
        availableInstancePropertyNames: ["type"],
      }),
      mapping
    );
    expect(plan.ops[0].severity).toBe("warning");
  });
});

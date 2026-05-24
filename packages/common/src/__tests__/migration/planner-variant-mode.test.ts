import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";
import type { MigrationCandidate } from "../../migration/schema";

describe("planMigration — variant → variableMode", () => {
  it("plans a setVariableMode op when the value is in the map", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "size",
          from: { kind: "variant", property: "Size" },
          to: {
            kind: "variableMode",
            collectionId: "col:size",
            collectionName: "Size",
            valueMap: { Small: "mode:sm", Medium: "mode:md", Large: "mode:lg" },
          },
        },
      ],
    });
    const candidate = makeCandidate({
      variantValues: { Size: "Large" },
      availableCollections: {
        "col:size": { name: "Size", modeIds: ["mode:sm", "mode:md", "mode:lg"], modeNamesById: {} },
      },
    });

    const plan = planMigration(candidate, mapping);

    expect(plan.ops).toEqual([
      {
        ruleId: "size",
        severity: "ok",
        apply: { kind: "setVariableMode", collectionId: "col:size", modeId: "mode:lg" },
      },
    ]);
    expect(plan.counts).toEqual({ ok: 1, warning: 0, error: 0 });
  });
});

describe("planMigration — variant → variableMode — non-OK paths", () => {
  const ruleSizeToMode = {
    id: "size",
    from: { kind: "variant" as const, property: "Size" },
    to: {
      kind: "variableMode" as const,
      collectionId: "col:size",
      collectionName: "Size",
      valueMap: { Small: "mode:sm", Medium: "mode:md", Large: "mode:lg" },
    },
  };
  const baseMapping = makeMapping({ rules: [ruleSizeToMode] });
  const baseCollections: MigrationCandidate["availableCollections"] = {
    "col:size": { name: "Size", modeIds: ["mode:sm", "mode:md", "mode:lg"], modeNamesById: {} },
  };

  it("warns when the property is missing on the instance", () => {
    const plan = planMigration(
      makeCandidate({ availableCollections: baseCollections }),
      baseMapping
    );
    expect(plan.ops[0].severity).toBe("warning");
    expect(plan.ops[0].message).toMatch(/not present/);
  });

  it("warns when the variant value has no entry in valueMap", () => {
    const plan = planMigration(
      makeCandidate({ variantValues: { Size: "XL" }, availableCollections: baseCollections }),
      baseMapping
    );
    expect(plan.ops[0].severity).toBe("warning");
    expect(plan.ops[0].message).toMatch(/No mapping/);
  });

  it("errors when the target collection no longer exists", () => {
    const plan = planMigration(
      makeCandidate({ variantValues: { Size: "Large" }, availableCollections: {} }),
      baseMapping
    );
    expect(plan.ops[0].severity).toBe("error");
    expect(plan.ops[0].message).toMatch(/not found/);
  });
});

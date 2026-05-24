import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — counts", () => {
  it("aggregates ok/warning/error counts across rules", () => {
    const mapping = makeMapping({
      rules: [
        // OK
        {
          id: "size",
          from: { kind: "variant", property: "Size" },
          to: {
            kind: "variableMode",
            collectionId: "col:size",
            collectionName: "Size",
            valueMap: { Large: "mode:lg" },
          },
        },
        // Warning (no mapping)
        {
          id: "type",
          from: { kind: "variant", property: "Type" },
          to: {
            kind: "instanceProperty",
            propertyName: "type",
            valueMap: { Primary: "primary" },
          },
        },
        // Error (slot missing)
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({
      variantValues: { Size: "Large", Type: "Ghost" },
      swapValues: { Icon: "node:1" },
      availableSlotNames: [],
      availableInstancePropertyNames: ["type"],
      availableCollections: {
        "col:size": { name: "Size", modeIds: ["mode:lg"], modeNamesById: {} },
      },
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.counts).toEqual({ ok: 1, warning: 1, error: 1 });
  });
});

import { describe, expect, it } from "vitest";
import type { MappingDocument } from "../../migration/schema";
import { validateMappingDocument } from "../../migration/validator";

const VALID_DOC: MappingDocument = {
  schemaVersion: 1,
  componentKey: "abc123",
  componentName: "Button",
  rules: [
    {
      id: "size-to-mode",
      from: { kind: "variant", property: "Size" },
      to: {
        kind: "variableMode",
        collectionId: "col:1",
        collectionName: "Size",
        valueMap: { Small: "mode:sm", Medium: "mode:md", Large: "mode:lg" },
      },
    },
  ],
};

describe("validateMappingDocument", () => {
  it("returns no errors for a valid document", () => {
    const result = validateMappingDocument(VALID_DOC);
    expect(result.errors).toEqual([]);
  });
});

describe("validateMappingDocument — required fields", () => {
  it("errors on wrong schemaVersion", () => {
    const doc = { ...VALID_DOC, schemaVersion: 2 as unknown as 1 };
    const result = validateMappingDocument(doc);
    expect(result.errors).toContainEqual({
      path: "schemaVersion",
      message: "Unsupported schemaVersion: 2 (expected 1).",
    });
  });

  it("errors on empty componentKey", () => {
    const doc: MappingDocument = { ...VALID_DOC, componentKey: "" };
    const result = validateMappingDocument(doc);
    expect(result.errors).toContainEqual({
      path: "componentKey",
      message: "componentKey is required.",
    });
  });

  it("errors on duplicate rule ids", () => {
    const dup = VALID_DOC.rules[0];
    const doc: MappingDocument = { ...VALID_DOC, rules: [dup, dup] };
    const result = validateMappingDocument(doc);
    expect(result.errors).toContainEqual({
      path: "rules[1].id",
      message: "Duplicate rule id: size-to-mode.",
    });
  });
});

describe("validateMappingDocument — per-rule structure", () => {
  it("errors when valueMap is empty on a variableMode rule", () => {
    const doc: MappingDocument = {
      ...VALID_DOC,
      rules: [
        {
          id: "r1",
          from: { kind: "variant", property: "Size" },
          to: {
            kind: "variableMode",
            collectionId: "col:1",
            collectionName: "Size",
            valueMap: {},
          },
        },
      ],
    };
    const result = validateMappingDocument(doc);
    expect(result.errors).toContainEqual({
      path: "rules[0].to.valueMap",
      message: "valueMap must contain at least one entry.",
    });
  });

  it("errors when slot rule has empty slotPropertyName", () => {
    const doc: MappingDocument = {
      ...VALID_DOC,
      rules: [
        {
          id: "r1",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "", preserveSwapTarget: true },
        },
      ],
    };
    const result = validateMappingDocument(doc);
    expect(result.errors).toContainEqual({
      path: "rules[0].to.slotPropertyName",
      message: "slotPropertyName is required for slot rules.",
    });
  });
});

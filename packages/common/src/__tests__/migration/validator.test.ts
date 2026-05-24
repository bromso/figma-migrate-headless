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

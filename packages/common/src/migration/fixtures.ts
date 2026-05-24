import type { MappingDocument, MigrationCandidate } from "./schema";

export function makeMapping(overrides: Partial<MappingDocument> = {}): MappingDocument {
  return {
    schemaVersion: 1,
    componentKey: "comp:button",
    componentName: "Button",
    rules: [],
    ...overrides,
  };
}

export function makeCandidate(overrides: Partial<MigrationCandidate> = {}): MigrationCandidate {
  return {
    instanceId: "i:1",
    instancePath: "Page 1 / Frame / Button",
    componentKey: "comp:button",
    componentName: "Button",
    variantValues: {},
    swapValues: {},
    componentPropertyDefinitions: {},
    availableSlotNames: [],
    availableInstancePropertyNames: [],
    availableCollections: {},
    ...overrides,
  };
}

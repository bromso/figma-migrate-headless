import { CURRENT_SCHEMA_VERSION, type MappingDocument } from "./schema";

export interface ValidationError {
  path: string; // e.g. "rules[0].to.valueMap"
  message: string;
}

export interface ValidationResult {
  errors: ValidationError[];
}

export function validateMappingDocument(doc: MappingDocument): ValidationResult {
  const errors: ValidationError[] = [];

  if (doc.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    errors.push({
      path: "schemaVersion",
      message: `Unsupported schemaVersion: ${doc.schemaVersion} (expected ${CURRENT_SCHEMA_VERSION}).`,
    });
  }

  if (!doc.componentKey) {
    errors.push({ path: "componentKey", message: "componentKey is required." });
  }

  const seenIds = new Set<string>();
  doc.rules.forEach((rule, i) => {
    if (seenIds.has(rule.id)) {
      errors.push({ path: `rules[${i}].id`, message: `Duplicate rule id: ${rule.id}.` });
    }
    seenIds.add(rule.id);
  });

  return { errors };
}

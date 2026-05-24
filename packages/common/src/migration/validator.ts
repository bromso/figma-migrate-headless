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
    const path = `rules[${i}]`;
    if (!rule.id) {
      errors.push({ path: `${path}.id`, message: "Rule id is required." });
    }
    if (seenIds.has(rule.id)) {
      errors.push({ path: `${path}.id`, message: `Duplicate rule id: ${rule.id}.` });
    }
    seenIds.add(rule.id);

    if (!rule.from.property) {
      errors.push({
        path: `${path}.from.property`,
        message: "from.property is required.",
      });
    }

    if (rule.to.kind === "variableMode" || rule.to.kind === "instanceProperty") {
      if (Object.keys(rule.to.valueMap).length === 0) {
        errors.push({
          path: `${path}.to.valueMap`,
          message: "valueMap must contain at least one entry.",
        });
      }
    }
    if (rule.to.kind === "slot" && !rule.to.slotPropertyName) {
      errors.push({
        path: `${path}.to.slotPropertyName`,
        message: "slotPropertyName is required for slot rules.",
      });
    }
  });

  return { errors };
}

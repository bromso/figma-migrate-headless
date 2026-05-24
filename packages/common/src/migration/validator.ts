import type { MappingDocument } from "./schema";

export interface ValidationError {
  path: string; // e.g. "rules[0].to.valueMap"
  message: string;
}

export interface ValidationResult {
  errors: ValidationError[];
}

export function validateMappingDocument(doc: MappingDocument): ValidationResult {
  return { errors: [] };
}

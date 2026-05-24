import type {
  CompiledPlan,
  MappingDocument,
  MigrationCandidate,
  PlannedOp,
  Rule,
  Severity,
} from "./schema";

export function planMigration(candidate: MigrationCandidate, doc: MappingDocument): CompiledPlan {
  const ops: PlannedOp[] = doc.rules.map((rule) => planRule(rule, candidate));
  const counts = { ok: 0, warning: 0, error: 0 };
  for (const op of ops) counts[op.severity]++;
  return { candidate, ops, counts };
}

function planRule(rule: Rule, candidate: MigrationCandidate): PlannedOp {
  if (rule.from.kind === "variant" && rule.to.kind === "variableMode") {
    return planVariantToMode(rule, rule.from.property, candidate);
  }
  if (rule.from.kind === "variant" && rule.to.kind === "instanceProperty") {
    return planVariantToInstanceProperty(rule, rule.from.property, candidate);
  }
  return mkOp(
    rule.id,
    "error",
    { kind: "noop" },
    `Unsupported rule shape: ${rule.from.kind} -> ${rule.to.kind}.`
  );
}

function planVariantToMode(rule: Rule, property: string, candidate: MigrationCandidate): PlannedOp {
  if (rule.to.kind !== "variableMode") {
    return mkOp(
      rule.id,
      "error",
      { kind: "noop" },
      "Internal: planVariantToMode called with wrong shape."
    );
  }
  const oldValue = candidate.variantValues[property];
  if (oldValue == null) {
    return mkOp(
      rule.id,
      "warning",
      { kind: "noop" },
      `Variant property "${property}" not present on this instance.`
    );
  }
  const collection = candidate.availableCollections[rule.to.collectionId];
  if (!collection) {
    return mkOp(
      rule.id,
      "error",
      { kind: "noop" },
      `Variable collection "${rule.to.collectionId}" not found.`
    );
  }
  const modeId = rule.to.valueMap[oldValue];
  if (!modeId) {
    return mkOp(
      rule.id,
      "warning",
      { kind: "noop" },
      `No mapping for variant value "${oldValue}" on property "${property}".`
    );
  }
  if (!collection.modeIds.includes(modeId)) {
    return mkOp(
      rule.id,
      "error",
      { kind: "noop" },
      `Mode "${modeId}" not found in collection "${collection.name}".`
    );
  }
  return mkOp(rule.id, "ok", {
    kind: "setVariableMode",
    collectionId: rule.to.collectionId,
    modeId,
  });
}

function planVariantToInstanceProperty(
  rule: Rule,
  property: string,
  candidate: MigrationCandidate
): PlannedOp {
  if (rule.to.kind !== "instanceProperty") {
    return mkOp(
      rule.id,
      "error",
      { kind: "noop" },
      "Internal: planVariantToInstanceProperty called with wrong shape."
    );
  }
  const oldValue = candidate.variantValues[property];
  if (oldValue == null) {
    return mkOp(
      rule.id,
      "warning",
      { kind: "noop" },
      `Variant property "${property}" not present on this instance.`
    );
  }
  if (!candidate.availableInstancePropertyNames.includes(rule.to.propertyName)) {
    return mkOp(
      rule.id,
      "error",
      { kind: "noop" },
      `Instance property "${rule.to.propertyName}" not found on new component.`
    );
  }
  const newValue = rule.to.valueMap[oldValue];
  if (!newValue) {
    return mkOp(
      rule.id,
      "warning",
      { kind: "noop" },
      `No mapping for variant value "${oldValue}" on property "${property}".`
    );
  }
  return mkOp(rule.id, "ok", {
    kind: "setInstanceProperty",
    propertyName: rule.to.propertyName,
    value: newValue,
  });
}

function mkOp(
  ruleId: string,
  severity: Severity,
  apply: PlannedOp["apply"],
  message?: string
): PlannedOp {
  return message == null ? { ruleId, severity, apply } : { ruleId, severity, apply, message };
}

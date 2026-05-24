export type Severity = "ok" | "warning" | "error";

// --- "from" side: where on the old component a value lives
export interface VariantFrom {
  kind: "variant";
  property: string;
}
export interface InstanceSwapFrom {
  kind: "instanceSwap";
  property: string;
}
export type RuleFrom = VariantFrom | InstanceSwapFrom;

// --- "to" side: how to apply the migrated value
export interface VariableModeTo {
  kind: "variableMode";
  collectionId: string;
  collectionName: string;
  valueMap: Record<string, string>; // old variant value -> new modeId
  modeNameMap?: Record<string, string>; // optional human-readable mode names (id -> name) for fallback resolution
}

export interface InstancePropertyTo {
  kind: "instanceProperty";
  propertyName: string;
  valueMap: Record<string, string>;
}

export interface SlotTo {
  kind: "slot";
  slotPropertyName: string;
  preserveSwapTarget: boolean;
}

export interface DropTo {
  kind: "drop";
}

export type RuleTo = VariableModeTo | InstancePropertyTo | SlotTo | DropTo;

export interface Rule {
  id: string;
  from: RuleFrom;
  to: RuleTo;
}

export interface MappingDocument {
  schemaVersion: 1;
  componentKey: string;
  componentName: string;
  rules: Rule[];
}

// The latest supported schemaVersion. Bump when adding a breaking field.
export const CURRENT_SCHEMA_VERSION = 1 as const;

// --- runtime: what the scan stage produces for the planner
export interface MigrationCandidate {
  instanceId: string;
  instancePath: string; // human-readable path for reporting (e.g. "Page 1 / Frame 2 / Button")
  componentKey: string;
  componentName: string;
  variantValues: Record<string, string>; // current/orphaned variant property values
  swapValues: Record<string, string>; // current/orphaned instance-swap property values (nodeId strings)
  componentPropertyDefinitions: Record<
    string,
    {
      type: "VARIANT" | "INSTANCE_SWAP" | "TEXT" | "BOOLEAN" | "SLOT";
      defaultValue: string | boolean;
    }
  >;
  // Available slot names on the new component (the refactored main)
  availableSlotNames: string[];
  // Available instance prop names on the new component
  availableInstancePropertyNames: string[];
  // Variable collections currently published; keyed by ID
  availableCollections: Record<
    string,
    { name: string; modeIds: string[]; modeNamesById: Record<string, string> }
  >;
}

// --- runtime: what the planner produces
export type PlannedOpApply =
  | { kind: "setVariableMode"; collectionId: string; modeId: string }
  | { kind: "setInstanceProperty"; propertyName: string; value: string }
  | { kind: "setSlot"; slotPropertyName: string; nodeId: string }
  | { kind: "noop" };

export interface PlannedOp {
  ruleId: string;
  severity: Severity;
  message?: string;
  apply: PlannedOpApply;
}

export interface CompiledPlan {
  candidate: MigrationCandidate;
  ops: PlannedOp[];
  counts: { ok: number; warning: number; error: number };
}

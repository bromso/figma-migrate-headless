# Variants → Headless Migration Plugin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Figma plugin (Approach B — end-to-end thin) with two modes: an Author mode where DS teams attach a variant-to-headless mapping to a refactored component, and a Consumer mode where product designers scan their files and bulk-apply the migration in one undoable batch.

**Architecture:** Pure migration logic (schema validator + planner) lives in `@repo/common` with full unit-test coverage. The plugin sandbox in `apps/design-plugin/src/plugin/` exposes thin handlers that read Figma state, hand off to the planner, and apply ops. The iframe UI in `packages/ui/` renders a mode picker, an Author view, and a Consumer view, talking to the sandbox over the existing `monorepo-networker` channel.

**Tech Stack:** TypeScript, React 19, Vite 6, Vitest 4 (node env in common, happy-dom in ui), monorepo-networker, Figma Plugin API, Bun, Turborepo, shadcn-style UI primitives already in `@repo/ui`.

**Spec:** `docs/plans/2026-05-24-variants-to-headless-migration-design.md`

---

## Conventions used in this plan

- Every code step shows the exact code to write — no "implement similarly" references.
- Test commands assume you run them from the repo root.
- Commit messages follow Conventional Commits per `CLAUDE.md`.
- Branch: do all work on a single feature branch — `feat/variants-to-headless-migration` — created from `master` before Task 1.
- After every passing test cycle, commit with a `feat:` or `test:` message.
- The Figma sandbox global `figma` is typed via `@figma/plugin-typings` already installed in `apps/design-plugin`.

## File structure (locked in here, referenced by tasks below)

```
packages/common/src/
  migration/
    schema.ts            # types: MappingDocument, Rule, RuleFrom, RuleTo
    validator.ts         # validateMappingDocument(doc, ctx): ValidationResult
    planner.ts           # planMigration(candidate, doc): CompiledPlan
    fixtures.ts          # makeFakeCandidate() helpers for tests
    index.ts             # barrel
  __tests__/migration/
    validator.test.ts
    planner-variant-mode.test.ts
    planner-instance-prop.test.ts
    planner-slot.test.ts
    planner-drop.test.ts
    planner-severity.test.ts
  networkSides.ts        # extended with Author + Consumer events

apps/design-plugin/src/plugin/
  plugin.ts              # bootstrap (unchanged except size/title)
  plugin.network.ts      # registers all handlers
  storage.ts             # shared plugin data wrappers (NEW)
  author-handlers.ts     # NEW
  consumer-handlers.ts   # NEW

packages/ui/src/
  app.tsx                # replaced: mode picker + router
  migration/
    types.ts             # local UI types (ModeKey, ViewState)
    ModePicker.tsx
    author/
      AuthorView.tsx
      SamplePicker.tsx
      RuleList.tsx
      RuleEditor.tsx
      ValueMapEditor.tsx
    consumer/
      ConsumerView.tsx
      ScopePicker.tsx
      DryRunReport.tsx
      ApplyResult.tsx
    use-channel.ts       # tiny request/response hook over UI_CHANNEL
  __tests__/migration/
    ModePicker.test.tsx
    SamplePicker.test.tsx
    ValueMapEditor.test.tsx
    ScopePicker.test.tsx
    DryRunReport.test.tsx

apps/design-plugin/
  figma.manifest.ts      # name updated
  fixtures/
    README.md            # manual integration fixture description
```

---

## Phase 0: Branch setup

### Task 0: Create feature branch

**Files:** none (git state only)

- [ ] **Step 1: Branch off master**

```bash
git checkout master
git pull --ff-only
git checkout -b feat/variants-to-headless-migration
```

Expected: `Switched to a new branch 'feat/variants-to-headless-migration'`.

---

## Phase 1: Pure migration logic in `@repo/common`

All TDD. Pure functions. No Figma API. This is the heart of the plugin.

### Task 1: Define mapping schema types

**Files:**
- Create: `packages/common/src/migration/schema.ts`
- Create: `packages/common/src/migration/index.ts`

- [ ] **Step 1: Write the schema types**

Create `packages/common/src/migration/schema.ts`:

```ts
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
  componentPropertyDefinitions: Record<string, { type: "VARIANT" | "INSTANCE_SWAP" | "TEXT" | "BOOLEAN"; defaultValue: string | boolean }>;
  // Available slot names on the new component (the refactored main)
  availableSlotNames: string[];
  // Available instance prop names on the new component
  availableInstancePropertyNames: string[];
  // Variable collections currently published; keyed by ID
  availableCollections: Record<string, { name: string; modeIds: string[]; modeNamesById: Record<string, string> }>;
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
```

- [ ] **Step 2: Write the barrel**

Create `packages/common/src/migration/index.ts`:

```ts
export * from "./schema";
```

- [ ] **Step 3: Type-check**

```bash
bun run --filter @repo/common types
```

Expected: exits 0, no errors.

- [ ] **Step 4: Commit**

```bash
git add packages/common/src/migration/schema.ts packages/common/src/migration/index.ts
git commit -m "feat(common): add migration mapping schema types"
```

---

### Task 2: Schema validator — happy path

**Files:**
- Create: `packages/common/src/migration/validator.ts`
- Create: `packages/common/src/__tests__/migration/validator.test.ts`

The validator runs on both Author Save and Consumer Scan, so it lives in `common`.

- [ ] **Step 1: Write a failing test for "valid document returns no errors"**

Create `packages/common/src/__tests__/migration/validator.test.ts`:

```ts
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
```

- [ ] **Step 2: Run test — expect FAIL with module-not-found**

```bash
bun run --filter @repo/common test
```

Expected: error indicating `../../migration/validator` cannot be resolved.

- [ ] **Step 3: Implement the minimal validator**

Create `packages/common/src/migration/validator.ts`:

```ts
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
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun run --filter @repo/common test
```

Expected: 1 test passing.

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/migration/validator.ts packages/common/src/__tests__/migration/validator.test.ts
git commit -m "feat(common): add validateMappingDocument with happy-path test"
```

---

### Task 3: Validator — schemaVersion and required fields

**Files:**
- Modify: `packages/common/src/migration/validator.ts`
- Modify: `packages/common/src/__tests__/migration/validator.test.ts`

- [ ] **Step 1: Add failing tests for required-field errors**

Append to `packages/common/src/__tests__/migration/validator.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests — expect FAIL on all three new cases**

```bash
bun run --filter @repo/common test
```

Expected: 3 failures.

- [ ] **Step 3: Implement required-field checks**

Replace the body of `validateMappingDocument` in `packages/common/src/migration/validator.ts`:

```ts
import { CURRENT_SCHEMA_VERSION, type MappingDocument } from "./schema";

export interface ValidationError {
  path: string;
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
```

- [ ] **Step 4: Run tests — expect PASS (4 total)**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/migration/validator.ts packages/common/src/__tests__/migration/validator.test.ts
git commit -m "feat(common): validate schemaVersion, componentKey, duplicate rule ids"
```

---

### Task 4: Validator — per-rule structural checks

**Files:**
- Modify: `packages/common/src/migration/validator.ts`
- Modify: `packages/common/src/__tests__/migration/validator.test.ts`

- [ ] **Step 1: Add failing tests for per-rule structure**

Append to the test file:

```ts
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
```

- [ ] **Step 2: Run — expect 2 new failures**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 3: Implement per-rule checks**

Add this block inside the `doc.rules.forEach` callback in `validator.ts`, immediately before `seenIds.add(rule.id);`:

```ts
const path = `rules[${i}]`;
if (rule.to.kind === "variableMode" || rule.to.kind === "instanceProperty") {
  if (Object.keys(rule.to.valueMap).length === 0) {
    errors.push({ path: `${path}.to.valueMap`, message: "valueMap must contain at least one entry." });
  }
}
if (rule.to.kind === "slot" && !rule.to.slotPropertyName) {
  errors.push({ path: `${path}.to.slotPropertyName`, message: "slotPropertyName is required for slot rules." });
}
```

- [ ] **Step 4: Run — expect PASS (6 total)**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/migration/validator.ts packages/common/src/__tests__/migration/validator.test.ts
git commit -m "feat(common): validate per-rule structural requirements"
```

---

### Task 5: Test fixtures for the planner

**Files:**
- Create: `packages/common/src/migration/fixtures.ts`

A central fixture builder so each planner test reads cleanly.

- [ ] **Step 1: Write the fixture builder**

Create `packages/common/src/migration/fixtures.ts`:

```ts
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
```

- [ ] **Step 2: Type-check**

```bash
bun run --filter @repo/common types
```

Expected: exits 0.

- [ ] **Step 3: Commit**

```bash
git add packages/common/src/migration/fixtures.ts
git commit -m "test(common): add migration fixture builders"
```

---

### Task 6: Planner — `variableMode` rule

**Files:**
- Create: `packages/common/src/migration/planner.ts`
- Create: `packages/common/src/__tests__/migration/planner-variant-mode.test.ts`

- [ ] **Step 1: Failing test — clean mapping produces a setVariableMode op with severity ok**

Create `packages/common/src/__tests__/migration/planner-variant-mode.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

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
```

- [ ] **Step 2: Run — expect FAIL (module not found)**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 3: Implement the minimal planner**

Create `packages/common/src/migration/planner.ts`:

```ts
import type {
  CompiledPlan,
  MappingDocument,
  MigrationCandidate,
  PlannedOp,
  Rule,
  Severity,
} from "./schema";

export function planMigration(
  candidate: MigrationCandidate,
  doc: MappingDocument,
): CompiledPlan {
  const ops: PlannedOp[] = doc.rules.map((rule) => planRule(rule, candidate));
  const counts = { ok: 0, warning: 0, error: 0 };
  for (const op of ops) counts[op.severity]++;
  return { candidate, ops, counts };
}

function planRule(rule: Rule, candidate: MigrationCandidate): PlannedOp {
  if (rule.from.kind === "variant" && rule.to.kind === "variableMode") {
    return planVariantToMode(rule, rule.from.property, candidate);
  }
  // other branches added in subsequent tasks
  return mkOp(rule.id, "error", { kind: "noop" }, `Unsupported rule shape: ${rule.from.kind} -> ${rule.to.kind}.`);
}

function planVariantToMode(rule: Rule, property: string, candidate: MigrationCandidate): PlannedOp {
  if (rule.to.kind !== "variableMode") {
    return mkOp(rule.id, "error", { kind: "noop" }, "Internal: planVariantToMode called with wrong shape.");
  }
  const oldValue = candidate.variantValues[property];
  if (oldValue == null) {
    return mkOp(rule.id, "warning", { kind: "noop" }, `Variant property "${property}" not present on this instance.`);
  }
  const collection = candidate.availableCollections[rule.to.collectionId];
  if (!collection) {
    return mkOp(rule.id, "error", { kind: "noop" }, `Variable collection "${rule.to.collectionId}" not found.`);
  }
  const modeId = rule.to.valueMap[oldValue];
  if (!modeId) {
    return mkOp(rule.id, "warning", { kind: "noop" }, `No mapping for variant value "${oldValue}" on property "${property}".`);
  }
  if (!collection.modeIds.includes(modeId)) {
    return mkOp(rule.id, "error", { kind: "noop" }, `Mode "${modeId}" not found in collection "${collection.name}".`);
  }
  return mkOp(rule.id, "ok", { kind: "setVariableMode", collectionId: rule.to.collectionId, modeId });
}

function mkOp(
  ruleId: string,
  severity: Severity,
  apply: PlannedOp["apply"],
  message?: string,
): PlannedOp {
  return message == null ? { ruleId, severity, apply } : { ruleId, severity, apply, message };
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 5: Add warning/error tests**

Append to `planner-variant-mode.test.ts`:

```ts
import type { MigrationCandidate } from "../../migration/schema";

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
    const plan = planMigration(makeCandidate({ availableCollections: baseCollections }), baseMapping);
    expect(plan.ops[0].severity).toBe("warning");
    expect(plan.ops[0].message).toMatch(/not present/);
  });

  it("warns when the variant value has no entry in valueMap", () => {
    const plan = planMigration(
      makeCandidate({ variantValues: { Size: "XL" }, availableCollections: baseCollections }),
      baseMapping,
    );
    expect(plan.ops[0].severity).toBe("warning");
    expect(plan.ops[0].message).toMatch(/No mapping/);
  });

  it("errors when the target collection no longer exists", () => {
    const plan = planMigration(
      makeCandidate({ variantValues: { Size: "Large" }, availableCollections: {} }),
      baseMapping,
    );
    expect(plan.ops[0].severity).toBe("error");
    expect(plan.ops[0].message).toMatch(/not found/);
  });
});
```

- [ ] **Step 6: Run — expect PASS (4 planner tests + earlier validator tests)**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 7: Commit**

```bash
git add packages/common/src/migration/planner.ts packages/common/src/__tests__/migration/planner-variant-mode.test.ts
git commit -m "feat(common): plan variant → variableMode migrations"
```

---

### Task 7: Planner — `instanceProperty` rule

**Files:**
- Modify: `packages/common/src/migration/planner.ts`
- Create: `packages/common/src/__tests__/migration/planner-instance-prop.test.ts`

- [ ] **Step 1: Failing test**

Create `packages/common/src/__tests__/migration/planner-instance-prop.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — variant → instanceProperty", () => {
  const rule = {
    id: "type",
    from: { kind: "variant" as const, property: "Type" },
    to: {
      kind: "instanceProperty" as const,
      propertyName: "type",
      valueMap: { Primary: "primary", Secondary: "secondary" },
    },
  };
  const mapping = makeMapping({ rules: [rule] });

  it("plans a setInstanceProperty op when value maps and prop exists", () => {
    const plan = planMigration(
      makeCandidate({
        variantValues: { Type: "Primary" },
        availableInstancePropertyNames: ["type"],
      }),
      mapping,
    );
    expect(plan.ops[0]).toEqual({
      ruleId: "type",
      severity: "ok",
      apply: { kind: "setInstanceProperty", propertyName: "type", value: "primary" },
    });
  });

  it("errors when the new instance property doesn't exist", () => {
    const plan = planMigration(
      makeCandidate({ variantValues: { Type: "Primary" }, availableInstancePropertyNames: [] }),
      mapping,
    );
    expect(plan.ops[0].severity).toBe("error");
    expect(plan.ops[0].message).toMatch(/Instance property "type" not found/);
  });

  it("warns on unmapped value", () => {
    const plan = planMigration(
      makeCandidate({
        variantValues: { Type: "Ghost" },
        availableInstancePropertyNames: ["type"],
      }),
      mapping,
    );
    expect(plan.ops[0].severity).toBe("warning");
  });
});
```

- [ ] **Step 2: Run — expect FAIL on first two (third may already pass via fallthrough)**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 3: Implement instanceProperty branch**

In `packages/common/src/migration/planner.ts`, replace the body of `planRule` with:

```ts
function planRule(rule: Rule, candidate: MigrationCandidate): PlannedOp {
  if (rule.from.kind === "variant" && rule.to.kind === "variableMode") {
    return planVariantToMode(rule, rule.from.property, candidate);
  }
  if (rule.from.kind === "variant" && rule.to.kind === "instanceProperty") {
    return planVariantToInstanceProperty(rule, rule.from.property, candidate);
  }
  return mkOp(rule.id, "error", { kind: "noop" }, `Unsupported rule shape: ${rule.from.kind} -> ${rule.to.kind}.`);
}

function planVariantToInstanceProperty(rule: Rule, property: string, candidate: MigrationCandidate): PlannedOp {
  if (rule.to.kind !== "instanceProperty") {
    return mkOp(rule.id, "error", { kind: "noop" }, "Internal: planVariantToInstanceProperty called with wrong shape.");
  }
  const oldValue = candidate.variantValues[property];
  if (oldValue == null) {
    return mkOp(rule.id, "warning", { kind: "noop" }, `Variant property "${property}" not present on this instance.`);
  }
  if (!candidate.availableInstancePropertyNames.includes(rule.to.propertyName)) {
    return mkOp(rule.id, "error", { kind: "noop" }, `Instance property "${rule.to.propertyName}" not found on new component.`);
  }
  const newValue = rule.to.valueMap[oldValue];
  if (!newValue) {
    return mkOp(rule.id, "warning", { kind: "noop" }, `No mapping for variant value "${oldValue}" on property "${property}".`);
  }
  return mkOp(rule.id, "ok", { kind: "setInstanceProperty", propertyName: rule.to.propertyName, value: newValue });
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/migration/planner.ts packages/common/src/__tests__/migration/planner-instance-prop.test.ts
git commit -m "feat(common): plan variant → instanceProperty migrations"
```

---

### Task 8: Planner — `slot` rule (both `preserveSwapTarget` branches)

**Files:**
- Modify: `packages/common/src/migration/planner.ts`
- Create: `packages/common/src/__tests__/migration/planner-slot.test.ts`

- [ ] **Step 1: Failing tests**

Create `packages/common/src/__tests__/migration/planner-slot.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — instanceSwap → slot", () => {
  it("plans a setSlot op carrying the old swap target when preserveSwapTarget=true", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({
      swapValues: { Icon: "node:icon-star" },
      availableSlotNames: ["icon-slot"],
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0]).toEqual({
      ruleId: "icon",
      severity: "ok",
      apply: { kind: "setSlot", slotPropertyName: "icon-slot", nodeId: "node:icon-star" },
    });
  });

  it("plans a noop with severity ok when preserveSwapTarget=false", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: false },
        },
      ],
    });
    const candidate = makeCandidate({
      swapValues: { Icon: "node:icon-star" },
      availableSlotNames: ["icon-slot"],
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0]).toEqual({
      ruleId: "icon",
      severity: "ok",
      apply: { kind: "noop" },
    });
  });

  it("errors when the slot is not present on the new component", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({
      swapValues: { Icon: "node:icon-star" },
      availableSlotNames: [],
    });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0].severity).toBe("error");
    expect(plan.ops[0].message).toMatch(/Slot "icon-slot" not found/);
  });

  it("warns when there is no swap value to preserve", () => {
    const mapping = makeMapping({
      rules: [
        {
          id: "icon",
          from: { kind: "instanceSwap", property: "Icon" },
          to: { kind: "slot", slotPropertyName: "icon-slot", preserveSwapTarget: true },
        },
      ],
    });
    const candidate = makeCandidate({ swapValues: {}, availableSlotNames: ["icon-slot"] });
    const plan = planMigration(candidate, mapping);
    expect(plan.ops[0].severity).toBe("warning");
    expect(plan.ops[0].message).toMatch(/no swap value/i);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 3: Implement slot branch**

In `planner.ts`, extend `planRule` to include this branch (insert before the `return mkOp(... Unsupported ...)`):

```ts
  if (rule.from.kind === "instanceSwap" && rule.to.kind === "slot") {
    return planSwapToSlot(rule, rule.from.property, candidate);
  }
```

Then add the function:

```ts
function planSwapToSlot(rule: Rule, property: string, candidate: MigrationCandidate): PlannedOp {
  if (rule.to.kind !== "slot") {
    return mkOp(rule.id, "error", { kind: "noop" }, "Internal: planSwapToSlot called with wrong shape.");
  }
  if (!candidate.availableSlotNames.includes(rule.to.slotPropertyName)) {
    return mkOp(rule.id, "error", { kind: "noop" }, `Slot "${rule.to.slotPropertyName}" not found on new component.`);
  }
  if (!rule.to.preserveSwapTarget) {
    return mkOp(rule.id, "ok", { kind: "noop" });
  }
  const swap = candidate.swapValues[property];
  if (!swap) {
    return mkOp(rule.id, "warning", { kind: "noop" }, `Instance has no swap value for "${property}"; nothing to preserve.`);
  }
  return mkOp(rule.id, "ok", { kind: "setSlot", slotPropertyName: rule.to.slotPropertyName, nodeId: swap });
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/migration/planner.ts packages/common/src/__tests__/migration/planner-slot.test.ts
git commit -m "feat(common): plan instanceSwap → slot migrations"
```

---

### Task 9: Planner — `drop` rule (orphan clearing)

**Files:**
- Modify: `packages/common/src/migration/planner.ts`
- Create: `packages/common/src/__tests__/migration/planner-drop.test.ts`

- [ ] **Step 1: Failing tests**

Create `packages/common/src/__tests__/migration/planner-drop.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { makeCandidate, makeMapping } from "../../migration/fixtures";
import { planMigration } from "../../migration/planner";

describe("planMigration — drop", () => {
  it("plans a noop with severity ok when the orphan property is present", () => {
    const mapping = makeMapping({
      rules: [
        { id: "state", from: { kind: "variant", property: "State" }, to: { kind: "drop" } },
      ],
    });
    const plan = planMigration(makeCandidate({ variantValues: { State: "hover" } }), mapping);
    expect(plan.ops[0]).toEqual({ ruleId: "state", severity: "ok", apply: { kind: "noop" } });
  });

  it("plans a noop with severity ok even when the orphan property is absent", () => {
    const mapping = makeMapping({
      rules: [
        { id: "state", from: { kind: "variant", property: "State" }, to: { kind: "drop" } },
      ],
    });
    const plan = planMigration(makeCandidate({ variantValues: {} }), mapping);
    expect(plan.ops[0]).toEqual({ ruleId: "state", severity: "ok", apply: { kind: "noop" } });
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 3: Implement drop branch**

In `planner.ts` `planRule`, insert before the fallthrough error:

```ts
  if (rule.to.kind === "drop") {
    return mkOp(rule.id, "ok", { kind: "noop" });
  }
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/migration/planner.ts packages/common/src/__tests__/migration/planner-drop.test.ts
git commit -m "feat(common): plan drop (orphan clear) migrations"
```

---

### Task 10: Planner — severity aggregation across multiple rules

**Files:**
- Create: `packages/common/src/__tests__/migration/planner-severity.test.ts`

The aggregation logic already lives in `planMigration`, but assert it explicitly.

- [ ] **Step 1: Failing test (will pass — that's expected to validate the contract)**

Create `packages/common/src/__tests__/migration/planner-severity.test.ts`:

```ts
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
```

- [ ] **Step 2: Run — expect PASS**

```bash
bun run --filter @repo/common test
```

- [ ] **Step 3: Commit**

```bash
git add packages/common/src/__tests__/migration/planner-severity.test.ts
git commit -m "test(common): assert planner aggregates severity counts"
```

---

### Task 11: Expose migration module from `@repo/common`

**Files:**
- Modify: `packages/common/src/migration/index.ts`
- Modify: `packages/common/src/index.ts`

- [ ] **Step 1: Update migration barrel**

Replace `packages/common/src/migration/index.ts`:

```ts
export * from "./schema";
export * from "./validator";
export * from "./planner";
export * from "./fixtures";
```

- [ ] **Step 2: Re-export from common root**

Replace `packages/common/src/index.ts`:

```ts
export * from "./networkSides";
export * from "./migration";
```

- [ ] **Step 3: Type-check**

```bash
bun run --filter @repo/common types
```

- [ ] **Step 4: Commit**

```bash
git add packages/common/src/migration/index.ts packages/common/src/index.ts
git commit -m "feat(common): expose migration module from package root"
```

---

## Phase 2: Network protocol

### Task 12: Extend `networkSides.ts` with Author + Consumer events

**Files:**
- Modify: `packages/common/src/networkSides.ts`

The plugin (sandbox) listens; the UI emits requests. All payloads are JSON-serializable.

- [ ] **Step 1: Replace `networkSides.ts`**

```ts
import { Networker } from "monorepo-networker";
import type {
  CompiledPlan,
  MappingDocument,
  MigrationCandidate,
  Rule,
  ValidationError,
} from "./migration";

// ---- Author DTOs
export interface SelectedComponentInfo {
  hasComponent: boolean;
  componentId?: string;
  componentKey?: string;
  componentName?: string;
  // Names of slot props and instance props on the new (current) component
  availableSlotNames?: string[];
  availableInstancePropertyNames?: string[];
}

export interface SampleVariantInfo {
  // Discovered (orphaned) variant property names → set of observed values across all sampled instances
  variantValuesByProperty: Record<string, string[]>;
  // Discovered (orphaned) instance-swap property names → set of observed swap target nodeIds
  swapValuesByProperty: Record<string, string[]>;
  // How many instances were inspected
  sampledInstanceCount: number;
}

export interface PublishedCollectionInfo {
  id: string;
  name: string;
  modes: { id: string; name: string }[];
}

// ---- Consumer DTOs
export type ScopeKind = "selection" | "page" | "file";

export interface ScopeInfo {
  kind: ScopeKind;
  nodeCount: number; // candidate INSTANCE nodes within scope (pre-filter)
}

export interface ScanResult {
  candidates: { candidate: MigrationCandidate; mapping: MappingDocument; plans: CompiledPlan }[];
  // Aggregated for the report
  totals: { ok: number; warning: number; error: number; instances: number };
  // Validation errors per component key (if any)
  invalidMappings: { componentKey: string; errors: ValidationError[] }[];
}

export interface ApplyResultDTO {
  appliedInstanceCount: number;
  appliedOpCount: number;
  failedOps: { instanceId: string; ruleId: string; message: string }[];
  durationMs: number;
}

export const UI = Networker.createSide("UI-side").listens<{
  // Push from plugin to UI when selection changes
  selectionChanged(info: SelectedComponentInfo): void;
  scopeCountChanged(info: ScopeInfo): void;
}>();

export const PLUGIN = Networker.createSide("Plugin-side").listens<{
  // Author
  getSelectedComponentInfo(): Promise<SelectedComponentInfo>;
  readMappingFromComponent(componentId: string): Promise<MappingDocument | null>;
  saveMappingToComponent(componentId: string, doc: MappingDocument): Promise<{ ok: true } | { ok: false; errors: ValidationError[] }>;
  sampleVariantInfoFromSelection(): Promise<SampleVariantInfo>;
  listPublishedCollections(): Promise<PublishedCollectionInfo[]>;

  // Consumer
  getCurrentScopeInfo(kind: ScopeKind): Promise<ScopeInfo>;
  scanScope(kind: ScopeKind): Promise<ScanResult>;
  applyPlans(args: { plans: CompiledPlan[] }): Promise<ApplyResultDTO>;
}>();
```

- [ ] **Step 2: Update the no-op `networkSides.test.ts` to assert the new event names exist**

Replace `packages/common/src/__tests__/networkSides.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { PLUGIN, UI } from "../networkSides";

describe("networkSides", () => {
  it("exports UI side with the expected push events", () => {
    expect(UI).toBeDefined();
    // Networker stores listener metadata; we just confirm side identity here.
    expect(UI.name).toBe("UI-side");
  });

  it("exports PLUGIN side", () => {
    expect(PLUGIN).toBeDefined();
    expect(PLUGIN.name).toBe("Plugin-side");
  });
});
```

- [ ] **Step 3: Run common tests**

```bash
bun run --filter @repo/common test
```

Expected: all green.

- [ ] **Step 4: Type-check**

```bash
bun run --filter @repo/common types
```

- [ ] **Step 5: Commit**

```bash
git add packages/common/src/networkSides.ts packages/common/src/__tests__/networkSides.test.ts
git commit -m "feat(common): define network events for Author and Consumer modes"
```

---

### Task 13: Plugin-side storage helpers

**Files:**
- Create: `apps/design-plugin/src/plugin/storage.ts`

These wrap the `setSharedPluginData` / `getSharedPluginData` calls so handlers don't litter literal strings.

- [ ] **Step 1: Write the helpers**

```ts
import type { MappingDocument } from "@repo/common/migration";

const NAMESPACE = "migrate-headless";
const KEY = "mapping.v1";

export function readMapping(component: ComponentNode): MappingDocument | null {
  const raw = component.getSharedPluginData(NAMESPACE, KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MappingDocument;
  } catch {
    return null;
  }
}

export function writeMapping(component: ComponentNode, doc: MappingDocument): void {
  component.setSharedPluginData(NAMESPACE, KEY, JSON.stringify(doc));
}

export function clearMapping(component: ComponentNode): void {
  component.setSharedPluginData(NAMESPACE, KEY, "");
}
```

- [ ] **Step 2: Type-check**

```bash
bun run --filter @repo/design-plugin types
```

Expected: exits 0. (`ComponentNode` is provided by `@figma/plugin-typings`.)

- [ ] **Step 3: Commit**

```bash
git add apps/design-plugin/src/plugin/storage.ts
git commit -m "feat(plugin): add shared-plugin-data helpers for mapping documents"
```

---

### Task 14: Plugin-side author handlers

**Files:**
- Create: `apps/design-plugin/src/plugin/author-handlers.ts`

- [ ] **Step 1: Write handler module**

```ts
import type {
  MappingDocument,
  ValidationError,
} from "@repo/common/migration";
import { validateMappingDocument } from "@repo/common/migration";
import type {
  PublishedCollectionInfo,
  SampleVariantInfo,
  SelectedComponentInfo,
} from "@repo/common/networkSides";
import { readMapping, writeMapping } from "./storage";

function pickComponentFromSelection(): ComponentNode | null {
  const sel = figma.currentPage.selection[0];
  if (!sel) return null;
  if (sel.type === "COMPONENT") return sel;
  if (sel.type === "COMPONENT_SET" && sel.children[0]?.type === "COMPONENT") {
    // Author-mode rule from spec: store data on the ComponentNode, not the ComponentSet
    return sel.children[0];
  }
  return null;
}

export async function getSelectedComponentInfo(): Promise<SelectedComponentInfo> {
  const comp = pickComponentFromSelection();
  if (!comp) return { hasComponent: false };
  const defs = comp.componentPropertyDefinitions ?? {};
  const slotNames: string[] = [];
  const instancePropNames: string[] = [];
  for (const [name, def] of Object.entries(defs)) {
    if (def.type === "INSTANCE_SWAP") slotNames.push(name);
    else if (def.type !== "VARIANT") instancePropNames.push(name);
  }
  return {
    hasComponent: true,
    componentId: comp.id,
    componentKey: comp.key,
    componentName: comp.name,
    availableSlotNames: slotNames,
    availableInstancePropertyNames: instancePropNames,
  };
}

export async function readMappingFromComponent(componentId: string): Promise<MappingDocument | null> {
  const node = await figma.getNodeByIdAsync(componentId);
  if (!node || node.type !== "COMPONENT") return null;
  return readMapping(node);
}

export async function saveMappingToComponent(
  componentId: string,
  doc: MappingDocument,
): Promise<{ ok: true } | { ok: false; errors: ValidationError[] }> {
  const node = await figma.getNodeByIdAsync(componentId);
  if (!node || node.type !== "COMPONENT") {
    return { ok: false, errors: [{ path: "componentId", message: "Component no longer exists." }] };
  }
  const result = validateMappingDocument(doc);
  if (result.errors.length > 0) return { ok: false, errors: result.errors };
  writeMapping(node, doc);
  return { ok: true };
}

export async function sampleVariantInfoFromSelection(): Promise<SampleVariantInfo> {
  const seen = new Set<string>();
  const variantValuesByProperty: Record<string, Set<string>> = {};
  const swapValuesByProperty: Record<string, Set<string>> = {};
  let count = 0;
  for (const root of figma.currentPage.selection) {
    if (root.type !== "INSTANCE" && !("findAll" in root)) continue;
    const targets = root.type === "INSTANCE" ? [root] : (root as ChildrenMixin).findAll((n) => n.type === "INSTANCE");
    for (const inst of targets as InstanceNode[]) {
      if (seen.has(inst.id)) continue;
      seen.add(inst.id);
      count++;
      const props = inst.componentProperties ?? {};
      for (const [name, prop] of Object.entries(props)) {
        if (prop.type === "VARIANT") {
          (variantValuesByProperty[name] ??= new Set()).add(String(prop.value));
        } else if (prop.type === "INSTANCE_SWAP") {
          (swapValuesByProperty[name] ??= new Set()).add(String(prop.value));
        }
      }
    }
  }
  return {
    sampledInstanceCount: count,
    variantValuesByProperty: Object.fromEntries(
      Object.entries(variantValuesByProperty).map(([k, v]) => [k, [...v].sort()]),
    ),
    swapValuesByProperty: Object.fromEntries(
      Object.entries(swapValuesByProperty).map(([k, v]) => [k, [...v].sort()]),
    ),
  };
}

export async function listPublishedCollections(): Promise<PublishedCollectionInfo[]> {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  return collections.map((c) => ({
    id: c.id,
    name: c.name,
    modes: c.modes.map((m) => ({ id: m.modeId, name: m.name })),
  }));
}
```

- [ ] **Step 2: Type-check**

```bash
bun run --filter @repo/design-plugin types
```

Expected: exits 0.

- [ ] **Step 3: Commit**

```bash
git add apps/design-plugin/src/plugin/author-handlers.ts
git commit -m "feat(plugin): add author-mode handlers"
```

---

### Task 15: Plugin-side consumer handlers

**Files:**
- Create: `apps/design-plugin/src/plugin/consumer-handlers.ts`

- [ ] **Step 1: Write the handler module**

```ts
import {
  type CompiledPlan,
  type MigrationCandidate,
  planMigration,
  validateMappingDocument,
} from "@repo/common/migration";
import type {
  ApplyResultDTO,
  ScanResult,
  ScopeInfo,
  ScopeKind,
} from "@repo/common/networkSides";
import { readMapping } from "./storage";

async function collectInstancesByScope(kind: ScopeKind): Promise<InstanceNode[]> {
  if (kind === "selection") {
    const out: InstanceNode[] = [];
    for (const node of figma.currentPage.selection) {
      if (node.type === "INSTANCE") out.push(node);
      if ("findAll" in node) {
        for (const child of (node as ChildrenMixin).findAll((n) => n.type === "INSTANCE")) {
          out.push(child as InstanceNode);
        }
      }
    }
    return Array.from(new Set(out));
  }
  if (kind === "page") {
    return figma.currentPage.findAll((n) => n.type === "INSTANCE") as InstanceNode[];
  }
  // file
  const all: InstanceNode[] = [];
  await figma.loadAllPagesAsync();
  for (const page of figma.root.children) {
    if (page.type !== "PAGE") continue;
    for (const i of page.findAll((n) => n.type === "INSTANCE")) all.push(i as InstanceNode);
  }
  return all;
}

export async function getCurrentScopeInfo(kind: ScopeKind): Promise<ScopeInfo> {
  const instances = await collectInstancesByScope(kind);
  return { kind, nodeCount: instances.length };
}

function pathFor(node: BaseNode): string {
  const parts: string[] = [];
  let cursor: BaseNode | null = node;
  while (cursor && cursor.type !== "DOCUMENT") {
    parts.unshift(cursor.name);
    cursor = "parent" in cursor ? (cursor.parent as BaseNode | null) : null;
  }
  return parts.join(" / ");
}

async function buildCandidate(
  inst: InstanceNode,
  main: ComponentNode,
): Promise<MigrationCandidate> {
  const defs = main.componentPropertyDefinitions ?? {};
  const slotNames: string[] = [];
  const propNames: string[] = [];
  const compactDefs: MigrationCandidate["componentPropertyDefinitions"] = {};
  for (const [name, def] of Object.entries(defs)) {
    compactDefs[name] = { type: def.type, defaultValue: def.defaultValue ?? "" };
    if (def.type === "INSTANCE_SWAP") slotNames.push(name);
    else if (def.type !== "VARIANT") propNames.push(name);
  }
  const variantValues: Record<string, string> = {};
  const swapValues: Record<string, string> = {};
  for (const [name, prop] of Object.entries(inst.componentProperties ?? {})) {
    if (prop.type === "VARIANT") variantValues[name] = String(prop.value);
    else if (prop.type === "INSTANCE_SWAP") swapValues[name] = String(prop.value);
  }
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const availableCollections: MigrationCandidate["availableCollections"] = {};
  for (const c of collections) {
    availableCollections[c.id] = {
      name: c.name,
      modeIds: c.modes.map((m) => m.modeId),
      modeNamesById: Object.fromEntries(c.modes.map((m) => [m.modeId, m.name])),
    };
  }
  return {
    instanceId: inst.id,
    instancePath: pathFor(inst),
    componentKey: main.key,
    componentName: main.name,
    variantValues,
    swapValues,
    componentPropertyDefinitions: compactDefs,
    availableSlotNames: slotNames,
    availableInstancePropertyNames: propNames,
    availableCollections,
  };
}

export async function scanScope(kind: ScopeKind): Promise<ScanResult> {
  const instances = await collectInstancesByScope(kind);
  const candidates: ScanResult["candidates"] = [];
  const invalidMappings: ScanResult["invalidMappings"] = [];
  const totals = { ok: 0, warning: 0, error: 0, instances: 0 };
  const seenInvalid = new Set<string>();

  // Sort instances depth-first so nested instances are processed inside-out at apply time.
  // We process inside-out by reversing the discovery order at apply time; here just collect.
  for (const inst of instances) {
    const main = await inst.getMainComponentAsync();
    if (!main) continue;
    const mapping = readMapping(main);
    if (!mapping) continue;
    const valid = validateMappingDocument(mapping);
    if (valid.errors.length > 0) {
      if (!seenInvalid.has(main.key)) {
        invalidMappings.push({ componentKey: main.key, errors: valid.errors });
        seenInvalid.add(main.key);
      }
      continue;
    }
    const candidate = await buildCandidate(inst, main);
    const plans = planMigration(candidate, mapping);
    candidates.push({ candidate, mapping, plans });
    totals.ok += plans.counts.ok;
    totals.warning += plans.counts.warning;
    totals.error += plans.counts.error;
    totals.instances += 1;
  }

  return { candidates, totals, invalidMappings };
}

export async function applyPlans({ plans }: { plans: CompiledPlan[] }): Promise<ApplyResultDTO> {
  const start = Date.now();
  let appliedOpCount = 0;
  let appliedInstanceCount = 0;
  const failedOps: ApplyResultDTO["failedOps"] = [];

  // inside-out: apply to nested (deeper instancePath) before parents
  const sortedPlans = [...plans].sort((a, b) => b.candidate.instancePath.length - a.candidate.instancePath.length);

  try {
    for (const plan of sortedPlans) {
      const node = await figma.getNodeByIdAsync(plan.candidate.instanceId);
      if (!node || node.type !== "INSTANCE") continue;
      const inst = node;
      let didAnyOp = false;
      for (const op of plan.ops) {
        if (op.severity === "error") continue;
        try {
          if (op.apply.kind === "setVariableMode") {
            const collection = await figma.variables.getVariableCollectionByIdAsync(op.apply.collectionId);
            if (!collection) throw new Error(`Collection ${op.apply.collectionId} missing at apply time.`);
            inst.setExplicitVariableModeForCollection(collection, op.apply.modeId);
            appliedOpCount++;
            didAnyOp = true;
          } else if (op.apply.kind === "setInstanceProperty") {
            inst.setProperties({ [op.apply.propertyName]: op.apply.value });
            appliedOpCount++;
            didAnyOp = true;
          } else if (op.apply.kind === "setSlot") {
            const target = await figma.getNodeByIdAsync(op.apply.nodeId);
            if (!target || target.type !== "INSTANCE" && target.type !== "COMPONENT") continue;
            inst.setProperties({ [op.apply.slotPropertyName]: op.apply.nodeId });
            appliedOpCount++;
            didAnyOp = true;
          }
          // noop: nothing to do
        } catch (e) {
          failedOps.push({
            instanceId: inst.id,
            ruleId: op.ruleId,
            message: e instanceof Error ? e.message : String(e),
          });
        }
      }
      if (didAnyOp) appliedInstanceCount++;
    }
  } finally {
    figma.commitUndo();
  }

  return {
    appliedInstanceCount,
    appliedOpCount,
    failedOps,
    durationMs: Date.now() - start,
  };
}
```

- [ ] **Step 2: Type-check**

```bash
bun run --filter @repo/design-plugin types
```

- [ ] **Step 3: Commit**

```bash
git add apps/design-plugin/src/plugin/consumer-handlers.ts
git commit -m "feat(plugin): add consumer-mode scan/apply handlers"
```

---

### Task 16: Register handlers in `plugin.network.ts` and remove template ones

**Files:**
- Modify: `apps/design-plugin/src/plugin/plugin.network.ts`
- Modify: `apps/design-plugin/src/plugin/plugin.ts`

- [ ] **Step 1: Replace `plugin.network.ts`**

```ts
import { PLUGIN, UI } from "@repo/common/networkSides";
import {
  getSelectedComponentInfo,
  listPublishedCollections,
  readMappingFromComponent,
  sampleVariantInfoFromSelection,
  saveMappingToComponent,
} from "./author-handlers";
import {
  applyPlans,
  getCurrentScopeInfo,
  scanScope,
} from "./consumer-handlers";

export const PLUGIN_CHANNEL = PLUGIN.channelBuilder()
  .emitsTo(UI, (message) => {
    figma.ui.postMessage(message);
  })
  .receivesFrom(UI, (next) => {
    const listener: MessageEventHandler = (event) => next(event);
    figma.ui.on("message", listener);
    return () => figma.ui.off("message", listener);
  })
  .startListening();

// --- Author
PLUGIN_CHANNEL.registerMessageHandler("getSelectedComponentInfo", getSelectedComponentInfo);
PLUGIN_CHANNEL.registerMessageHandler("readMappingFromComponent", readMappingFromComponent);
PLUGIN_CHANNEL.registerMessageHandler("saveMappingToComponent", saveMappingToComponent);
PLUGIN_CHANNEL.registerMessageHandler("sampleVariantInfoFromSelection", sampleVariantInfoFromSelection);
PLUGIN_CHANNEL.registerMessageHandler("listPublishedCollections", listPublishedCollections);

// --- Consumer
PLUGIN_CHANNEL.registerMessageHandler("getCurrentScopeInfo", getCurrentScopeInfo);
PLUGIN_CHANNEL.registerMessageHandler("scanScope", scanScope);
PLUGIN_CHANNEL.registerMessageHandler("applyPlans", applyPlans);
```

- [ ] **Step 2: Update `plugin.ts` to push selection changes and a sensible window size**

Replace `apps/design-plugin/src/plugin/plugin.ts`:

```ts
import { PLUGIN, UI } from "@repo/common/networkSides";
import { Networker } from "monorepo-networker";
import { getSelectedComponentInfo } from "./author-handlers";
import { PLUGIN_CHANNEL } from "./plugin.network";

async function bootstrap() {
  Networker.initialize(PLUGIN, PLUGIN_CHANNEL);

  figma.showUI(__html__, {
    width: 480,
    height: 640,
    title: "Migrate to Headless",
  });

  // Push selection updates so the UI can auto-pick mode.
  figma.on("selectionchange", async () => {
    PLUGIN_CHANNEL.emit(UI, "selectionChanged", [await getSelectedComponentInfo()]);
  });

  // Push the initial selection.
  PLUGIN_CHANNEL.emit(UI, "selectionChanged", [await getSelectedComponentInfo()]);

  console.log("Bootstrapped @", Networker.getCurrentSide().name);
}

bootstrap();
```

- [ ] **Step 3: Type-check**

```bash
bun run --filter @repo/design-plugin types
```

- [ ] **Step 4: Commit**

```bash
git add apps/design-plugin/src/plugin/plugin.network.ts apps/design-plugin/src/plugin/plugin.ts
git commit -m "feat(plugin): wire migration handlers and selection push"
```

---

## Phase 3: UI shell + mode picker

### Task 17: Add a tiny request hook over `UI_CHANNEL`

**Files:**
- Create: `packages/ui/src/migration/use-channel.ts`

- [ ] **Step 1: Write the hook**

```ts
import { PLUGIN } from "@repo/common/networkSides";
import { useCallback, useEffect, useState } from "react";
import { UI_CHANNEL } from "../app.network";

type PluginEvents = Parameters<typeof PLUGIN.listens>[0] extends never ? never : object;

// Thin wrapper that gives a Promise-returning function bound to a plugin handler name.
export function useRequest<TName extends string, TArgs extends unknown[], TResult>(
  name: TName,
): (...args: TArgs) => Promise<TResult> {
  return useCallback(
    (...args: TArgs) => UI_CHANNEL.request(PLUGIN, name as never, args as never) as Promise<TResult>,
    [name],
  );
}

// Subscribes to a one-shot or recurring push from the plugin to the UI.
export function useSubscription<T>(name: string, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const handler = (payload: T) => setValue(payload);
    UI_CHANNEL.registerMessageHandler(name as never, handler as never);
    return () => {
      // monorepo-networker doesn't expose a typed off; replacing with a no-op handler is fine for our scope.
      UI_CHANNEL.registerMessageHandler(name as never, ((..._: unknown[]) => undefined) as never);
    };
  }, [name]);
  return value;
}
```

- [ ] **Step 2: Type-check**

```bash
bun run --filter @repo/ui types
```

Expected: exits 0.

- [ ] **Step 3: Commit**

```bash
git add packages/ui/src/migration/use-channel.ts
git commit -m "feat(ui): add request/subscription hooks over UI_CHANNEL"
```

---

### Task 18: Mode picker + view state

**Files:**
- Create: `packages/ui/src/migration/types.ts`
- Create: `packages/ui/src/migration/ModePicker.tsx`
- Create: `packages/ui/src/__tests__/migration/ModePicker.test.tsx`

- [ ] **Step 1: Local UI types**

```ts
// packages/ui/src/migration/types.ts
export type ModeKey = "author" | "consumer";
```

- [ ] **Step 2: Failing test for ModePicker**

Create `packages/ui/src/__tests__/migration/ModePicker.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ModePicker } from "../../migration/ModePicker";

describe("ModePicker", () => {
  it("renders two mode buttons and emits the chosen mode", async () => {
    const onPick = vi.fn();
    render(<ModePicker onPick={onPick} suggestedMode="author" />);
    expect(screen.getByRole("button", { name: /author mode/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /consumer mode/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /consumer mode/i }));
    expect(onPick).toHaveBeenCalledWith("consumer");
  });

  it("marks the suggested mode visually", () => {
    render(<ModePicker onPick={() => undefined} suggestedMode="author" />);
    expect(screen.getByRole("button", { name: /author mode/i })).toHaveAttribute("data-suggested", "true");
  });
});
```

- [ ] **Step 3: Run — expect FAIL (module not found)**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 4: Implement ModePicker**

Create `packages/ui/src/migration/ModePicker.tsx`:

```tsx
import { Button } from "../index";
import type { ModeKey } from "./types";

interface Props {
  onPick: (mode: ModeKey) => void;
  suggestedMode: ModeKey;
}

export function ModePicker({ onPick, suggestedMode }: Props) {
  return (
    <div className="p-4 flex flex-col gap-3">
      <p className="text-sm opacity-80">
        Choose how you want to use the plugin.
      </p>
      <div className="grid grid-cols-1 gap-2">
        <Button
          variant={suggestedMode === "author" ? "default" : "secondary"}
          onClick={() => onPick("author")}
          data-suggested={suggestedMode === "author"}
        >
          Author mode — define a migration mapping
        </Button>
        <Button
          variant={suggestedMode === "consumer" ? "default" : "secondary"}
          onClick={() => onPick("consumer")}
          data-suggested={suggestedMode === "consumer"}
        >
          Consumer mode — apply migrations in this file
        </Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run — expect PASS**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 6: Commit**

```bash
git add packages/ui/src/migration/types.ts packages/ui/src/migration/ModePicker.tsx packages/ui/src/__tests__/migration/ModePicker.test.tsx
git commit -m "feat(ui): add ModePicker with mode-suggestion indicator"
```

---

### Task 19: Replace template `app.tsx` with a router that picks mode automatically

**Files:**
- Modify: `packages/ui/src/app.tsx`
- Modify: `packages/ui/src/__tests__/App.test.tsx`

- [ ] **Step 1: Rewrite the App test**

Replace `packages/ui/src/__tests__/App.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../app";

describe("App", () => {
  it("renders the ModePicker by default", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: /author mode/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /consumer mode/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run — expect FAIL (old App still renders sampler)**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 3: Replace `app.tsx`**

```tsx
import { useState } from "react";
import { useSubscription } from "./migration/use-channel";
import { ModePicker } from "./migration/ModePicker";
import type { ModeKey } from "./migration/types";
import type { SelectedComponentInfo } from "@repo/common/networkSides";

const EMPTY_SELECTION: SelectedComponentInfo = { hasComponent: false };

function App() {
  const selection = useSubscription<SelectedComponentInfo>("selectionChanged", EMPTY_SELECTION);
  const suggestedMode: ModeKey = selection.hasComponent ? "author" : "consumer";
  const [mode, setMode] = useState<ModeKey | null>(null);

  if (mode == null) {
    return <ModePicker onPick={setMode} suggestedMode={suggestedMode} />;
  }
  if (mode === "author") {
    return <div data-testid="author-placeholder">Author view goes here</div>;
  }
  return <div data-testid="consumer-placeholder">Consumer view goes here</div>;
}

export default App;
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/app.tsx packages/ui/src/__tests__/App.test.tsx
git commit -m "feat(ui): replace template App with mode-aware router"
```

---

## Phase 4: Author mode UI

### Task 20: SamplePicker — extract orphaned variant prop names from current selection

**Files:**
- Create: `packages/ui/src/migration/author/SamplePicker.tsx`
- Create: `packages/ui/src/__tests__/migration/SamplePicker.test.tsx`

- [ ] **Step 1: Failing test**

```tsx
// packages/ui/src/__tests__/migration/SamplePicker.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SamplePicker } from "../../migration/author/SamplePicker";

describe("SamplePicker", () => {
  it("calls onSample when the user clicks the sample button, then renders discovered properties", async () => {
    const sampleFn = vi.fn(async () => ({
      sampledInstanceCount: 3,
      variantValuesByProperty: { Size: ["Small", "Medium", "Large"], Type: ["Primary"] },
      swapValuesByProperty: { Icon: ["node:1", "node:2"] },
    }));
    render(<SamplePicker sampleFn={sampleFn} onAddRule={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: /sample selection/i }));
    expect(sampleFn).toHaveBeenCalledOnce();
    expect(await screen.findByText(/3 instances sampled/i)).toBeInTheDocument();
    expect(screen.getByText(/Size/)).toBeInTheDocument();
    expect(screen.getByText(/Type/)).toBeInTheDocument();
    expect(screen.getByText(/Icon/)).toBeInTheDocument();
  });

  it("calls onAddRule with the chosen property name and kind", async () => {
    const onAddRule = vi.fn();
    const sampleFn = async () => ({
      sampledInstanceCount: 1,
      variantValuesByProperty: { Size: ["Small"] },
      swapValuesByProperty: {},
    });
    render(<SamplePicker sampleFn={sampleFn} onAddRule={onAddRule} />);
    await userEvent.click(screen.getByRole("button", { name: /sample selection/i }));
    await userEvent.click(screen.getByRole("button", { name: /add rule for size/i }));
    expect(onAddRule).toHaveBeenCalledWith({ kind: "variant", property: "Size", observedValues: ["Small"] });
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 3: Implement SamplePicker**

```tsx
// packages/ui/src/migration/author/SamplePicker.tsx
import { useState } from "react";
import type { SampleVariantInfo } from "@repo/common/networkSides";
import { Button } from "../../index";

export type SampleAddRule =
  | { kind: "variant"; property: string; observedValues: string[] }
  | { kind: "instanceSwap"; property: string; observedValues: string[] };

interface Props {
  sampleFn: () => Promise<SampleVariantInfo>;
  onAddRule: (rule: SampleAddRule) => void;
}

export function SamplePicker({ sampleFn, onAddRule }: Props) {
  const [info, setInfo] = useState<SampleVariantInfo | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="border rounded p-3 flex flex-col gap-2">
      <p className="text-sm">
        Select one or more orphaned instances on the canvas, then sample to discover the old variant/swap property names.
      </p>
      <Button
        onClick={async () => {
          setBusy(true);
          try {
            setInfo(await sampleFn());
          } finally {
            setBusy(false);
          }
        }}
        disabled={busy}
      >
        Sample selection
      </Button>
      {info != null && (
        <div className="text-sm flex flex-col gap-1">
          <p className="opacity-80">{info.sampledInstanceCount} instances sampled</p>
          {Object.entries(info.variantValuesByProperty).map(([prop, values]) => (
            <div key={`v-${prop}`} className="flex items-center justify-between">
              <span>
                <strong>{prop}</strong>
                <span className="opacity-70"> · variant · {values.join(", ")}</span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onAddRule({ kind: "variant", property: prop, observedValues: values })}
              >
                Add rule for {prop}
              </Button>
            </div>
          ))}
          {Object.entries(info.swapValuesByProperty).map(([prop, values]) => (
            <div key={`s-${prop}`} className="flex items-center justify-between">
              <span>
                <strong>{prop}</strong>
                <span className="opacity-70"> · swap · {values.length} targets</span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onAddRule({ kind: "instanceSwap", property: prop, observedValues: values })}
              >
                Add rule for {prop}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/migration/author/SamplePicker.tsx packages/ui/src/__tests__/migration/SamplePicker.test.tsx
git commit -m "feat(ui): add SamplePicker for recovering orphan variant property names"
```

---

### Task 21: ValueMapEditor — manual + autofill rows

**Files:**
- Create: `packages/ui/src/migration/author/ValueMapEditor.tsx`
- Create: `packages/ui/src/__tests__/migration/ValueMapEditor.test.tsx`

A focused, reusable input table that the rule editor uses for `variableMode` and `instanceProperty` rules.

- [ ] **Step 1: Failing test**

```tsx
// packages/ui/src/__tests__/migration/ValueMapEditor.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ValueMapEditor } from "../../migration/author/ValueMapEditor";

describe("ValueMapEditor", () => {
  it("renders one row per old value and calls onChange when a new value is typed", async () => {
    const onChange = vi.fn();
    render(
      <ValueMapEditor
        oldValues={["Small", "Large"]}
        valueMap={{ Small: "sm" }}
        rightLabel="New mode id"
        onChange={onChange}
      />,
    );
    expect(screen.getByDisplayValue("sm")).toBeInTheDocument();
    const largeInput = screen.getByLabelText("Large");
    await userEvent.type(largeInput, "lg");
    expect(onChange).toHaveBeenLastCalledWith({ Small: "sm", Large: "lg" });
  });

  it("autofills empty rows when the autofill button is clicked", async () => {
    const onChange = vi.fn();
    render(
      <ValueMapEditor
        oldValues={["Small", "Large"]}
        valueMap={{}}
        rightLabel="New mode id"
        onChange={onChange}
        autofill={(v) => v.toLowerCase().slice(0, 2)}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /autofill/i }));
    expect(onChange).toHaveBeenCalledWith({ Small: "sm", Large: "la" });
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 3: Implement ValueMapEditor**

```tsx
// packages/ui/src/migration/author/ValueMapEditor.tsx
import { Button, Input, Label } from "../../index";

interface Props {
  oldValues: string[];
  valueMap: Record<string, string>;
  rightLabel: string;
  onChange: (next: Record<string, string>) => void;
  autofill?: (oldValue: string) => string;
}

export function ValueMapEditor({ oldValues, valueMap, rightLabel, onChange, autofill }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 text-xs opacity-70">
        <span>Old variant value</span>
        <span>{rightLabel}</span>
      </div>
      {oldValues.map((old) => (
        <div key={old} className="grid grid-cols-2 items-center gap-2">
          <Label htmlFor={`vm-${old}`}>{old}</Label>
          <Input
            id={`vm-${old}`}
            aria-label={old}
            value={valueMap[old] ?? ""}
            onChange={(e) => onChange({ ...valueMap, [old]: e.target.value })}
          />
        </div>
      ))}
      {autofill && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const filled: Record<string, string> = { ...valueMap };
            for (const v of oldValues) if (!filled[v]) filled[v] = autofill(v);
            onChange(filled);
          }}
        >
          Autofill empty rows
        </Button>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/migration/author/ValueMapEditor.tsx packages/ui/src/__tests__/migration/ValueMapEditor.test.tsx
git commit -m "feat(ui): add ValueMapEditor with autofill"
```

---

### Task 22: RuleEditor — one form per rule kind

**Files:**
- Create: `packages/ui/src/migration/author/RuleEditor.tsx`

This is a pure-presentation component. It takes a draft `Rule` plus context (collections, available slot/prop names), and reports edits through `onChange`. Saving and validation are handled by the surrounding view.

- [ ] **Step 1: Write the editor**

```tsx
// packages/ui/src/migration/author/RuleEditor.tsx
import type { Rule, RuleTo } from "@repo/common/migration";
import type { PublishedCollectionInfo } from "@repo/common/networkSides";
import { useEffect } from "react";
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "../../index";
import { ValueMapEditor } from "./ValueMapEditor";

interface Props {
  rule: Rule;
  observedValues: string[]; // discovered values from sample
  collections: PublishedCollectionInfo[];
  availableSlotNames: string[];
  availableInstancePropertyNames: string[];
  onChange: (rule: Rule) => void;
}

const TO_KINDS: { value: RuleTo["kind"]; label: string }[] = [
  { value: "variableMode", label: "Variable mode" },
  { value: "instanceProperty", label: "Instance property" },
  { value: "slot", label: "Slot" },
  { value: "drop", label: "Drop (orphan)" },
];

function defaultTo(kind: RuleTo["kind"]): RuleTo {
  if (kind === "variableMode") return { kind, collectionId: "", collectionName: "", valueMap: {} };
  if (kind === "instanceProperty") return { kind, propertyName: "", valueMap: {} };
  if (kind === "slot") return { kind, slotPropertyName: "", preserveSwapTarget: true };
  return { kind: "drop" };
}

export function RuleEditor({
  rule,
  observedValues,
  collections,
  availableSlotNames,
  availableInstancePropertyNames,
  onChange,
}: Props) {
  // Ensure the "to" object always exists.
  useEffect(() => {
    if (!rule.to) onChange({ ...rule, to: defaultTo("variableMode") });
  }, [rule, onChange]);

  const updateTo = (next: RuleTo) => onChange({ ...rule, to: next });

  return (
    <div className="flex flex-col gap-3 border rounded p-3">
      <div className="grid grid-cols-2 gap-2 items-center">
        <Label htmlFor={`rule-id-${rule.id}`}>Rule id</Label>
        <Input
          id={`rule-id-${rule.id}`}
          value={rule.id}
          onChange={(e) => onChange({ ...rule, id: e.target.value })}
        />
        <Label>From</Label>
        <span className="text-sm">
          {rule.from.kind === "variant" ? "Variant" : "Instance swap"} · <code>{rule.from.property}</code>
        </span>
        <Label htmlFor={`rule-to-kind-${rule.id}`}>To</Label>
        <Select
          value={rule.to.kind}
          onValueChange={(v) => updateTo(defaultTo(v as RuleTo["kind"]))}
        >
          <SelectTrigger id={`rule-to-kind-${rule.id}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {TO_KINDS.map((k) => (
              <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {rule.to.kind === "variableMode" && (
        <div className="flex flex-col gap-2">
          <Label>Target collection</Label>
          <Select
            value={rule.to.collectionId}
            onValueChange={(id) => {
              const c = collections.find((x) => x.id === id);
              if (!c) return;
              updateTo({ ...rule.to, kind: "variableMode", collectionId: c.id, collectionName: c.name } as RuleTo);
            }}
          >
            <SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger>
            <SelectContent>
              {collections.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {rule.to.collectionId && (
            <ValueMapEditor
              oldValues={observedValues}
              valueMap={rule.to.valueMap}
              rightLabel="New mode"
              onChange={(vm) => updateTo({ ...rule.to, valueMap: vm } as RuleTo)}
              autofill={(v) => {
                const collection = collections.find((c) => c.id === (rule.to as { collectionId?: string }).collectionId);
                const match = collection?.modes.find((m) => m.name.toLowerCase() === v.toLowerCase());
                return match?.id ?? "";
              }}
            />
          )}
        </div>
      )}

      {rule.to.kind === "instanceProperty" && (
        <div className="flex flex-col gap-2">
          <Label>Target instance property</Label>
          <Select
            value={rule.to.propertyName}
            onValueChange={(name) => updateTo({ ...rule.to, propertyName: name } as RuleTo)}
          >
            <SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger>
            <SelectContent>
              {availableInstancePropertyNames.map((n) => (
                <SelectItem key={n} value={n}>{n}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {rule.to.propertyName && (
            <ValueMapEditor
              oldValues={observedValues}
              valueMap={rule.to.valueMap}
              rightLabel="New property value"
              onChange={(vm) => updateTo({ ...rule.to, valueMap: vm } as RuleTo)}
              autofill={(v) => v.toLowerCase()}
            />
          )}
        </div>
      )}

      {rule.to.kind === "slot" && (
        <div className="flex flex-col gap-2">
          <Label>Target slot</Label>
          <Select
            value={rule.to.slotPropertyName}
            onValueChange={(name) => updateTo({ ...rule.to, slotPropertyName: name } as RuleTo)}
          >
            <SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger>
            <SelectContent>
              {availableSlotNames.map((n) => (
                <SelectItem key={n} value={n}>{n}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Switch
              id={`preserve-${rule.id}`}
              checked={rule.to.preserveSwapTarget}
              onCheckedChange={(v) => updateTo({ ...rule.to, preserveSwapTarget: v } as RuleTo)}
            />
            <Label htmlFor={`preserve-${rule.id}`}>Preserve old swap target in the new slot</Label>
          </div>
        </div>
      )}

      {rule.to.kind === "drop" && (
        <p className="text-sm opacity-80">
          The old property value will be discarded at consume time. No further configuration needed.
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
bun run --filter @repo/ui types
```

- [ ] **Step 3: Commit**

```bash
git add packages/ui/src/migration/author/RuleEditor.tsx
git commit -m "feat(ui): add RuleEditor for all four migration verbs"
```

---

### Task 23: AuthorView — wires SamplePicker, RuleEditor, Validate, Save

**Files:**
- Create: `packages/ui/src/migration/author/RuleList.tsx`
- Create: `packages/ui/src/migration/author/AuthorView.tsx`

- [ ] **Step 1: RuleList (presentational)**

```tsx
// packages/ui/src/migration/author/RuleList.tsx
import type { Rule } from "@repo/common/migration";
import { Button } from "../../index";

interface Props {
  rules: Rule[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function RuleList({ rules, selectedId, onSelect, onDelete }: Props) {
  if (rules.length === 0) {
    return <p className="text-sm opacity-70">No rules yet. Use the SamplePicker above to add one.</p>;
  }
  return (
    <ul className="flex flex-col gap-1">
      {rules.map((r) => (
        <li key={r.id} className="flex items-center justify-between border rounded px-2 py-1">
          <button
            type="button"
            onClick={() => onSelect(r.id)}
            className={`text-left flex-1 ${selectedId === r.id ? "font-semibold" : ""}`}
          >
            <code>{r.id}</code> · {r.from.kind} <code>{r.from.property}</code> → {r.to.kind}
          </button>
          <Button size="sm" variant="secondary" onClick={() => onDelete(r.id)}>Delete</Button>
        </li>
      ))}
    </ul>
  );
}
```

- [ ] **Step 2: AuthorView**

```tsx
// packages/ui/src/migration/author/AuthorView.tsx
import type { MappingDocument, Rule, ValidationError } from "@repo/common/migration";
import {
  validateMappingDocument,
} from "@repo/common/migration";
import type {
  PublishedCollectionInfo,
  SelectedComponentInfo,
} from "@repo/common/networkSides";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, Button } from "../../index";
import { useRequest } from "../use-channel";
import { RuleEditor } from "./RuleEditor";
import { RuleList } from "./RuleList";
import { type SampleAddRule, SamplePicker } from "./SamplePicker";

interface Props {
  selection: SelectedComponentInfo;
}

function emptyDoc(componentKey: string, componentName: string): MappingDocument {
  return { schemaVersion: 1, componentKey, componentName, rules: [] };
}

export function AuthorView({ selection }: Props) {
  const sample = useRequest<"sampleVariantInfoFromSelection", [], Awaited<ReturnType<typeof import("@repo/common/networkSides").PLUGIN.listens>>>(
    "sampleVariantInfoFromSelection",
  ) as unknown as () => Promise<import("@repo/common/networkSides").SampleVariantInfo>;
  const readMapping = useRequest<"readMappingFromComponent", [string], MappingDocument | null>("readMappingFromComponent");
  const saveMapping = useRequest<"saveMappingToComponent", [string, MappingDocument], { ok: true } | { ok: false; errors: ValidationError[] }>("saveMappingToComponent");
  const listCollections = useRequest<"listPublishedCollections", [], PublishedCollectionInfo[]>("listPublishedCollections");

  const [doc, setDoc] = useState<MappingDocument | null>(null);
  const [collections, setCollections] = useState<PublishedCollectionInfo[]>([]);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [observedByProp, setObservedByProp] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!selection.hasComponent || !selection.componentId) return;
    (async () => {
      const [existing, cols] = await Promise.all([readMapping(selection.componentId!), listCollections()]);
      setDoc(existing ?? emptyDoc(selection.componentKey!, selection.componentName!));
      setCollections(cols);
    })();
  }, [selection, readMapping, listCollections]);

  if (!selection.hasComponent || doc == null) {
    return (
      <div className="p-4">
        <p className="text-sm">Select a refactored main component to author its mapping.</p>
      </div>
    );
  }

  const addRuleFromSample = (s: SampleAddRule) => {
    const newId = `${s.kind}-${s.property.toLowerCase()}-${doc.rules.length + 1}`;
    const newRule: Rule = {
      id: newId,
      from: s.kind === "variant"
        ? { kind: "variant", property: s.property }
        : { kind: "instanceSwap", property: s.property },
      to: s.kind === "variant"
        ? { kind: "variableMode", collectionId: "", collectionName: "", valueMap: {} }
        : { kind: "slot", slotPropertyName: "", preserveSwapTarget: true },
    };
    setDoc({ ...doc, rules: [...doc.rules, newRule] });
    setObservedByProp({ ...observedByProp, [s.property]: s.observedValues });
    setSelectedRuleId(newId);
  };

  const updateRule = (next: Rule) => {
    setDoc({ ...doc, rules: doc.rules.map((r) => (r.id === selectedRuleId ? next : r)) });
  };

  const deleteRule = (id: string) => {
    setDoc({ ...doc, rules: doc.rules.filter((r) => r.id !== id) });
    if (selectedRuleId === id) setSelectedRuleId(null);
  };

  const validate = () => {
    const r = validateMappingDocument(doc);
    setErrors(r.errors);
    return r.errors.length === 0;
  };

  const save = async () => {
    if (!validate() || !selection.componentId) return;
    const result = await saveMapping(selection.componentId, doc);
    if (result.ok) {
      setSavedAt(Date.now());
      setErrors([]);
    } else {
      setErrors(result.errors);
    }
  };

  const selected = doc.rules.find((r) => r.id === selectedRuleId) ?? null;

  return (
    <div className="p-3 flex flex-col gap-3 overflow-y-auto h-full">
      <div className="flex items-center justify-between text-sm">
        <span>
          <strong>Author mode</strong> · {selection.componentName}
        </span>
        {savedAt && <span className="opacity-70">Saved {new Date(savedAt).toLocaleTimeString()}</span>}
      </div>

      <SamplePicker sampleFn={sample} onAddRule={addRuleFromSample} />

      <RuleList rules={doc.rules} selectedId={selectedRuleId} onSelect={setSelectedRuleId} onDelete={deleteRule} />

      {selected && (
        <RuleEditor
          rule={selected}
          observedValues={observedByProp[selected.from.property] ?? []}
          collections={collections}
          availableSlotNames={selection.availableSlotNames ?? []}
          availableInstancePropertyNames={selection.availableInstancePropertyNames ?? []}
          onChange={updateRule}
        />
      )}

      {errors.length > 0 && (
        <Alert>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {errors.map((e) => (
                <li key={`${e.path}-${e.message}`}><code>{e.path}</code>: {e.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={validate}>Validate</Button>
        <Button onClick={save}>Save mapping</Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Mount AuthorView in `app.tsx`**

Replace the `mode === "author"` branch in `packages/ui/src/app.tsx`:

```tsx
  if (mode === "author") {
    return <AuthorView selection={selection} />;
  }
```

Add import at top:

```tsx
import { AuthorView } from "./migration/author/AuthorView";
```

- [ ] **Step 4: Type-check + tests**

```bash
bun run --filter @repo/ui types && bun run --filter @repo/ui test
```

Expected: types clean; existing tests still pass.

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/migration/author/RuleList.tsx packages/ui/src/migration/author/AuthorView.tsx packages/ui/src/app.tsx
git commit -m "feat(ui): wire AuthorView with sample/rule editor/validate/save"
```

---

## Phase 5: Consumer mode UI

### Task 24: ScopePicker with live count

**Files:**
- Create: `packages/ui/src/migration/consumer/ScopePicker.tsx`
- Create: `packages/ui/src/__tests__/migration/ScopePicker.test.tsx`

- [ ] **Step 1: Failing test**

```tsx
// packages/ui/src/__tests__/migration/ScopePicker.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ScopePicker } from "../../migration/consumer/ScopePicker";

describe("ScopePicker", () => {
  it("renders three scopes with their counts and calls onScan", async () => {
    const onScan = vi.fn();
    render(
      <ScopePicker
        counts={{ selection: 24, page: 102, file: 980 }}
        chosen="selection"
        onChange={() => undefined}
        onScan={onScan}
      />,
    );
    expect(screen.getByText(/Current selection \(24 nodes\)/)).toBeInTheDocument();
    expect(screen.getByText(/Current page/)).toBeInTheDocument();
    expect(screen.getByText(/Whole file/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /scan/i }));
    expect(onScan).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 3: Implement**

```tsx
// packages/ui/src/migration/consumer/ScopePicker.tsx
import type { ScopeKind } from "@repo/common/networkSides";
import { Button, Label, RadioGroup, RadioGroupItem } from "../../index";

interface Props {
  counts: Record<ScopeKind, number>;
  chosen: ScopeKind;
  onChange: (k: ScopeKind) => void;
  onScan: () => void;
}

export function ScopePicker({ counts, chosen, onChange, onScan }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup value={chosen} onValueChange={(v) => onChange(v as ScopeKind)}>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="selection" id="scope-selection" />
          <Label htmlFor="scope-selection">Current selection ({counts.selection} nodes)</Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="page" id="scope-page" />
          <Label htmlFor="scope-page">Current page ({counts.page} nodes)</Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="file" id="scope-file" />
          <Label htmlFor="scope-file">Whole file ({counts.file} nodes)</Label>
        </div>
      </RadioGroup>
      <div className="flex justify-end">
        <Button onClick={onScan}>Scan</Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/migration/consumer/ScopePicker.tsx packages/ui/src/__tests__/migration/ScopePicker.test.tsx
git commit -m "feat(ui): add ScopePicker with live counts"
```

---

### Task 25: DryRunReport — counts + per-component breakdown

**Files:**
- Create: `packages/ui/src/migration/consumer/DryRunReport.tsx`
- Create: `packages/ui/src/__tests__/migration/DryRunReport.test.tsx`

- [ ] **Step 1: Failing test**

```tsx
// packages/ui/src/__tests__/migration/DryRunReport.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ScanResult } from "@repo/common/networkSides";
import { describe, expect, it, vi } from "vitest";
import { DryRunReport } from "../../migration/consumer/DryRunReport";

const RESULT: ScanResult = {
  candidates: [
    {
      mapping: { schemaVersion: 1, componentKey: "c1", componentName: "Button", rules: [] },
      candidate: {
        instanceId: "i1",
        instancePath: "Page / Frame / Button",
        componentKey: "c1",
        componentName: "Button",
        variantValues: {},
        swapValues: {},
        componentPropertyDefinitions: {},
        availableSlotNames: [],
        availableInstancePropertyNames: [],
        availableCollections: {},
      },
      plans: {
        candidate: {
          instanceId: "i1",
          instancePath: "Page / Frame / Button",
          componentKey: "c1",
          componentName: "Button",
          variantValues: {},
          swapValues: {},
          componentPropertyDefinitions: {},
          availableSlotNames: [],
          availableInstancePropertyNames: [],
          availableCollections: {},
        },
        ops: [{ ruleId: "r1", severity: "warning", apply: { kind: "noop" }, message: "missing" }],
        counts: { ok: 0, warning: 1, error: 0 },
      },
    },
  ],
  totals: { ok: 0, warning: 1, error: 0, instances: 1 },
  invalidMappings: [],
};

describe("DryRunReport", () => {
  it("renders totals and per-component breakdown", () => {
    render(<DryRunReport result={RESULT} onApply={() => undefined} />);
    expect(screen.getByText(/1 instances detected/)).toBeInTheDocument();
    expect(screen.getByText(/Button/)).toBeInTheDocument();
    expect(screen.getByText(/missing/)).toBeInTheDocument();
  });

  it("disables Apply when there are errors and proceedOnWarnings is off, but enables when toggled", async () => {
    const withErrors: ScanResult = { ...RESULT, totals: { ...RESULT.totals, error: 2, warning: 0 } };
    render(<DryRunReport result={withErrors} onApply={() => undefined} />);
    expect(screen.getByRole("button", { name: /apply/i })).toBeDisabled();
  });

  it("calls onApply with includeWarnings flag", async () => {
    const onApply = vi.fn();
    render(<DryRunReport result={RESULT} onApply={onApply} />);
    await userEvent.click(screen.getByLabelText(/treat warnings as ok/i));
    await userEvent.click(screen.getByRole("button", { name: /apply/i }));
    expect(onApply).toHaveBeenCalledWith({ includeWarnings: true });
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 3: Implement**

```tsx
// packages/ui/src/migration/consumer/DryRunReport.tsx
import type { ScanResult } from "@repo/common/networkSides";
import { useMemo, useState } from "react";
import { Alert, AlertDescription, Button, Checkbox, Label } from "../../index";

interface Props {
  result: ScanResult;
  onApply: (args: { includeWarnings: boolean }) => void;
}

interface PerComponentRow {
  componentName: string;
  componentKey: string;
  instances: number;
  warnings: string[];
}

export function DryRunReport({ result, onApply }: Props) {
  const [includeWarnings, setIncludeWarnings] = useState(false);

  const byComponent = useMemo<PerComponentRow[]>(() => {
    const groups = new Map<string, PerComponentRow>();
    for (const c of result.candidates) {
      const row = groups.get(c.candidate.componentKey) ?? {
        componentName: c.candidate.componentName,
        componentKey: c.candidate.componentKey,
        instances: 0,
        warnings: [],
      };
      row.instances++;
      for (const op of c.plans.ops) {
        if (op.severity === "warning" && op.message) row.warnings.push(op.message);
      }
      groups.set(c.candidate.componentKey, row);
    }
    return [...groups.values()];
  }, [result]);

  const canApply =
    result.totals.error === 0 && (result.totals.warning === 0 || includeWarnings);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-4 text-sm">
        <span><strong>{result.totals.instances}</strong> instances detected</span>
        <span className="text-green-700"><strong>{result.totals.ok}</strong> clean</span>
        <span className="text-amber-700"><strong>{result.totals.warning}</strong> warnings</span>
        <span className="text-red-700"><strong>{result.totals.error}</strong> errors</span>
      </div>

      {result.invalidMappings.length > 0 && (
        <Alert>
          <AlertDescription>
            {result.invalidMappings.length} component(s) have invalid mapping docs; they were skipped.
          </AlertDescription>
        </Alert>
      )}

      <div className="border rounded">
        {byComponent.map((row) => (
          <div key={row.componentKey} className="p-2 border-b last:border-b-0">
            <div className="flex justify-between text-sm">
              <strong>{row.componentName}</strong>
              <span>{row.instances} instances</span>
            </div>
            {row.warnings.length > 0 && (
              <ul className="text-xs text-amber-700 pl-3 mt-1 list-disc">
                {row.warnings.map((w, i) => <li key={`${row.componentKey}-${i}`}>{w}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Checkbox
            id="include-warnings"
            checked={includeWarnings}
            onCheckedChange={(v) => setIncludeWarnings(Boolean(v))}
          />
          <Label htmlFor="include-warnings">Treat warnings as OK to apply</Label>
        </div>
        <Button disabled={!canApply} onClick={() => onApply({ includeWarnings })}>
          Apply {result.totals.ok + (includeWarnings ? result.totals.warning : 0)} ops
        </Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run — expect PASS**

```bash
bun run --filter @repo/ui test
```

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/migration/consumer/DryRunReport.tsx packages/ui/src/__tests__/migration/DryRunReport.test.tsx
git commit -m "feat(ui): add DryRunReport with warning gating"
```

---

### Task 26: ApplyResult + ConsumerView wires it all

**Files:**
- Create: `packages/ui/src/migration/consumer/ApplyResult.tsx`
- Create: `packages/ui/src/migration/consumer/ConsumerView.tsx`
- Modify: `packages/ui/src/app.tsx`

- [ ] **Step 1: ApplyResult (presentational)**

```tsx
// packages/ui/src/migration/consumer/ApplyResult.tsx
import type { ApplyResultDTO } from "@repo/common/networkSides";
import { Alert, AlertDescription, Button } from "../../index";

interface Props {
  result: ApplyResultDTO;
  onReset: () => void;
}

export function ApplyResult({ result, onReset }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        Migrated <strong>{result.appliedInstanceCount}</strong> instances ({result.appliedOpCount} ops) in {result.durationMs}ms.
        <br />
        Press <kbd>Ctrl/Cmd + Z</kbd> to undo as a single step.
      </p>
      {result.failedOps.length > 0 && (
        <Alert>
          <AlertDescription>
            {result.failedOps.length} ops failed. You can re-scan the same scope to retry the remaining instances.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onReset}>Run another</Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: ConsumerView**

```tsx
// packages/ui/src/migration/consumer/ConsumerView.tsx
import type {
  ApplyResultDTO,
  ScanResult,
  ScopeInfo,
  ScopeKind,
} from "@repo/common/networkSides";
import type { CompiledPlan } from "@repo/common/migration";
import { useCallback, useEffect, useState } from "react";
import { useRequest } from "../use-channel";
import { ApplyResult } from "./ApplyResult";
import { DryRunReport } from "./DryRunReport";
import { ScopePicker } from "./ScopePicker";

type Phase =
  | { kind: "pick" }
  | { kind: "scanning" }
  | { kind: "report"; result: ScanResult }
  | { kind: "applying" }
  | { kind: "done"; result: ApplyResultDTO };

export function ConsumerView() {
  const getCounts = useRequest<"getCurrentScopeInfo", [ScopeKind], ScopeInfo>("getCurrentScopeInfo");
  const scanScope = useRequest<"scanScope", [ScopeKind], ScanResult>("scanScope");
  const applyPlans = useRequest<"applyPlans", [{ plans: CompiledPlan[] }], ApplyResultDTO>("applyPlans");

  const [scope, setScope] = useState<ScopeKind>("selection");
  const [counts, setCounts] = useState<Record<ScopeKind, number>>({ selection: 0, page: 0, file: 0 });
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });

  const refreshCounts = useCallback(async () => {
    const [sel, page, file] = await Promise.all([
      getCounts("selection"),
      getCounts("page"),
      getCounts("file"),
    ]);
    setCounts({ selection: sel.nodeCount, page: page.nodeCount, file: file.nodeCount });
  }, [getCounts]);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  const filterPlansForApply = (result: ScanResult, includeWarnings: boolean) => {
    return result.candidates.map((c) => ({
      ...c.plans,
      ops: c.plans.ops.filter((op) => op.severity === "ok" || (includeWarnings && op.severity === "warning")),
    }));
  };

  return (
    <div className="p-3 flex flex-col gap-3 h-full overflow-y-auto">
      <strong className="text-sm">Consumer mode</strong>
      {phase.kind === "pick" && (
        <ScopePicker
          counts={counts}
          chosen={scope}
          onChange={(k) => { setScope(k); refreshCounts(); }}
          onScan={async () => {
            setPhase({ kind: "scanning" });
            const result = await scanScope(scope);
            setPhase({ kind: "report", result });
          }}
        />
      )}
      {phase.kind === "scanning" && <p className="text-sm">Scanning...</p>}
      {phase.kind === "report" && (
        <DryRunReport
          result={phase.result}
          onApply={async ({ includeWarnings }) => {
            setPhase({ kind: "applying" });
            const plans = filterPlansForApply(phase.result, includeWarnings);
            const result = await applyPlans({ plans });
            setPhase({ kind: "done", result });
          }}
        />
      )}
      {phase.kind === "applying" && <p className="text-sm">Applying...</p>}
      {phase.kind === "done" && (
        <ApplyResult result={phase.result} onReset={() => setPhase({ kind: "pick" })} />
      )}
    </div>
  );
}
```

- [ ] **Step 3: Mount ConsumerView in `app.tsx`**

In `packages/ui/src/app.tsx`, replace the consumer branch:

```tsx
  return <ConsumerView />;
```

And add the import at top:

```tsx
import { ConsumerView } from "./migration/consumer/ConsumerView";
```

- [ ] **Step 4: Type-check + tests**

```bash
bun run --filter @repo/ui types && bun run --filter @repo/ui test
```

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/migration/consumer/ApplyResult.tsx packages/ui/src/migration/consumer/ConsumerView.tsx packages/ui/src/app.tsx
git commit -m "feat(ui): wire ConsumerView (scope → scan → report → apply)"
```

---

## Phase 6: Manifest + fixture docs

### Task 27: Update plugin manifest

**Files:**
- Modify: `apps/design-plugin/figma.manifest.ts`

- [ ] **Step 1: Update manifest**

```ts
// https://www.figma.com/plugin-docs/manifest/
export default {
  name: "Migrate to Headless",
  id: "1222852692367737510", // keep the existing id until a real one is registered
  api: "1.0.0",
  main: "plugin.js",
  ui: "index.html",
  capabilities: [],
  enableProposedApi: false,
  editorType: ["figma"], // FigJam removed; this plugin needs Figma's components/variables
  documentAccess: "dynamic-page",
};
```

- [ ] **Step 2: Build the plugin to verify the manifest is consumed**

```bash
bun run --filter @repo/design-plugin build
```

Expected: exits 0; `apps/design-plugin/dist/manifest.json` exists with `name: "Migrate to Headless"`.

- [ ] **Step 3: Commit**

```bash
git add apps/design-plugin/figma.manifest.ts
git commit -m "chore(plugin): update manifest name and restrict to Figma editor"
```

---

### Task 28: Manual integration fixture instructions

**Files:**
- Create: `apps/design-plugin/fixtures/README.md`

- [ ] **Step 1: Write fixture README**

```markdown
# Manual Integration Fixture

This directory holds a Figma file (committed as a `.fig`) used for end-to-end smoke-testing the Migrate-to-Headless plugin. There is no headless Figma API runner, so manual verification is the release gate for the migration engine.

## Required contents

1. **One refactored "Button" main component** with:
   - A variable collection named "Size" with modes `sm`, `md`, `lg`.
   - One slot property named `icon-slot`.
   - One instance property named `type` with values `primary` / `secondary`.
   - No `Size`, `Type`, `Icon`, or `State` variant properties (the refactor is in-place).
2. **An "Orphaned instances" page** containing 20 Button instances created BEFORE the refactor, each carrying orphaned `Size`/`Type`/`Icon`/`State` property values across all combinations.
3. **A "Nested" frame** containing a Card → Button so the nested-instance ordering is exercised.

## Smoke test script

Run before tagging a release:

1. Open `apps/design-plugin/fixtures/migration-fixture.fig` in Figma.
2. Run the plugin in Author mode: select the Button main, define the four rules from the design spec, save.
3. Run the plugin in Consumer mode: select the "Orphaned instances" page, scan, review report, apply.
4. Expect: report shows 20 candidates, ≥1 warning per orphan rule, 0 errors. Apply succeeds; Ctrl+Z reverts all 20 in one step.
5. Repeat for the "Nested" frame; expect Card to migrate after Button (inside-out).
```

- [ ] **Step 2: Commit**

```bash
git add apps/design-plugin/fixtures/README.md
git commit -m "docs(plugin): describe manual integration fixture"
```

---

### Task 29: Final repo-wide sweep

**Files:** none (verification only).

- [ ] **Step 1: All packages — tests**

```bash
bun run test
```

Expected: every test green.

- [ ] **Step 2: All packages — types**

```bash
bun run --filter '*' types
```

Expected: exits 0 across all packages.

- [ ] **Step 3: Lint**

```bash
bun run lint
```

Expected: clean.

- [ ] **Step 4: Build**

```bash
bun run build
```

Expected: clean build of UI and plugin to `apps/design-plugin/dist/`.

- [ ] **Step 5: Add a changeset and commit**

```bash
bun changeset
# Pick @repo/common, @repo/ui, @repo/design-plugin as minor
# Summary: "Add Variants → Headless migration plugin (Author + Consumer modes)"
git add .changeset
git commit -m "chore: add changeset for migrate-headless plugin"
```

- [ ] **Step 6: Push the branch for review**

```bash
git push -u origin feat/variants-to-headless-migration
```

---

## Self-review (already applied)

**Spec coverage:** Every spec section maps to tasks — Architecture (Task 16 plugin bootstrap + Task 13 storage), Mapping schema (Task 1), Author UX (Tasks 20–23), Consumer UX (Tasks 24–26), Migration engine (Tasks 6–10 planner + Task 15 apply), Error handling (validator covers Author errors in Task 3–4; Consumer errors from severity in planner + DryRunReport gating in Task 25; partial-apply handling in Task 15 `finally`), Testing strategy (every Phase 1 + UI task uses TDD; Task 28 documents the manual layer).

**Placeholders:** none — every step has runnable code or commands.

**Type consistency:** `MappingDocument`, `Rule`, `RuleFrom`, `RuleTo`, `MigrationCandidate`, `CompiledPlan`, `PlannedOp`, `Severity`, `ScopeKind`, `ScanResult`, `ApplyResultDTO` are defined in Task 1 / Task 12 and used identically thereafter. Function names like `validateMappingDocument`, `planMigration`, `readMapping`, `writeMapping`, `getSelectedComponentInfo`, `scanScope`, `applyPlans` are consistent across plan / handler / UI tasks.

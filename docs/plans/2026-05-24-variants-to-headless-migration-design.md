# Variants → Headless Migration Plugin — Design

**Date:** 2026-05-24
**Status:** Brainstormed, awaiting plan
**Approach:** B — End-to-end thin

## Problem

Design system teams are moving away from variant-heavy components (`size`, `type`, `state` as variant properties, plus instance-swap props) toward "headless" components driven by variables, modes, and slot properties. When the DS team refactors a component **in place** (same component key), every existing instance in every consuming file is left with orphaned variant property values that no longer map to anything on the new component.

This plugin closes that gap: the DS team authors a mapping once; product designers apply it to their files in bulk.

## Goals

- Let DS teams publish a machine-readable mapping from old variant/swap properties to new variables/modes/slots, attached to the refactored component.
- Let product designers scan their files, see a dry-run report, and apply the migration in one undoable batch.
- Support four migration verbs covering the common refactor patterns: variant→mode, variant→instance-property, swap→slot, drop-orphan.

## Non-goals

- Refactoring the master components themselves (DS team uses Figma directly for that).
- Migrating across files where the new and old components live under different component keys (a separate plugin scope; not this one).
- Per-instance rollback after apply. The batch is a single undo step; finer granularity is out of scope.
- Auto-detection of mappings without DS-team authoring. (Author mode autofills `valueMap` entries by name similarity, but this is a draft the author edits and saves — not silent inference at consume time.)

## Approach (selected)

**B — End-to-end thin.** One plugin binary with two modes (Author for DS teams, Consumer for product designers), all four migration verbs, mapping stored as shared plugin data on the main component. Targets the full DS→designer handoff in the first version so we get real feedback on both halves of the loop.

## Architecture

Two modes, one shared storage location.

```
┌─────────────────────────┐         ┌──────────────────────────────┐
│   AUTHOR MODE           │         │   CONSUMER MODE              │
│   (DS team)             │         │   (Product designers)        │
├─────────────────────────┤         ├──────────────────────────────┤
│ Define mapping rules    │  ──→    │ Scan scope, report, apply    │
└────────┼────────────────┘         └────────┼─────────────────────┘
         │                                   │
         └──► setSharedPluginData ◄──────────┘
              namespace: 'migrate-headless'
              key:       'mapping.v1'
              location:  main component node
```

Both modes share the existing template infrastructure: `apps/design-plugin/src/plugin/` for the sandboxed side, `packages/ui/` for the iframe, `packages/common/` for typed network events between them.

Throughout this document, "main component" means the node returned by `instance.getMainComponentAsync()` — a `ComponentNode`. When the refactored component has a `ComponentSetNode` parent (variant container), shared plugin data is written to and read from the `ComponentNode` itself, not the set.

The plugin opens to a mode picker, with an auto-default: if the current selection is a main component → Author; otherwise → Consumer.

### Why shared plugin data on the main component

- Travels with the published library — when the DS team publishes, the mapping ships automatically to every consuming file.
- No external infrastructure (no JSON sync, no server).
- Instances can resolve the mapping by calling `getMainComponentAsync()` and reading the data namespace.
- The storage key (`mapping.v1`) is versioned so we can evolve the schema without breaking older installs; an internal `schemaVersion` field provides a second layer for in-place migration.

## Mapping schema

A single JSON document per component, serialized into shared plugin data.

```json
{
  "schemaVersion": 1,
  "componentKey": "abc123",
  "componentName": "Button",
  "rules": [
    {
      "id": "size-to-mode",
      "from": { "kind": "variant", "property": "Size" },
      "to": {
        "kind": "variableMode",
        "collectionId": "VariableCollectionId:1:23",
        "collectionName": "Size",
        "valueMap": {
          "Small":  "modeId:size-sm",
          "Medium": "modeId:size-md",
          "Large":  "modeId:size-lg"
        }
      }
    },
    {
      "id": "type-to-prop",
      "from": { "kind": "variant", "property": "Type" },
      "to": {
        "kind": "instanceProperty",
        "propertyName": "type",
        "valueMap": { "Primary": "primary", "Secondary": "secondary" }
      }
    },
    {
      "id": "icon-to-slot",
      "from": { "kind": "instanceSwap", "property": "Icon" },
      "to": {
        "kind": "slot",
        "slotPropertyName": "icon-slot",
        "preserveSwapTarget": true
      }
    },
    {
      "id": "drop-state",
      "from": { "kind": "variant", "property": "State" },
      "to": { "kind": "drop" }
    }
  ]
}
```

### Schema rules

- `rules` is an ordered list. Order is preserved on save; the engine applies them in order for predictable outcomes.
- `from.kind` is `variant` or `instanceSwap`. These are the only two old-component-side address types.
- `to.kind` is one of `variableMode`, `instanceProperty`, `slot`, `drop`. Adding new verbs is a purely additive change.
- `valueMap` must be exhaustive. Any old value not present produces a **warning** in the dry-run (not silent skip).
- For `variableMode` and any other ID-bearing target, both the runtime ID and human-readable name are stored. The ID is the source of truth; the name is used for fallback resolution if the ID can't be resolved after a library republish.

## Author mode UX

One screen, one component being mapped.

1. **Recovering old variant prop names** — since the refactor is in-place, the old variant properties no longer exist on the main. Author flow:
   - Default: **sample-instance picker** — author selects any orphaned instance in the file; plugin reads its `variantProperties` to recover the original prop names and observed values.
   - Fallback: free-text entry.
2. **Add rule** is a guided builder:
   - Pick `from` (variant/swap property name, populated from sample-instance scan).
   - Pick `to.kind` (variable mode / instance property / slot / drop).
   - For ID-bearing targets, pick the target collection/property/slot from pickers populated from the file's published variables and the refactored component's current schema.
   - For `valueMap`, autofill by name similarity (`Small`→`sm`, `Large`→`lg`); author confirms or edits.
3. **Validate** runs the same checker the Consumer dry-run uses: missing value mappings, unresolved IDs, conflicting rules. Inline error display.
4. **Save** writes the JSON document via `setSharedPluginData('migrate-headless', 'mapping.v1', JSON.stringify(doc))` on the main component.

## Consumer mode UX

Three steps: scope → report → apply.

1. **Scope picker** — radio between Current selection (with live node count) / Current page / Whole file. "Current selection" recurses into descendants of each selected node (a selected frame includes all instances inside it).
2. **Dry-run report** grouped by component, then by rule. Three counters: clean / warnings / errors.
   - Warnings (e.g., a value missing from `valueMap`) are opt-in proceedable via "Treat warnings as OK to apply."
   - Errors (e.g., target collection no longer exists) hard-block apply.
3. **Apply** — single button. The whole batch runs inside one `figma.commitUndo()` boundary so Ctrl+Z rolls back the entire migration as one step.

No per-instance approval queue in this version (ruled out during brainstorming as too slow to be the default).

## Migration engine

Four-stage pipeline in the plugin sandbox, with planning and applying split so the planning logic is pure and unit-testable.

### 1. Scan

Walk nodes in the chosen scope (`figma.currentPage.selection` / `currentPage.findAll(n => n.type === 'INSTANCE')` / iterate `figma.root.children`). For each `INSTANCE`:

```ts
const main = await instance.getMainComponentAsync();
const raw = main?.getSharedPluginData('migrate-headless', 'mapping.v1');
if (raw) candidates.push({ instance, mapping: JSON.parse(raw) });
```

### 2. Plan

For each candidate, compile a list of typed operations:

| `to.kind`          | Plan operation                                                    | Apply call                                                       |
|--------------------|-------------------------------------------------------------------|------------------------------------------------------------------|
| `variableMode`     | Resolve `collectionId` (fall back to name); look up `modeId`      | `instance.setExplicitVariableModeForCollection(collection, mode)` |
| `instanceProperty` | Look up `propertyName` on new component; map old value            | `instance.setProperties({ [propName]: newValue })`               |
| `slot`             | If `preserveSwapTarget: true`, read old swap target off orphaned prop; else no-op | `instance.setProperties({ [slotKey]: oldSwapTarget })` (only when preserving) |
| `drop`             | None (orphaned key isn't carried forward)                          | (no-op)                                                          |

Each planned op records its `severity`: `ok` / `warning` (old value not in `valueMap`) / `error` (target missing).

### 3. Validate

Aggregate the plan into report data: counts per component, per rule, per severity. Warnings ≠ blocking; errors block apply.

### 4. Apply

```ts
try {
  for (const op of plan) op.execute();
} finally {
  figma.commitUndo();
}
```

### Engine details

- **Nested instances** (e.g., Card → Button): process inside-out so parent prop changes don't clobber child changes.
- **Library components**: `getMainComponentAsync` resolves across files; shared plugin data travels with the library import.
- **Stale ID, live name**: if `collectionId` no longer resolves, try `collectionName`. If that resolves uniquely → recoverable warning + proceed. If ambiguous → error.
- **Detached / non-instance descendants**: skipped silently.
- **Progress reporting**: scan and plan stages emit progress updates through the existing `monorepo-networker` channel so the UI doesn't freeze on large files.

## Error handling

### Author mode

- **No write access to the main component**: Save button disabled with explanation.
- **Schema validation fails at Save**: inline errors from the same checker the Consumer uses; Save blocked until clean.
- **Concurrent save conflict**: last-write-wins with a toast. The schema is small and edit volume is low — no merge logic.

### Consumer mode

- **No mapping found on any candidate**: report shows "0 instances with published mappings in scope" + hint to contact the DS team.
- **Mapping `schemaVersion` newer than plugin understands**: hard-block apply ("upgrade the plugin"). Forward compat only — never silently partial-apply.
- **Partial apply failure** (Figma API throws mid-batch): `commitUndo` runs in `finally`; report which ops succeeded vs. failed so the designer can re-run on the remainder.
- **Variable collection name collision** during ID fallback: escalate to error.

## Testing strategy

| Layer                    | Tool                                | Scope                                                                                                                |
|--------------------------|-------------------------------------|----------------------------------------------------------------------------------------------------------------------|
| **Unit**                 | Vitest in `packages/common`         | Schema validator, plan compilation. Pure functions over fixture data. This is where the migration logic lives.       |
| **UI**                   | Vitest + happy-dom in `packages/ui` | Author rule builder (autofill, validate button), Consumer report rendering. Mocked network channel.                  |
| **Manual integration**   | Real Figma file                     | Fixture file with a refactored Button + 20 orphaned instances, committed to `apps/design-plugin/fixtures/`.          |

The engine is split so that **planning** (pure: takes fixtures, returns ops) is separate from **applying** (calls `figma.*`). All logic worth testing is in planning. Apply is a thin shim per op type, validated manually against the fixture.

CI runs unit + UI on every push via the existing Turborepo `bun run test` task. Manual integration is a release checklist item.

## Open questions and risks

- **Schema migration policy** when `schemaVersion` evolves: forward compat only is the current rule. If we add `v2` features that aren't critical, we may want an "ignore unknown fields" mode — defer until we have a concrete v2 case.
- **Performance on huge files**: `findAll` over thousands of nodes can be slow. The progress channel mitigates UX, but if scans exceed several seconds on representative fixtures we should consider chunked scanning or scope hints.
- **Library republish behavior**: need to verify in a real fixture that shared plugin data survives a publish + republish cycle. If not, we need a different storage location.

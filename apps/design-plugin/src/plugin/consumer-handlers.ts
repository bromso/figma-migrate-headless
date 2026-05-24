import {
  type CompiledPlan,
  type MigrationCandidate,
  planMigration,
  validateMappingDocument,
} from "@repo/common/migration";
import type { ApplyResultDTO, ScanResult, ScopeInfo, ScopeKind } from "@repo/common/networkSides";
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

function buildCandidate(
  inst: InstanceNode,
  main: ComponentNode,
  availableCollections: MigrationCandidate["availableCollections"]
): MigrationCandidate {
  const defs = main.componentPropertyDefinitions ?? {};
  const slotNames: string[] = [];
  const propNames: string[] = [];
  const compactDefs: MigrationCandidate["componentPropertyDefinitions"] = {};
  for (const [name, def] of Object.entries(defs)) {
    compactDefs[name] = { type: def.type, defaultValue: def.defaultValue ?? "" };
    if (def.type === "INSTANCE_SWAP" || def.type === "SLOT") slotNames.push(name);
    else if (def.type !== "VARIANT") propNames.push(name);
  }
  const variantValues: Record<string, string> = {};
  const swapValues: Record<string, string> = {};
  for (const [name, prop] of Object.entries(inst.componentProperties ?? {})) {
    if (prop.type === "VARIANT") variantValues[name] = String(prop.value);
    else if (prop.type === "INSTANCE_SWAP") swapValues[name] = String(prop.value);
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

  // Fetch collections once per scan, not once per instance.
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const availableCollections: MigrationCandidate["availableCollections"] = {};
  for (const c of collections) {
    availableCollections[c.id] = {
      name: c.name,
      modeIds: c.modes.map((m) => m.modeId),
      modeNamesById: Object.fromEntries(c.modes.map((m) => [m.modeId, m.name])),
    };
  }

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
    const candidate = buildCandidate(inst, main, availableCollections);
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
  const sortedPlans = [...plans].sort(
    (a, b) => b.candidate.instancePath.length - a.candidate.instancePath.length
  );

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
            const collection = await figma.variables.getVariableCollectionByIdAsync(
              op.apply.collectionId
            );
            if (!collection) {
              throw new Error(`Collection ${op.apply.collectionId} missing at apply time.`);
            }
            inst.setExplicitVariableModeForCollection(collection, op.apply.modeId);
            appliedOpCount++;
            didAnyOp = true;
          } else if (op.apply.kind === "setInstanceProperty") {
            inst.setProperties({ [op.apply.propertyName]: op.apply.value });
            appliedOpCount++;
            didAnyOp = true;
          } else if (op.apply.kind === "setSlot") {
            const target = await figma.getNodeByIdAsync(op.apply.nodeId);
            if (!target || (target.type !== "INSTANCE" && target.type !== "COMPONENT")) continue;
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

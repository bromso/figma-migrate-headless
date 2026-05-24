import type { MappingDocument, ValidationError } from "@repo/common/migration";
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
    if (def.type === "INSTANCE_SWAP" || def.type === "SLOT") slotNames.push(name);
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

export async function readMappingFromComponent(
  componentId: string
): Promise<MappingDocument | null> {
  const node = await figma.getNodeByIdAsync(componentId);
  if (!node || node.type !== "COMPONENT") return null;
  return readMapping(node);
}

export async function saveMappingToComponent(
  componentId: string,
  doc: MappingDocument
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
    const targets =
      root.type === "INSTANCE"
        ? [root]
        : (root as ChildrenMixin).findAll((n) => n.type === "INSTANCE");
    for (const inst of targets as InstanceNode[]) {
      if (seen.has(inst.id)) continue;
      seen.add(inst.id);
      count++;
      const props = inst.componentProperties ?? {};
      for (const [name, prop] of Object.entries(props)) {
        if (prop.type === "VARIANT") {
          if (!variantValuesByProperty[name]) variantValuesByProperty[name] = new Set();
          variantValuesByProperty[name].add(String(prop.value));
        } else if (prop.type === "INSTANCE_SWAP") {
          if (!swapValuesByProperty[name]) swapValuesByProperty[name] = new Set();
          swapValuesByProperty[name].add(String(prop.value));
        }
      }
    }
  }
  return {
    sampledInstanceCount: count,
    variantValuesByProperty: Object.fromEntries(
      Object.entries(variantValuesByProperty).map(([k, v]) => [k, [...v].sort()])
    ),
    swapValuesByProperty: Object.fromEntries(
      Object.entries(swapValuesByProperty).map(([k, v]) => [k, [...v].sort()])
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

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

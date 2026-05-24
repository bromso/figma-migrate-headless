import { Networker } from "monorepo-networker";
import type {
  CompiledPlan,
  MappingDocument,
  MigrationCandidate,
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
  saveMappingToComponent(
    componentId: string,
    doc: MappingDocument
  ): Promise<{ ok: true } | { ok: false; errors: ValidationError[] }>;
  sampleVariantInfoFromSelection(): Promise<SampleVariantInfo>;
  listPublishedCollections(): Promise<PublishedCollectionInfo[]>;

  // Consumer
  getCurrentScopeInfo(kind: ScopeKind): Promise<ScopeInfo>;
  scanScope(kind: ScopeKind): Promise<ScanResult>;
  applyPlans(args: { plans: CompiledPlan[] }): Promise<ApplyResultDTO>;
}>();

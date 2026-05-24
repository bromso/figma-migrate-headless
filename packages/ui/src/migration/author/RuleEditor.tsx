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
  observedValues: string[];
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
          {rule.from.kind === "variant" ? "Variant" : "Instance swap"} ·{" "}
          <code>{rule.from.property}</code>
        </span>
        <Label htmlFor={`rule-to-kind-${rule.id}`}>To</Label>
        <Select
          value={rule.to.kind}
          onValueChange={(v) => updateTo(defaultTo(v as RuleTo["kind"]))}
        >
          <SelectTrigger id={`rule-to-kind-${rule.id}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TO_KINDS.map((k) => (
              <SelectItem key={k.value} value={k.value}>
                {k.label}
              </SelectItem>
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
              updateTo({
                ...rule.to,
                kind: "variableMode",
                collectionId: c.id,
                collectionName: c.name,
              } as RuleTo);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Choose..." />
            </SelectTrigger>
            <SelectContent>
              {collections.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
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
                const collection = collections.find(
                  (c) => c.id === (rule.to as { collectionId?: string }).collectionId
                );
                const match = collection?.modes.find(
                  (m) => m.name.toLowerCase() === v.toLowerCase()
                );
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
            <SelectTrigger>
              <SelectValue placeholder="Choose..." />
            </SelectTrigger>
            <SelectContent>
              {availableInstancePropertyNames.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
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
            <SelectTrigger>
              <SelectValue placeholder="Choose..." />
            </SelectTrigger>
            <SelectContent>
              {availableSlotNames.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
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

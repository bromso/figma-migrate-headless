import type { MappingDocument, Rule, ValidationError } from "@repo/common/migration";
import { validateMappingDocument } from "@repo/common/migration";
import type {
  PublishedCollectionInfo,
  SampleVariantInfo,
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
  onSwitchMode: () => void;
}

function emptyDoc(componentKey: string, componentName: string): MappingDocument {
  return { schemaVersion: 1, componentKey, componentName, rules: [] };
}

export function AuthorView({ selection, onSwitchMode }: Props) {
  const sample = useRequest<"sampleVariantInfoFromSelection", [], SampleVariantInfo>(
    "sampleVariantInfoFromSelection"
  );
  const readMapping = useRequest<"readMappingFromComponent", [string], MappingDocument | null>(
    "readMappingFromComponent"
  );
  const saveMapping = useRequest<
    "saveMappingToComponent",
    [string, MappingDocument],
    { ok: true } | { ok: false; errors: ValidationError[] }
  >("saveMappingToComponent");
  const listCollections = useRequest<"listPublishedCollections", [], PublishedCollectionInfo[]>(
    "listPublishedCollections"
  );

  const [doc, setDoc] = useState<MappingDocument | null>(null);
  const [collections, setCollections] = useState<PublishedCollectionInfo[]>([]);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [observedByProp, setObservedByProp] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!selection.hasComponent || !selection.componentId) return;
    (async () => {
      const [existing, cols] = await Promise.all([
        readMapping(selection.componentId as string),
        listCollections(),
      ]);
      setDoc(
        existing ?? emptyDoc(selection.componentKey as string, selection.componentName as string)
      );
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
    const newRule: Rule =
      s.kind === "variant"
        ? {
            id: newId,
            from: { kind: "variant", property: s.property },
            to: { kind: "variableMode", collectionId: "", collectionName: "", valueMap: {} },
          }
        : {
            id: newId,
            from: { kind: "instanceSwap", property: s.property },
            to: { kind: "slot", slotPropertyName: "", preserveSwapTarget: true },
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
      <div className="flex items-center justify-between text-sm gap-2">
        <Button variant="secondary" size="sm" onClick={onSwitchMode}>
          ← Switch mode
        </Button>
        <span className="flex-1 text-right">
          <strong>Author mode</strong> · {selection.componentName}
        </span>
        {savedAt && (
          <span className="opacity-70">Saved {new Date(savedAt).toLocaleTimeString()}</span>
        )}
      </div>

      <SamplePicker sampleFn={sample} onAddRule={addRuleFromSample} />

      <RuleList
        rules={doc.rules}
        selectedId={selectedRuleId}
        onSelect={setSelectedRuleId}
        onDelete={deleteRule}
      />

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
                <li key={`${e.path}-${e.message}`}>
                  <code>{e.path}</code>: {e.message}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={validate}>
          Validate
        </Button>
        <Button onClick={save}>Save mapping</Button>
      </div>
    </div>
  );
}

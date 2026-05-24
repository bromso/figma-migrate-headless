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

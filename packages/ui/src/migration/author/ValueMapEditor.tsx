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

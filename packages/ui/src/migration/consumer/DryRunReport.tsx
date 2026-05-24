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
  errors: string[];
}

function countApplicableOps(result: ScanResult, includeWarnings: boolean): number {
  let count = 0;
  for (const c of result.candidates) {
    for (const op of c.plans.ops) {
      if (op.apply.kind === "noop") continue;
      if (op.severity === "ok" || (includeWarnings && op.severity === "warning")) count++;
    }
  }
  return count;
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
        errors: [],
      };
      row.instances++;
      for (const op of c.plans.ops) {
        if (op.severity === "warning" && op.message) row.warnings.push(op.message);
        else if (op.severity === "error" && op.message) row.errors.push(op.message);
      }
      groups.set(c.candidate.componentKey, row);
    }
    return [...groups.values()];
  }, [result]);

  const canApply = result.totals.error === 0 && (result.totals.warning === 0 || includeWarnings);
  const applyCount = countApplicableOps(result, includeWarnings);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-4 text-sm">
        <span>
          <strong>{result.totals.instances}</strong> instances detected
        </span>
        <span className="text-green-700">
          <strong>{result.totals.ok}</strong> clean
        </span>
        <span className="text-amber-700">
          <strong>{result.totals.warning}</strong> warnings
        </span>
        <span className="text-red-700">
          <strong>{result.totals.error}</strong> errors
        </span>
      </div>

      {result.invalidMappings.length > 0 && (
        <Alert>
          <AlertDescription>
            {result.invalidMappings.length} component(s) have invalid mapping docs; they were
            skipped.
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
            {row.errors.length > 0 && (
              <ul className="text-xs text-red-700 pl-3 mt-1 list-disc">
                {row.errors.map((e) => (
                  <li key={`err-${row.componentKey}-${e}`}>{e}</li>
                ))}
              </ul>
            )}
            {row.warnings.length > 0 && (
              <ul className="text-xs text-amber-700 pl-3 mt-1 list-disc">
                {row.warnings.map((w) => (
                  <li key={`warn-${row.componentKey}-${w}`}>{w}</li>
                ))}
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
          Apply {applyCount} ops
        </Button>
      </div>
    </div>
  );
}

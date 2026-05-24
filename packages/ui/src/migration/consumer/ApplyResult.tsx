import type { ApplyResultDTO } from "@repo/common/networkSides";
import { Alert, AlertDescription, Button } from "../../index";

interface Props {
  result: ApplyResultDTO;
  onReset: () => void;
}

export function ApplyResult({ result, onReset }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        Migrated <strong>{result.appliedInstanceCount}</strong> instances ({result.appliedOpCount}{" "}
        ops) in {result.durationMs}ms.
        <br />
        Press <kbd>Ctrl/Cmd + Z</kbd> to undo as a single step.
      </p>
      {result.failedOps.length > 0 && (
        <Alert>
          <AlertDescription>
            {result.failedOps.length} ops failed. You can re-scan the same scope to retry the
            remaining instances.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onReset}>
          Run another
        </Button>
      </div>
    </div>
  );
}

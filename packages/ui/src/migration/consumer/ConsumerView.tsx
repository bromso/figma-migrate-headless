import type { CompiledPlan } from "@repo/common/migration";
import type { ApplyResultDTO, ScanResult, ScopeInfo, ScopeKind } from "@repo/common/networkSides";
import { useCallback, useEffect, useState } from "react";
import { Button } from "../../index";
import { useRequest } from "../use-channel";
import { ApplyResult } from "./ApplyResult";
import { DryRunReport } from "./DryRunReport";
import { ScopePicker } from "./ScopePicker";

interface ConsumerViewProps {
  onSwitchMode: () => void;
}

type Phase =
  | { kind: "pick" }
  | { kind: "scanning" }
  | { kind: "report"; result: ScanResult }
  | { kind: "applying" }
  | { kind: "done"; result: ApplyResultDTO };

export function ConsumerView({ onSwitchMode }: ConsumerViewProps) {
  const getCounts = useRequest<"getCurrentScopeInfo", [ScopeKind], ScopeInfo>(
    "getCurrentScopeInfo"
  );
  const scanScope = useRequest<"scanScope", [ScopeKind], ScanResult>("scanScope");
  const applyPlans = useRequest<"applyPlans", [{ plans: CompiledPlan[] }], ApplyResultDTO>(
    "applyPlans"
  );

  const [scope, setScope] = useState<ScopeKind>("selection");
  const [counts, setCounts] = useState<Record<ScopeKind, number>>({
    selection: 0,
    page: 0,
    file: 0,
  });
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });

  const refreshCounts = useCallback(async () => {
    const [sel, page, file] = await Promise.all([
      getCounts("selection"),
      getCounts("page"),
      getCounts("file"),
    ]);
    setCounts({ selection: sel.nodeCount, page: page.nodeCount, file: file.nodeCount });
  }, [getCounts]);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  const filterPlansForApply = (result: ScanResult, includeWarnings: boolean) => {
    return result.candidates.map((c) => ({
      ...c.plans,
      ops: c.plans.ops.filter(
        (op) => op.severity === "ok" || (includeWarnings && op.severity === "warning")
      ),
    }));
  };

  return (
    <div className="p-3 flex flex-col gap-3 h-full overflow-y-auto">
      <div className="flex items-center justify-between text-sm">
        <Button variant="secondary" size="sm" onClick={onSwitchMode}>
          ← Switch mode
        </Button>
        <strong>Consumer mode</strong>
      </div>
      {phase.kind === "pick" && (
        <ScopePicker
          counts={counts}
          chosen={scope}
          onChange={(k) => {
            setScope(k);
            refreshCounts();
          }}
          onScan={async () => {
            setPhase({ kind: "scanning" });
            const result = await scanScope(scope);
            setPhase({ kind: "report", result });
          }}
        />
      )}
      {phase.kind === "scanning" && <p className="text-sm">Scanning...</p>}
      {phase.kind === "report" && (
        <DryRunReport
          result={phase.result}
          onApply={async ({ includeWarnings }) => {
            setPhase({ kind: "applying" });
            const plans = filterPlansForApply(phase.result, includeWarnings);
            const result = await applyPlans({ plans });
            setPhase({ kind: "done", result });
          }}
        />
      )}
      {phase.kind === "applying" && <p className="text-sm">Applying...</p>}
      {phase.kind === "done" && (
        <ApplyResult result={phase.result} onReset={() => setPhase({ kind: "pick" })} />
      )}
    </div>
  );
}

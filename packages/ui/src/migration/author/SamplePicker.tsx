import type { SampleVariantInfo } from "@repo/common/networkSides";
import { useState } from "react";
import { Button } from "../../index";

export type SampleAddRule =
  | { kind: "variant"; property: string; observedValues: string[] }
  | { kind: "instanceSwap"; property: string; observedValues: string[] };

interface Props {
  sampleFn: () => Promise<SampleVariantInfo>;
  onAddRule: (rule: SampleAddRule) => void;
}

export function SamplePicker({ sampleFn, onAddRule }: Props) {
  const [info, setInfo] = useState<SampleVariantInfo | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="border rounded p-3 flex flex-col gap-2">
      <p className="text-sm">
        Select one or more orphaned instances on the canvas, then sample to discover the old
        variant/swap property names.
      </p>
      <Button
        onClick={async () => {
          setBusy(true);
          try {
            setInfo(await sampleFn());
          } finally {
            setBusy(false);
          }
        }}
        disabled={busy}
      >
        Sample selection
      </Button>
      {info != null && (
        <div className="text-sm flex flex-col gap-1">
          <p className="opacity-80">{info.sampledInstanceCount} instances sampled</p>
          {Object.entries(info.variantValuesByProperty).map(([prop, values]) => (
            <div key={`v-${prop}`} className="flex items-center justify-between">
              <span>
                <strong>{prop}</strong>
                <span className="opacity-70"> · variant · {values.join(", ")}</span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onAddRule({ kind: "variant", property: prop, observedValues: values })
                }
              >
                Add rule for {prop}
              </Button>
            </div>
          ))}
          {Object.entries(info.swapValuesByProperty).map(([prop, values]) => (
            <div key={`s-${prop}`} className="flex items-center justify-between">
              <span>
                <strong>{prop}</strong>
                <span className="opacity-70"> · swap · {values.length} targets</span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onAddRule({ kind: "instanceSwap", property: prop, observedValues: values })
                }
              >
                Add rule for {prop}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

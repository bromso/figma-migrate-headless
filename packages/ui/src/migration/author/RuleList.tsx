import type { Rule } from "@repo/common/migration";
import { Button } from "../../index";

interface Props {
  rules: Rule[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function RuleList({ rules, selectedId, onSelect, onDelete }: Props) {
  if (rules.length === 0) {
    return (
      <p className="text-sm opacity-70">No rules yet. Use the SamplePicker above to add one.</p>
    );
  }
  return (
    <ul className="flex flex-col gap-1">
      {rules.map((r) => (
        <li key={r.id} className="flex items-center justify-between border rounded px-2 py-1">
          <button
            type="button"
            onClick={() => onSelect(r.id)}
            className={`text-left flex-1 ${selectedId === r.id ? "font-semibold" : ""}`}
          >
            <code>{r.id}</code> · {r.from.kind} <code>{r.from.property}</code> → {r.to.kind}
          </button>
          <Button size="sm" variant="secondary" onClick={() => onDelete(r.id)}>
            Delete
          </Button>
        </li>
      ))}
    </ul>
  );
}

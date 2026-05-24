import { Button } from "../index";
import type { ModeKey } from "./types";

interface Props {
  onPick: (mode: ModeKey) => void;
  suggestedMode: ModeKey;
}

export function ModePicker({ onPick, suggestedMode }: Props) {
  return (
    <div className="p-4 flex flex-col gap-3">
      <p className="text-sm opacity-80">Choose how you want to use the plugin.</p>
      <div className="grid grid-cols-1 gap-2">
        <Button
          variant={suggestedMode === "author" ? "default" : "secondary"}
          onClick={() => onPick("author")}
          data-suggested={suggestedMode === "author"}
        >
          Author mode — define a migration mapping
        </Button>
        <Button
          variant={suggestedMode === "consumer" ? "default" : "secondary"}
          onClick={() => onPick("consumer")}
          data-suggested={suggestedMode === "consumer"}
        >
          Consumer mode — apply migrations in this file
        </Button>
      </div>
    </div>
  );
}

import type { SelectedComponentInfo } from "@repo/common/networkSides";
import { useState } from "react";
import { AuthorView } from "./migration/author/AuthorView";
import { ConsumerView } from "./migration/consumer/ConsumerView";
import { ModePicker } from "./migration/ModePicker";
import type { ModeKey } from "./migration/types";
import { useSubscription } from "./migration/use-channel";

const EMPTY_SELECTION: SelectedComponentInfo = { hasComponent: false };

function App() {
  const selection = useSubscription<SelectedComponentInfo>("selectionChanged", EMPTY_SELECTION);
  const suggestedMode: ModeKey = selection.hasComponent ? "author" : "consumer";
  const [mode, setMode] = useState<ModeKey | null>(null);

  const backToPicker = () => setMode(null);

  if (mode == null) {
    return <ModePicker onPick={setMode} suggestedMode={suggestedMode} />;
  }
  if (mode === "author") {
    return <AuthorView selection={selection} onSwitchMode={backToPicker} />;
  }
  return <ConsumerView onSwitchMode={backToPicker} />;
}

export default App;

import { PLUGIN, UI } from "@repo/common/networkSides";
import { Networker } from "monorepo-networker";
import { getSelectedComponentInfo } from "./author-handlers";
import { PLUGIN_CHANNEL } from "./plugin.network";

async function bootstrap() {
  Networker.initialize(PLUGIN, PLUGIN_CHANNEL);

  figma.showUI(__html__, {
    width: 480,
    height: 640,
    title: "Migrate to Headless",
  });

  // Push selection updates so the UI can auto-pick mode.
  figma.on("selectionchange", async () => {
    PLUGIN_CHANNEL.emit(UI, "selectionChanged", [await getSelectedComponentInfo()]);
  });

  // Push the initial selection.
  PLUGIN_CHANNEL.emit(UI, "selectionChanged", [await getSelectedComponentInfo()]);

  console.log("Bootstrapped @", Networker.getCurrentSide().name);
}

bootstrap();

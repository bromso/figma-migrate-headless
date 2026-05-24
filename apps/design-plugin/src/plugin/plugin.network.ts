import { PLUGIN, UI } from "@repo/common/networkSides";
import {
  getSelectedComponentInfo,
  listPublishedCollections,
  readMappingFromComponent,
  sampleVariantInfoFromSelection,
  saveMappingToComponent,
} from "./author-handlers";
import { applyPlans, getCurrentScopeInfo, scanScope } from "./consumer-handlers";

export const PLUGIN_CHANNEL = PLUGIN.channelBuilder()
  .emitsTo(UI, (message) => {
    figma.ui.postMessage(message);
  })
  .receivesFrom(UI, (next) => {
    const listener: MessageEventHandler = (event) => next(event);
    figma.ui.on("message", listener);
    return () => figma.ui.off("message", listener);
  })
  .startListening();

// --- Author
PLUGIN_CHANNEL.registerMessageHandler("getSelectedComponentInfo", getSelectedComponentInfo);
PLUGIN_CHANNEL.registerMessageHandler("readMappingFromComponent", readMappingFromComponent);
PLUGIN_CHANNEL.registerMessageHandler("saveMappingToComponent", saveMappingToComponent);
PLUGIN_CHANNEL.registerMessageHandler(
  "sampleVariantInfoFromSelection",
  sampleVariantInfoFromSelection
);
PLUGIN_CHANNEL.registerMessageHandler("listPublishedCollections", listPublishedCollections);

// --- Consumer
PLUGIN_CHANNEL.registerMessageHandler("getCurrentScopeInfo", getCurrentScopeInfo);
PLUGIN_CHANNEL.registerMessageHandler("scanScope", scanScope);
PLUGIN_CHANNEL.registerMessageHandler("applyPlans", applyPlans);

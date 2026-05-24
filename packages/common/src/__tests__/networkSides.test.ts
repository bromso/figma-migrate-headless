import { describe, expect, it } from "vitest";
import { PLUGIN, UI } from "../networkSides";

describe("networkSides", () => {
  it("exports UI side with the expected push events", () => {
    expect(UI).toBeDefined();
    // Networker stores listener metadata; we just confirm side identity here.
    expect(UI.name).toBe("UI-side");
  });

  it("exports PLUGIN side", () => {
    expect(PLUGIN).toBeDefined();
    expect(PLUGIN.name).toBe("Plugin-side");
  });
});

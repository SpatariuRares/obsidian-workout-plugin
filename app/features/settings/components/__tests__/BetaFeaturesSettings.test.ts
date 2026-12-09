/** @jest-environment jsdom */
import { mockSettingNamed } from "obsidian";
import { BetaFeaturesSettings } from "@app/features/settings/components/BetaFeaturesSettings";
import { renderSettingDefinitions } from "@app/features/settings/renderSettingDefinitions";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import { t } from "@app/i18n";
import type WorkoutChartsPlugin from "main";

function setup(betaFeatures: Record<string, boolean> = {}) {
  const eventBus = new WorkoutEventBus();
  const events: unknown[] = [];
  eventBus.on("settings:changed", (payload) => events.push(payload));
  const plugin = {
    settings: { betaFeatures },
    saveSettings: jest.fn().mockResolvedValue(undefined),
    eventBus,
  };
  const container = document.createElement("div");
  renderSettingDefinitions(
    container,
    new BetaFeaturesSettings(plugin as unknown as WorkoutChartsPlugin).definitions(),
  );
  return { plugin, container, events };
}

describe("BetaFeaturesSettings", () => {
  it("turns the week label on, saves it and tells the blocks", async () => {
    const { plugin, container, events } = setup();

    expect(container.textContent).toContain(t("settings.sections.beta"));
    await mockSettingNamed(container, t("settings.beta.weekLabel.name"))
      .component("toggle")
      .change(true as never);

    expect(plugin.settings.betaFeatures).toEqual({ weekLabel: true });
    expect(plugin.saveSettings).toHaveBeenCalled();
    expect(events).toEqual([
      { key: "betaFeatures", previousValue: {}, newValue: { weekLabel: true } },
    ]);
  });

  it("shows no section while no feature is in beta", () => {
    jest.isolateModules(() => {
      jest.doMock("@app/services/features/BetaFeatures", () => ({
        ...jest.requireActual("@app/services/features/BetaFeatures"),
        BETA_FEATURES: [],
      }));
      const { BetaFeaturesSettings: Section } = jest.requireActual<
        typeof import("@app/features/settings/components/BetaFeaturesSettings")
      >("@app/features/settings/components/BetaFeaturesSettings");
      const plugin = { settings: { betaFeatures: {} } };

      expect(new Section(plugin as unknown as WorkoutChartsPlugin).definitions()).toEqual([]);
    });
  });
});

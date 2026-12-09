/** @jest-environment jsdom */
import { BetaFeaturesSettings } from "@app/features/settings/components/BetaFeaturesSettings";
import { renderSettingDefinitions } from "@app/features/settings/renderSettingDefinitions";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import { t } from "@app/i18n";
import type WorkoutChartsPlugin from "main";

/** The features in beta for a test: the real list unless a test empties it */
let mockBetaFeatures: readonly string[] | undefined;
jest.mock("@app/services/features/BetaFeatures", () => {
  const actual = jest.requireActual<typeof import("@app/services/features/BetaFeatures")>(
    "@app/services/features/BetaFeatures",
  );
  return {
    ...actual,
    get BETA_FEATURES() {
      return mockBetaFeatures ?? actual.BETA_FEATURES;
    },
  };
});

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
  afterEach(() => {
    mockBetaFeatures = undefined;
  });

  it("shows a toggle for each beta feature", () => {
    const { container } = setup();

    expect(container.textContent).toContain(t("settings.sections.beta"));
    expect(container.textContent).toContain(t("settings.beta.unmatchedExerciseNames.name"));
  });

  it("shows no section while no feature is in beta", () => {
    mockBetaFeatures = [];
    const { container } = setup();

    expect(container.textContent).not.toContain(t("settings.sections.beta"));
  });
});

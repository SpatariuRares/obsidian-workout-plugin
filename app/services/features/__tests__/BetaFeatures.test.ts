import {
  BETA_FEATURES,
  betaEnabled,
  type BetaFeature,
} from "@app/services/features/BetaFeatures";
import { DEFAULT_SETTINGS } from "@app/constants/defaults.constants";
import en from "@app/i18n/locales/en.json";

/** No feature is in beta right now: the checks are tested on a made-up id */
const feature = "someFeature" as BetaFeature;

describe("betaEnabled", () => {
  it("is on unless the user turned it off", () => {
    // A new install and an update alike: nothing saved for the feature yet
    expect(betaEnabled(DEFAULT_SETTINGS, feature)).toBe(true);
    expect(betaEnabled({ betaFeatures: { someFeature: true } }, feature)).toBe(true);
    expect(betaEnabled({ betaFeatures: { someFeature: false } }, feature)).toBe(false);
  });

  it("treats settings saved before beta features existed as all on", () => {
    expect(betaEnabled({} as never, feature)).toBe(true);
  });

  it("keeps a feature turned off on another one's change", () => {
    const betaFeatures = { someFeature: false, otherFeature: true };
    expect(betaEnabled({ betaFeatures }, feature)).toBe(false);
  });

  it("has a name and a description for every beta feature", () => {
    const beta = en.settings.beta as unknown as Record<string, { name?: string; desc?: string }>;
    for (const id of BETA_FEATURES as readonly string[]) {
      expect(beta[id]?.name).toBeTruthy();
      expect(beta[id]?.desc).toBeTruthy();
    }
  });
});

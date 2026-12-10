/** @jest-environment jsdom */
jest.mock("obsidian", () => {
  const actual = jest.requireActual("obsidian");
  const { pickModalMock } = jest.requireActual(
    "@app/features/modals/base/__tests__/wizardHarness",
  );
  return { ...actual, Modal: pickModalMock() };
});
import { InsertTimerModal } from "@app/features/timer/modals/InsertTimerModal";
import { timerBlock } from "@app/features/timer/timerBlock";
import {
  TIMER_TYPE,
  type EmbeddedTimerParams,
  type TimerPresetConfig,
} from "@app/features/timer/types";
import {
  openWizard,
  pickWizard,
} from "@app/features/modals/base/__tests__/wizardHarness";
import { t } from "@app/i18n";

const PRESETS: Record<string, TimerPresetConfig> = {
  Tabata: {
    name: "Tabata",
    type: TIMER_TYPE.INTERVAL,
    duration: 20,
    rest: 10,
    rounds: 8,
    showControls: true,
    sound: true,
  },
};
const EXTRAS = { settings: { timerPresets: PRESETS } };

function pickTimer(initial?: EmbeddedTimerParams) {
  return pickWizard((app, plugin) => InsertTimerModal.pick(app, plugin, initial), EXTRAS);
}

describe("InsertTimerModal pick mode", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("resolves the block's parameters without an id and writes nothing", async () => {
    const wizard = pickTimer();
    wizard.field(t("modal.duration")).value = "45";
    wizard.next();
    wizard.button(t("modal.buttons.insertTimer"))!.click();

    const picked = await wizard.result;
    expect(picked).toMatchObject({ type: TIMER_TYPE.COUNTDOWN, duration: 45 });
    expect(picked).not.toHaveProperty("id");
    expect(wizard.inserted).toEqual([]);
    expect(wizard.contentEl.isConnected).toBe(false);
  });

  it("resolves null on cancel", async () => {
    const wizard = pickTimer();
    wizard.button(t("modal.buttons.cancel"))!.click();

    await expect(wizard.result).resolves.toBeNull();
    expect(wizard.inserted).toEqual([]);
  });

  it("opens prefilled with an interval timer's durations and preset", async () => {
    const initial: EmbeddedTimerParams = {
      preset: "Tabata",
      type: TIMER_TYPE.INTERVAL,
      work: 30,
      rest: 15,
      rounds: 6,
      exercise: "Burpees",
      showControls: false,
      sound: false,
    };
    const wizard = pickTimer({ ...initial, id: "timer-old" });
    expect(wizard.field(t("modal.work")).value).toBe("30");
    wizard.next();
    wizard.button(t("modal.buttons.insertTimer"))!.click();

    await expect(wizard.result).resolves.toMatchObject(initial);
  });

  it("keeps a preset that is no longer saved", async () => {
    const wizard = pickTimer({ preset: "Deleted", type: TIMER_TYPE.COUNTDOWN, duration: 60 });
    wizard.next();
    wizard.button(t("modal.buttons.insertTimer"))!.click();

    await expect(wizard.result).resolves.toMatchObject({ preset: "Deleted", duration: 60 });
  });

  it("still writes the block into the editor when inserting, the picked parameters plus an id", async () => {
    const insert = openWizard(InsertTimerModal, EXTRAS);
    insert.field(t("modal.duration")).value = "45";
    insert.next();
    insert.button(t("modal.buttons.insertTimer"))!.click();
    expect(insert.inserted).toHaveLength(1);
    document.body.innerHTML = "";

    const wizard = pickTimer();
    wizard.field(t("modal.duration")).value = "45";
    wizard.next();
    wizard.button(t("modal.buttons.insertTimer"))!.click();
    const picked = await wizard.result;

    expect(insert.inserted[0].replace(/^id: .*\n/m, "").trimEnd()).toBe(
      timerBlock.serialize(picked!),
    );
  });
});

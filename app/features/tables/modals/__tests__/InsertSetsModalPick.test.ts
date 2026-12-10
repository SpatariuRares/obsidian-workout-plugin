/** @jest-environment jsdom */
jest.mock("obsidian", () => {
  const actual = jest.requireActual("obsidian");
  const { pickModalMock } = jest.requireActual(
    "@app/features/modals/base/__tests__/wizardHarness",
  );
  return { ...actual, Notice: jest.fn(), Modal: pickModalMock() };
});
import { InsertSetsModal } from "@app/features/tables/modals/InsertSetsModal";
import { setsBlock, type EmbeddedSetsParams } from "@app/features/tables/setsBlock";
import {
  openWizard,
  pickWizard,
} from "@app/features/modals/base/__tests__/wizardHarness";
import { defaultProtocolEntries } from "@app/services/protocols/ProtocolCatalog";
import { LocalizationService, t } from "@app/i18n";

beforeAll(() => {
  LocalizationService.initialize({} as never);
});

const EXTRAS = {
  settings: { weightUnit: "kg", customProtocols: defaultProtocolEntries() },
};

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function pickSets(initial?: EmbeddedSetsParams) {
  return pickWizard((app, plugin) => InsertSetsModal.pick(app, plugin, initial), EXTRAS);
}

describe("InsertSetsModal pick mode", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("resolves the block's parameters without an id and writes nothing", async () => {
    const wizard = pickSets();
    type(wizard.exercise(), "Squat");
    wizard.next();
    type(wizard.field(t("modal.labels.plannedSets")), "5");
    wizard.next();
    type(wizard.field(t("sets.restLabel")), "120");
    wizard.button(t("modal.buttons.addToDay"))!.click();

    await expect(wizard.result).resolves.toEqual({
      exercise: "Squat",
      sets: 5,
      rest: 120,
    });
    expect(wizard.inserted).toEqual([]);
    expect(wizard.contentEl.isConnected).toBe(false);
  });

  it("confirms with its own button and never shows the open note as the workout", () => {
    const wizard = pickSets();
    const workout = [
      ...wizard.panel("exercise").querySelectorAll<HTMLInputElement>("input[type='text']"),
    ].find((input) => input.placeholder !== "" && input !== wizard.exercise());
    expect(workout?.placeholder).toBe(t("sets.workoutPlaceholderPick"));
    type(wizard.exercise(), "Squat");
    wizard.next();
    wizard.next();

    expect(wizard.button(t("modal.buttons.insertSets"))).toBeUndefined();
    expect(wizard.button(t("modal.buttons.addToDay"))).toBeDefined();
    const text = wizard.contentEl.textContent ?? "";
    expect(text).not.toContain("Leg day");
    expect(text).toContain(t("sets.wizard.workoutDefaultPick"));
  });

  it("resolves null on cancel", async () => {
    const wizard = pickSets();
    type(wizard.exercise(), "Squat");
    wizard.button(t("modal.buttons.cancel"))!.click();

    await expect(wizard.result).resolves.toBeNull();
    expect(wizard.inserted).toEqual([]);
  });

  it("opens prefilled with a single exercise's parameters", async () => {
    const initial: EmbeddedSetsParams = {
      exercise: "Bench Press",
      protocol: "drop_set",
      workout: "Upper A",
      sets: 4,
      warmups: 2,
      targetWeight: 85,
      targetReps: 8,
      rest: 90,
    };
    const wizard = pickSets({ ...initial, id: "ws-old" });
    expect(wizard.exercise().value).toBe("Bench Press");
    wizard.next();
    wizard.next();
    wizard.button(t("modal.buttons.addToDay"))!.click();

    await expect(wizard.result).resolves.toEqual(initial);
  });

  it("opens prefilled with a superset's parameters", async () => {
    const initial: EmbeddedSetsParams = {
      exercises: ["Bench Press", "Bent Over Row"],
      protocol: "superset",
      sets: 3,
      restBetween: 30,
      rest: 120,
    };
    const wizard = pickSets(initial);
    wizard.next();
    wizard.next();
    wizard.button(t("modal.buttons.addToDay"))!.click();

    await expect(wizard.result).resolves.toEqual(initial);
  });

  it("still writes the block into the editor when inserting, the picked parameters plus an id", async () => {
    const insert = openWizard(InsertSetsModal, EXTRAS);
    type(insert.exercise(), "Squat");
    insert.next();
    insert.next();
    insert.button(t("modal.buttons.insertSets"))!.click();
    expect(insert.inserted).toHaveLength(1);
    document.body.innerHTML = "";

    const wizard = pickSets();
    type(wizard.exercise(), "Squat");
    wizard.next();
    wizard.next();
    wizard.button(t("modal.buttons.addToDay"))!.click();
    const picked = await wizard.result;

    expect(insert.inserted[0].replace(/^id: .*\n/m, "").trimEnd()).toBe(setsBlock.serialize(picked!));
  });
});

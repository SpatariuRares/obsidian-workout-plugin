/** @jest-environment jsdom */
jest.mock("obsidian", () => {
  const actual = jest.requireActual("obsidian");
  const { pickModalMock } = jest.requireActual(
    "@app/features/modals/base/__tests__/wizardHarness",
  );
  return { ...actual, Modal: pickModalMock() };
});
import { InsertChartModal } from "@app/features/charts/modals/InsertChartModal";
import { chartBlock } from "@app/features/charts/chartBlock";
import {
  CHART_DATA_TYPE,
  CHART_TYPE,
  type EmbeddedChartParams,
} from "@app/features/charts/types";
import {
  openWizard,
  pickWizard,
} from "@app/features/modals/base/__tests__/wizardHarness";
import { t } from "@app/i18n";

const EXTRAS = {
  settings: { defaultExactMatch: false },
  getExerciseDefinitionService: () => ({
    getExerciseNames: async () => [],
    getExerciseDefinitions: async () => [],
    getExerciseDefinition: async () => null,
  }),
};

function pickChart(initial?: EmbeddedChartParams) {
  return pickWizard((app, plugin) => InsertChartModal.pick(app, plugin, initial), EXTRAS);
}

function chooseExerciseChart(wizard: ReturnType<typeof pickChart>, exercise: string) {
  [...wizard.panel("chartType").querySelectorAll("button")]
    .find((b) => b.textContent === t("modal.selectOptions.specificExercise"))!
    .click();
  wizard.next();
  wizard.panel("data").querySelector<HTMLInputElement>("input[type='text']")!.value = exercise;
  wizard.next();
}

describe("InsertChartModal pick mode", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("resolves the block's parameters without an id and writes nothing", async () => {
    const wizard = pickChart();
    chooseExerciseChart(wizard, "Squat");
    wizard.button(t("modal.buttons.addToDay"))!.click();

    const picked = await wizard.result;
    expect(picked).toMatchObject({ chartType: CHART_TYPE.EXERCISE, exercise: "Squat" });
    expect(picked).not.toHaveProperty("id");
    expect(wizard.inserted).toEqual([]);
    expect(wizard.contentEl.isConnected).toBe(false);
  });

  it("confirms with its own button, not Insert", () => {
    const wizard = pickChart();
    wizard.next();
    wizard.next();

    expect(wizard.button(t("modal.buttons.addToDay"))).toBeDefined();
    expect(wizard.button(t("modal.buttons.insertChart"))).toBeUndefined();
  });

  it("never names the open note: no current-note toggle or hint, so the block measures its own note", async () => {
    const wizard = pickChart();
    wizard.next();
    const data = wizard.panel("data");
    const toggleGroup = data.querySelector<HTMLElement>(".workout-target-current-workout")!;
    const info = data.querySelector<HTMLElement>(".workout-target-current-file-info")!;
    expect(toggleGroup.classList.contains("workout-display-none")).toBe(true);
    expect(info.classList.contains("workout-display-none")).toBe(true);

    // Even ticked behind the form's back, it names no note
    const toggle = toggleGroup.querySelector<HTMLInputElement>("input[type='checkbox']")!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change"));
    wizard.next();
    wizard.button(t("modal.buttons.addToDay"))!.click();

    const picked = await wizard.result;
    expect(picked?.chartType).toBe(CHART_TYPE.WORKOUT);
    expect(picked?.workout).toBeUndefined();
  });

  it("still offers the current-note toggle when inserting", () => {
    const insert = openWizard(InsertChartModal, EXTRAS);
    insert.next();
    const toggleGroup = insert
      .panel("data")
      .querySelector<HTMLElement>(".workout-target-current-workout")!;
    expect(toggleGroup.classList.contains("workout-display-none")).toBe(false);
  });

  it("resolves null on cancel", async () => {
    const wizard = pickChart();
    wizard.next();
    wizard.button(t("modal.buttons.cancel"))!.click();

    await expect(wizard.result).resolves.toBeNull();
    expect(wizard.inserted).toEqual([]);
  });

  it("opens prefilled with a chart's type and options", async () => {
    const initial: EmbeddedChartParams = {
      chartType: CHART_TYPE.EXERCISE,
      type: CHART_DATA_TYPE.WEIGHT,
      exercise: "Squat",
      dateRange: 60,
      limit: 20,
      showTrendLine: true,
      showTrend: false,
      showStats: true,
      exactMatch: true,
      title: "Squat weight",
    };
    const wizard = pickChart({ ...initial, id: "chart-old" });
    // The data types are read for the exercise before the type is picked
    await new Promise((resolve) => setTimeout(resolve, 0));
    wizard.next();
    wizard.next();
    wizard.button(t("modal.buttons.addToDay"))!.click();

    await expect(wizard.result).resolves.toEqual(initial);
  });

  it("still writes the block into the editor when inserting, the picked parameters plus an id", async () => {
    const insert = openWizard(InsertChartModal, EXTRAS);
    [...insert.panel("chartType").querySelectorAll("button")]
      .find((b) => b.textContent === t("modal.selectOptions.specificExercise"))!
      .click();
    insert.next();
    insert.panel("data").querySelector<HTMLInputElement>("input[type='text']")!.value = "Squat";
    insert.next();
    insert.button(t("modal.buttons.insertChart"))!.click();
    expect(insert.inserted).toHaveLength(1);
    document.body.innerHTML = "";

    const wizard = pickChart();
    chooseExerciseChart(wizard, "Squat");
    wizard.button(t("modal.buttons.addToDay"))!.click();
    const picked = await wizard.result;

    expect(insert.inserted[0].replace(/^id: .*\n/m, "").trimEnd()).toBe(
      chartBlock.serialize(picked!),
    );
  });
});

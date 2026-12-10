/** @jest-environment jsdom */

import { EmbeddedSetsView } from "@app/features/tables/views/EmbeddedSetsView";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import { EventAwareRenderChild } from "@app/services/core/EventAwareRenderChild";
import { localDay } from "@app/services/history/TrainingHistory";
import { createObsidianContainer } from "@app/components/__tests__/obsidianDomMocks";
import { setsRefreshFilter, type EmbeddedSetsParams } from "@app/features/tables/setsBlock";
import type { ParameterDefinition } from "@app/types/ExerciseTypes";
import type { LogEntryInput, WorkoutLogData } from "@app/types/WorkoutLogData";
import { logRow } from "@app/types/__tests__/logRow";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { defaultProtocolEntries } from "@app/services/protocols/ProtocolCatalog";
import { LocalizationService, t } from "@app/i18n";
import { Notice } from "obsidian";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";

/** The exercise pages the sheet's plugin knows */
function exerciseLibrary(notes: ConstructorParameters<typeof FakeVault>[0] = {}) {
  const library = new ExerciseLibrary(new FakeVault(notes).app as never, {
    exerciseFolderPath: "Exercises",
  });
  library.watch(() => {});
  return library;
}

// Obsidian's global: a fragment with createEl/createSpan
(globalThis as unknown as Record<string, unknown>).createFragment = () => createObsidianContainer();
/** The "set removed" notice's content, and whether it was hidden */
const notices: { message: HTMLElement; hidden: boolean }[] = [];
(Notice as unknown as jest.Mock).mockImplementation((message: unknown) => {
  const shown = { message: message as HTMLElement, hidden: false };
  if (message instanceof HTMLElement) notices.push(shown);
  return { hide: () => (shown.hidden = true) };
});

interface TimerState {
  params: unknown;
  started: number;
  startCalls: number;
}
const timers: TimerState[] = [];
jest.mock("@app/features/timer/views/EmbeddedTimerView", () => ({
  EmbeddedTimerView: class {
    state: TimerState = { params: undefined, started: 0, startCalls: 0 };
    constructor() {
      timers.push(this.state);
    }
    createTimer(_el: HTMLElement, params: unknown) {
      this.state.params = params;
    }
    configure(params: unknown) {
      this.state.params = params;
    }
    reset() {
      this.state.started = 0;
    }
    start() {
      this.state.started++;
      this.state.startCalls++;
    }
    isTimerRunning() {
      return this.state.started > 0;
    }
    destroy() {}
  },
}));

const NOTE_PATH = "Workouts/Push Day.md";
const STRENGTH: ParameterDefinition[] = [
  { key: "reps", label: "Reps", type: "number", required: true, min: 0 },
  { key: "weight", label: "Weight", type: "number", required: true, min: 0 },
];

const today = localDay(new Date());
const set = (
  weight: number,
  reps: number,
  day = today,
  extra: Partial<WorkoutLogData> = {},
): WorkoutLogData =>
  logRow({ date: `${day}T10:00:00`, reps, weight, workout: "Push Day", ...extra });

function setup(
  rows: WorkoutLogData[],
  params: EmbeddedSetsParams = { exercise: "Bench Press", sets: 3 },
  editBlock?: () => void,
  parameters: ParameterDefinition[] | ((exercise: string) => ParameterDefinition[]) = STRENGTH,
  settings: { showProgramWeek?: boolean } = {},
  library: ExerciseLibrary = exerciseLibrary(),
) {
  const eventBus = new WorkoutEventBus();
  const added: LogEntryInput[] = [];
  const updated: LogEntryInput[] = [];
  const deleted: WorkoutLogData[] = [];
  const reads = { count: 0 };
  const plugin = {
    app: { vault: { getAbstractFileByPath: () => null } },
    settings: {
      ...settings,
      weightUnit: "kg",
      weightIncrement: 2.5,
      achievedTargets: {},
      customProtocols: defaultProtocolEntries(),
    },
    saveSettings: async () => {},
    eventBus,
    getWorkoutLogData: async () => {
      reads.count++;
      return rows;
    },
    getExerciseDefinitionService: () => ({
      getParametersForExercise: async (ex: string) =>
        typeof parameters === "function" ? parameters(ex) : parameters,
    }),
    getExerciseLibrary: () => library,
    addWorkoutLogEntry: async (entry: LogEntryInput, options: { timestamp?: number } = {}) => {
      added.push(entry);
      const timestamp = options.timestamp ?? Date.now() + added.length;
      rows.push({
        date: new Date().toISOString(),
        ...entry,
        volume: entry.reps * entry.weight,
        timestamp,
      } as WorkoutLogData);
      rows.sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
      eventBus.emit({
        type: "log:added",
        payload: {
          entry: rows[rows.length - 1],
          context: { exercise: entry.exercise, workout: entry.workout },
        },
      });
    },
    updateWorkoutLogEntry: async (previous: WorkoutLogData, entry: LogEntryInput) => {
      updated.push(entry);
      const next = { ...previous, ...entry } as WorkoutLogData;
      rows[rows.indexOf(previous)] = next;
      eventBus.emit({ type: "log:updated", payload: { previous, updated: next } });
    },
    deleteWorkoutLogEntry: async (entry: WorkoutLogData) => {
      deleted.push(entry);
      rows.splice(rows.indexOf(entry), 1);
      eventBus.emit({
        type: "log:deleted",
        payload: { entry, context: { exercise: entry.exercise, workout: entry.workout } },
      });
    },
  } as unknown as WorkoutPluginContext;

  const el = createObsidianContainer();
  const view = new EmbeddedSetsView(plugin, new Map());
  const editAction = editBlock && {
    label: t("sets.editBlock"),
    icon: "pencil",
    edits: true,
    run: editBlock,
  };
  const child = view.createSets(el, params, NOTE_PATH, editAction);
  child.load();
  // As CodeBlockProcessorService: one draw, then one on every log change
  void child.render();
  new EventAwareRenderChild(el, eventBus, setsRefreshFilter(params, library), () =>
    child.render(),
  ).load();
  return { el, view, child, plugin, added, updated, deleted, eventBus, reads };
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
const rowsOf = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>(".workout-sets-row"));
const inputsOf = (row: HTMLElement) =>
  Array.from(row.querySelectorAll<HTMLInputElement>(".workout-number-field-input"));
const check = (row: HTMLElement) =>
  row.querySelector<HTMLButtonElement>("button.workout-check-toggle")!;
const type = (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event("input"));
};

beforeEach(() => {
  notices.length = 0;
  timers.length = 0;
});

describe("EmbeddedSetsView", () => {
  it("shows today's sets as logged and the rest with last time's values as hints", async () => {
    const { el } = setup([
      set(60, 10, "2020-01-01"),
      set(80, 8, "2020-01-01"),
      set(77.5, 7, "2020-01-01"),
      set(62.5, 10),
    ]);
    await flush();

    const rows = rowsOf(el);
    expect(rows).toHaveLength(3);
    expect(rows[0].classList.contains("is-logged")).toBe(true);
    expect(rows[0].textContent).toContain("62.5");
    expect(inputsOf(rows[1]).map((i) => i.placeholder)).toEqual(["8", "80"]);
    expect(inputsOf(rows[2]).map((i) => i.placeholder)).toEqual(["7", "77.5"]);
    expect(el.textContent).toContain(t("sets.progress", { done: 1, sets: 3 }));
    expect(el.textContent).toContain(
      t("sets.lastTime", { date: "01/01", sets: "60 kg × 10 · 80 kg × 8 · 77.5 kg × 7" }),
    );
  });

  it("logs an untouched row as last time, in this note's workout", async () => {
    const { el, added } = setup([set(80, 8, "2020-01-01")], {
      exercise: "Bench Press",
      sets: 2,
    });
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();

    expect(added).toEqual([
      expect.objectContaining({
        exercise: "Bench Press",
        workout: "Push Day",
        reps: 8,
        weight: 80,
        protocol: "standard",
        origine: "[[Push Day]]",
      }),
    ]);
    expect(rowsOf(el)[0].classList.contains("is-logged")).toBe(true);
    expect(rowsOf(el)).toHaveLength(2);
  });

  it("gives the note the block is written in an id and logs the set with it", async () => {
    const { el, added, plugin } = setup([set(80, 8, "2020-01-01")]);
    const vault = new FakeVault({ [NOTE_PATH]: {} });
    Object.assign(plugin, { app: vault.app });
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();
    check(rowsOf(el)[1]).click();
    await flush();

    const id = vault.frontmatter(NOTE_PATH)?.id;
    expect(id).toEqual(expect.any(String));
    expect(added).toEqual([
      expect.objectContaining({ workout: "Push Day", workoutId: id }),
      expect.objectContaining({ workout: "Push Day", workoutId: id }),
    ]);
  });

  it("logs a block naming another workout without the note's id", async () => {
    const { el, added, plugin } = setup([], { exercise: "Bench Press", workout: "Legs", sets: 1 });
    const vault = new FakeVault({ [NOTE_PATH]: { id: "w1" } });
    Object.assign(plugin, { app: vault.app });
    await flush();

    type(inputsOf(rowsOf(el)[0])[0], "8");
    type(inputsOf(rowsOf(el)[0])[1], "80");
    check(rowsOf(el)[0]).click();
    await flush();

    expect(added).toEqual([expect.objectContaining({ workout: "Legs" })]);
    expect(added[0].workoutId).toBeUndefined();
  });

  it("logs a block named by an alias under the exercise page's name, with the page's last time", async () => {
    const { el, added } = setup(
      [set(60, 10, "2020-01-01", { exercise: "Seated Cable Row" })],
      { exercise: "Low row neutral grip", sets: 2 },
      undefined,
      STRENGTH,
      {},
      exerciseLibrary({ "Exercises/Seated Cable Row.md": { aliases: ["Low row neutral grip"] } }),
    );
    await flush();
    expect(inputsOf(rowsOf(el)[0]).map((i) => i.placeholder)).toEqual(["10", "60"]);

    check(rowsOf(el)[0]).click();
    await flush();

    expect(added).toEqual([expect.objectContaining({ exercise: "Seated Cable Row" })]);
    expect(rowsOf(el)[0].classList.contains("is-logged")).toBe(true);
  });

  it("logs a block named by a name two pages claim as typed, with a notice naming both files", async () => {
    // Real English text, so the notice is checked with the files it names
    LocalizationService.initialize({} as never);
    const { el, added } = setup(
      [],
      { exercise: "Low row", sets: 1, targetReps: 10, targetWeight: 60 },
      undefined,
      STRENGTH,
      {},
      exerciseLibrary({
        "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
        "Exercises/Machine Row.md": { aliases: ["Low row"] },
      }),
    );
    await flush();
    (Notice as unknown as jest.Mock).mockClear();

    check(rowsOf(el)[0]).click();
    await flush();

    expect(added).toEqual([expect.objectContaining({ exercise: "Low row" })]);
    expect(Notice).toHaveBeenCalledWith(
      t("modal.notices.exerciseNameConflict", {
        name: "Low row",
        pages: "Exercises/Machine Row.md, Exercises/Seated Cable Row.md",
      }),
    );
  });

  it("draws once per logged set, on the log's event", async () => {
    const { el, reads } = setup([], { exercise: "Bench Press", sets: 2, targetReps: 8, targetWeight: 80 });
    await flush();
    const before = reads.count;

    check(rowsOf(el)[0]).click();
    await flush();

    expect(reads.count).toBe(before + 1);
  });

  it("keeps what is typed in other rows when a set is logged", async () => {
    const { el, added } = setup([], { exercise: "Bench Press", sets: 3, targetReps: 8 });
    await flush();

    const [reps2, weight2] = inputsOf(rowsOf(el)[1]);
    type(reps2, "6");
    type(weight2, "90");
    const [, weight1] = inputsOf(rowsOf(el)[0]);
    type(weight1, "85");
    check(rowsOf(el)[0]).click();
    await flush();

    expect(added[0]).toMatchObject({ reps: 8, weight: 85 });
    expect(inputsOf(rowsOf(el)[1]).map((i) => i.value)).toEqual(["6", "90"]);
  });

  it("keeps every row as typed when a set can't be saved", async () => {
    const { el, plugin } = setup([], { exercise: "Bench Press", sets: 3, targetReps: 8 });
    plugin.addWorkoutLogEntry = () => Promise.reject(new Error("disk full"));
    await flush();

    type(inputsOf(rowsOf(el)[0])[1], "85");
    type(inputsOf(rowsOf(el)[1])[1], "90");
    check(rowsOf(el)[0]).click();
    await flush();

    expect(rowsOf(el).filter((row) => row.classList.contains("is-logged"))).toHaveLength(0);
    expect(inputsOf(rowsOf(el)[0]).map((i) => i.value)).toEqual(["", "85"]);
    expect(inputsOf(rowsOf(el)[1]).map((i) => i.value)).toEqual(["", "90"]);
  });

  it("keeps a set logged, and the rows as typed, when it can't be taken back", async () => {
    const logged = set(80, 8);
    const { el, plugin } = setup([logged], { exercise: "Bench Press", sets: 3 });
    plugin.deleteWorkoutLogEntry = () => Promise.reject(new Error("disk full"));
    await flush();

    type(inputsOf(rowsOf(el)[1])[1], "90");
    check(rowsOf(el)[0]).click();
    await flush();

    expect(rowsOf(el)[0].classList.contains("is-logged")).toBe(true);
    expect(rowsOf(el)).toHaveLength(3);
    expect(inputsOf(rowsOf(el)[1]).map((i) => i.value)).toEqual(["", "90"]);
  });

  it("shows why a row can't be logged and logs nothing", async () => {
    const { el, added } = setup([]);
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();

    expect(added).toEqual([]);
    expect(rowsOf(el)[0].querySelector(".workout-field-error")).not.toBeNull();
    expect(inputsOf(rowsOf(el)[0])[0].getAttribute("aria-invalid")).toBe("true");
  });

  it("logs the protocol and notes set in the row's details", async () => {
    const { el, added } = setup([], { exercise: "Bench Press", sets: 1, targetReps: 8, targetWeight: 80 });
    await flush();

    rowsOf(el)[0].querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
    await flush();
    const chips = Array.from(rowsOf(el)[0].querySelectorAll<HTMLButtonElement>(".workout-chip"));
    expect(chips[0].getAttribute("aria-pressed")).toBe("true");
    chips[2].click();
    await flush();
    const notes = rowsOf(el)[0].querySelector<HTMLTextAreaElement>("textarea")!;
    notes.value = "slow negatives";
    notes.dispatchEvent(new Event("input"));
    check(rowsOf(el)[0]).click();
    await flush();

    expect(added[0]).toMatchObject({ notes: "slow negatives" });
    expect(added[0].protocol).not.toBe("standard");
    expect(added[0].protocol).toBeTruthy();
  });

  it("suggests the protocol of the same set last time", async () => {
    const { el, added } = setup([set(80, 12, "2020-01-01", { protocol: "drop_set" })], {
      exercise: "Bench Press",
      sets: 1,
    });
    await flush();

    expect(rowsOf(el)[0].querySelector(".workout-protocol-badge")).not.toBeNull();
    check(rowsOf(el)[0]).click();
    await flush();
    expect(added[0].protocol).toBe("drop_set");
  });

  it("adds a row with the add button", async () => {
    const { el } = setup([], { exercise: "Bench Press", sets: 2 });
    await flush();

    const add = Array.from(el.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(t("sets.addSet")),
    )!;
    add.click();
    await flush();

    expect(rowsOf(el)).toHaveLength(3);
  });

  it("removes a row added with the add button, keeping the drafts of the others", async () => {
    const { el, added } = setup([], { exercise: "Bench Press", sets: 1 });
    await flush();
    const addSet = () =>
      Array.from(el.querySelectorAll("button"))
        .find((b) => b.textContent?.includes(t("sets.addSet")))!
        .click();
    const removeButton = (row: HTMLElement) =>
      row.querySelector<HTMLButtonElement>(`button[aria-label="${t("sets.removeSet")}"]`) ??
      undefined;
    const openDetails = async (row: HTMLElement) => {
      row.querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
      await flush();
    };
    addSet();
    await flush();
    addSet();
    await flush();
    const third = inputsOf(rowsOf(el)[2]);
    third[0].value = "5";
    third[0].dispatchEvent(new Event("input"));

    // A planned row has no remove
    await openDetails(rowsOf(el)[0]);
    expect(removeButton(rowsOf(el)[0])).toBeUndefined();

    await openDetails(rowsOf(el)[1]);
    removeButton(rowsOf(el)[1])!.click();
    await flush();

    expect(rowsOf(el)).toHaveLength(2);
    expect(inputsOf(rowsOf(el)[1])[0].value).toBe("5");
    expect(added).toEqual([]);
  });

  it("takes a logged set back with its tick: deleted, and its row to fill in with its values", async () => {
    const logged = set(80, 8);
    const { el, added, deleted } = setup([logged]);
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();

    expect(deleted).toEqual([logged]);
    expect(rowsOf(el)).toHaveLength(3);
    expect(rowsOf(el)[0].classList.contains("is-logged")).toBe(false);
    expect(inputsOf(rowsOf(el)[0]).map((input) => input.value)).toEqual(["8", "80"]);

    check(rowsOf(el)[0]).click();
    await flush();
    expect(added[0]).toMatchObject({ reps: 8, weight: 80 });
  });

  it("offers to undo a removed set, putting the very set back in its place", async () => {
    const first = set(80, 8, today, {
      timestamp: 1,
      protocol: "drop_set",
      notes: "easy",
      workoutId: "w1",
    });
    const second = set(85, 6, today, { timestamp: 2 });
    const { el, added, deleted, plugin } = setup([first, second]);
    // The note the set was logged from
    Object.assign(plugin, { app: new FakeVault({ [NOTE_PATH]: { id: "w1" } }).app });
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();
    expect(deleted).toEqual([first]);
    expect(notices[0].message.textContent).toContain(t("sets.setRemoved", { set: 1 }));

    notices[0].message.querySelector<HTMLButtonElement>("button")!.click();
    await flush();

    expect(notices[0].hidden).toBe(true);
    expect(added[0]).toMatchObject({
      reps: 8,
      weight: 80,
      protocol: "drop_set",
      notes: "easy",
      workoutId: "w1",
    });
    const rows = rowsOf(el);
    expect(rows.filter((row) => row.classList.contains("is-logged"))).toHaveLength(2);
    expect(rows[0].textContent).toContain("80");
    // The draft went back with the set: one row to fill in, empty
    expect(rows).toHaveLength(3);
    expect(inputsOf(rows[2]).map((input) => input.value)).toEqual(["", ""]);
  });

  it("does nothing on undo when the row was ticked again", async () => {
    const { el, added } = setup([set(80, 8)]);
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();
    check(rowsOf(el)[0]).click();
    await flush();
    notices[0].message.querySelector<HTMLButtonElement>("button")!.click();
    await flush();

    expect(added).toHaveLength(1);
  });

  it("stops the rest the removed set started", async () => {
    const { el } = setup([], { exercise: "Bench Press", sets: 3, targetReps: 8, targetWeight: 80, rest: 60 });
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();
    expect(timers[0].started).toBe(1);
    check(rowsOf(el)[0]).click();
    await flush();

    expect(timers[0].started).toBe(0);
  });

  describe("focus and screen readers", () => {
    it("moves the focus to the next row after a tick, and back to the row taken back", async () => {
      const { el } = setup([], { exercise: "Bench Press", sets: 3, targetReps: 8, targetWeight: 80 });
      document.body.appendChild(el);
      await flush();

      check(rowsOf(el)[0]).click();
      await flush();
      expect(document.activeElement).toBe(inputsOf(rowsOf(el)[1])[0]);

      check(rowsOf(el)[0]).click();
      await flush();
      expect(document.activeElement).toBe(inputsOf(rowsOf(el)[0])[0]);
      el.remove();
    });

    it("keeps the focus on the chevron that opened the details", async () => {
      const { el } = setup([], { exercise: "Bench Press", sets: 2 });
      document.body.appendChild(el);
      await flush();

      rowsOf(el)[1].querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
      await flush();

      expect(document.activeElement).toBe(
        rowsOf(el)[1].querySelector(".workout-disclosure-toggle"),
      );
      el.remove();
    });

    it("says the progress after a tick, from a region the redraw keeps", async () => {
      jest.useFakeTimers({ doNotFake: ["setTimeout"] });
      const { el } = setup([], { exercise: "Bench Press", sets: 3, targetReps: 8, targetWeight: 80 });
      await flush();
      const live = el.querySelector('[role="status"]')!;

      check(rowsOf(el)[0]).click();
      await flush();
      await new Promise((r) => setTimeout(r, 60));

      expect(el.querySelector('[role="status"]')).toBe(live);
      expect(live.textContent).toBe(t("sets.progress", { done: 1, sets: 3 }));
      jest.useRealTimers();
    });

    it("says each logged value with its field, since the headers are hidden", async () => {
      const { el } = setup([set(80, 8)]);
      await flush();

      const values = Array.from(rowsOf(el)[0].querySelectorAll(".workout-sets-value"));
      expect(values.map((v) => v.querySelector(".workout-visually-hidden")!.textContent)).toEqual([
        t("sets.valueOfSet", { field: "Reps", set: 1, value: "8" }),
        t("sets.valueOfSet", { field: "Weight (kg)", set: 1, value: "80" }),
      ]);
      expect(el.querySelector(".workout-sets-columns")!.getAttribute("aria-hidden")).toBe("true");
    });

    it("stacks more than two fields, each with its label, and types text with the normal keyboard", async () => {
      const climbing: ParameterDefinition[] = [
        { key: "grade", label: "Grade", type: "string", required: true },
        { key: "attempts", label: "Attempts", type: "number", required: true, min: 1 },
        { key: "sent", label: "Sent", type: "boolean", required: false },
      ];
      const { el } = setup([], { exercise: "Bouldering", sets: 1 }, undefined, climbing);
      await flush();

      expect(el.querySelector(".workout-sets-rows")!.classList.contains("is-stacked")).toBe(true);
      const row = rowsOf(el)[0];
      expect(
        Array.from(row.querySelectorAll(".workout-sets-cell-label")).map((l) => l.textContent),
      ).toEqual(["Grade", "Attempts", "Sent"]);
      expect(inputsOf(row).map((i) => i.getAttribute("inputmode"))).toEqual(["text", "decimal"]);
    });

    it("keeps two fields side by side", async () => {
      const { el } = setup([]);
      await flush();

      expect(el.querySelector(".workout-sets-rows")!.classList.contains("is-stacked")).toBe(false);
    });

    it("groups the protocol chips under their label", async () => {
      const { el } = setup([], { exercise: "Bench Press", sets: 1 });
      await flush();

      rowsOf(el)[0].querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
      await flush();

      const group = rowsOf(el)[0].querySelector('[role="group"]')!;
      const label = el.querySelector(`#${group.getAttribute("aria-labelledby")}`);
      expect(label!.textContent).toBe(t("sets.protocol"));
      expect(group.querySelectorAll(".workout-chip").length).toBeGreaterThan(1);
    });
  });

  it("changes a logged set's protocol and notes in its details, without a modal", async () => {
    const { el, updated } = setup([set(80, 8)]);
    await flush();

    const logged = rowsOf(el)[0];
    logged.querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
    await flush();
    Array.from(rowsOf(el)[0].querySelectorAll<HTMLButtonElement>(".workout-chip"))[2].click();
    await flush();
    expect(updated[0].protocol).not.toBe("standard");
    expect(updated[0]).toMatchObject({ reps: 8, weight: 80 });

    const notes = rowsOf(el)[0].querySelector<HTMLTextAreaElement>("textarea")!;
    notes.value = "felt heavy";
    notes.dispatchEvent(new Event("change"));
    await flush();
    expect(updated[1]).toMatchObject({ notes: "felt heavy", protocol: updated[0].protocol });
    expect(rowsOf(el)[0].classList.contains("is-logged")).toBe(true);
  });

  it("shows a set logged in the other unit as entered, like the table", async () => {
    const { el } = setup([set(100, 5, today, { enteredWeight: 220, enteredUnit: "lb" })]);
    await flush();

    expect(rowsOf(el)[0].textContent).toContain("220 lb");
  });

  it("shows the table's target with its progress", async () => {
    const { el } = setup([set(80, 6, "2020-01-01")], {
      exercise: "Bench Press",
      sets: 1,
      targetReps: 8,
      targetWeight: 80,
    });
    await flush();

    expect(el.querySelector(".workout-target-header")).not.toBeNull();
    expect(el.querySelector(".workout-progress-meter")).not.toBeNull();
  });

  const menuItems = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>(".workout-icon-dropdown-item"));

  it("has the table's ⋮ menu in its top row: go to the exercise, edit this block and its rest timer", async () => {
    const editBlock = jest.fn();
    const { el } = setup([], { exercise: "Bench Press" }, editBlock);
    await flush();

    const header = el.querySelector(".workout-block-header")!;
    expect(header.lastElementChild?.classList.contains("workout-block-menu")).toBe(true);
    expect(menuItems(el).map((item) => item.textContent)).toEqual([
      t("table.gotoExercise"),
      t("sets.editBlock"),
      t("sets.editRestTimer"),
    ]);
    menuItems(el)[1].click();
    expect(editBlock).toHaveBeenCalled();
  });

  it("has no rest timer to edit with rest: 0", async () => {
    const { el } = setup([], { exercise: "Bench Press", rest: 0 }, jest.fn());
    await flush();

    expect(menuItems(el).map((item) => item.textContent)).not.toContain(t("sets.editRestTimer"));
  });

  it("keeps the ⋮ menu with edit when the block names no exercise", async () => {
    const editBlock = jest.fn();
    const { el } = setup([], {}, editBlock);
    await flush();

    expect(menuItems(el).map((item) => item.textContent)).toEqual([t("sets.editBlock")]);
  });

  it("shows the rest timer on top and starts it when a set is logged", async () => {
    const { el } = setup([], { exercise: "Bench Press", sets: 2, targetReps: 8, targetWeight: 80, rest: 90 });
    await flush();

    expect(el.querySelector(".workout-sets-rest")).not.toBeNull();
    expect(timers[0].params).toEqual({ type: "countdown", duration: 90 });
    check(rowsOf(el)[0]).click();
    await flush();
    expect(timers[0].started).toBe(1);
  });

  it("does not rest after the last row to fill in", async () => {
    const { el } = setup([], { exercise: "Bench Press", sets: 1, targetReps: 8, targetWeight: 80, rest: 90 });
    await flush();

    check(rowsOf(el)[0]).click();
    await flush();
    expect(timers[0].started).toBe(0);
  });

  it("has no rest timer with rest: 0", async () => {
    const { el } = setup([], { exercise: "Bench Press", rest: 0 });
    await flush();

    expect(el.querySelector(".workout-sets-rest")).toBeNull();
  });


  it("asks for an exercise when the block has none", async () => {
    const { el } = setup([], {});
    await flush();

    expect(el.textContent).toContain(t("sets.noExercise"));
    expect(el.querySelector(".workout-block-title a")).toBeNull();
  });

  it("renders the exercise title as an internal link", async () => {
    const { el } = setup([], { exercise: "Bench Press" });
    await flush();

    const link = el.querySelector<HTMLAnchorElement>(
      ".workout-block-title a.internal-link.workout-block-title-link",
    );
    expect(link).not.toBeNull();
    expect(link?.textContent).toBe("Bench Press");
  });

  describe("warm-up separation", () => {
    beforeAll(() => LocalizationService.initialize({} as never));

    const numberText = (row: HTMLElement) =>
      row.querySelector(".workout-sets-number")?.firstChild?.textContent;
    const badgeText = (row: HTMLElement) =>
      row.querySelector(".workout-sets-number .workout-protocol-badge")?.textContent;

    it("renders warm-up rows W1, W2 with WU badge above working sets and excludes warm-ups from progress and rest", async () => {
      const { el, added } = setup(
        [
          set(40, 10, "2020-01-01", { protocol: "warmup" }),
          set(80, 8, "2020-01-01"),
        ],
        {
          exercise: "Bench Press",
          warmups: 2,
          sets: 2,
          rest: 90,
        },
      );
      await flush();

      const rows = rowsOf(el);
      expect(rows).toHaveLength(4);
      expect(rows.map(numberText)).toEqual(["W1", "W2", "1", "2"]);
      expect(rows.map(badgeText)).toEqual(["WU", "WU", undefined, undefined]);
      expect(inputsOf(rows[0]).map((i) => i.placeholder)).toEqual(["10", "40"]);
      expect(inputsOf(rows[2]).map((i) => i.placeholder)).toEqual(["8", "80"]);
      expect(el.textContent).toContain(t("sets.progress", { done: 0, sets: 2 }));

      // Ticking W1 logs warmup and does NOT start working rest timer
      check(rows[0]).click();
      await flush();
      expect(added[0].protocol).toBe("warmup");
      expect(timers[0].started).toBe(0);
      expect(el.textContent).toContain(t("sets.progress", { done: 0, sets: 2 }));

      // Ticking Working 1 starts working rest timer and updates progress to 1/2
      check(rowsOf(el)[2]).click();
      await flush();
      expect(added[1].protocol).toBe("standard");
      expect(timers[0].started).toBe(1);
      expect(el.textContent).toContain(t("sets.progress", { done: 1, sets: 2 }));
    });

    it("separates a manually switched warmup row without reducing planned working rows or starting rest", async () => {
      const { el, added } = setup([], {
        exercise: "Bench Press",
        sets: 2,
        targetReps: 8,
        targetWeight: 80,
        rest: 90,
      });
      await flush();

      // Switch working row 1 protocol to warmup and log it
      rowsOf(el)[0].querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
      await flush();
      const warmupChip = Array.from(
        rowsOf(el)[0].querySelectorAll<HTMLButtonElement>(".workout-chip"),
      ).find((c) => c.textContent === t("modal.selectOptions.warmup"))!;
      warmupChip.click();
      await flush();

      type(inputsOf(rowsOf(el)[0])[1], "40");
      check(rowsOf(el)[0]).click();
      await flush();

      expect(added[0]).toMatchObject({ protocol: "warmup", weight: 40, reps: 8 });
      expect(timers[0].started).toBe(0);
      const rows = rowsOf(el);
      expect(rows).toHaveLength(3);
      expect(rows.map(numberText)).toEqual(["W1", "1", "2"]);
      expect(rows[0].classList.contains("is-logged")).toBe(true);
      expect(rows[1].classList.contains("is-logged")).toBe(false);
      expect(rows[2].classList.contains("is-logged")).toBe(false);
      expect(el.textContent).toContain(t("sets.progress", { done: 0, sets: 2 }));
    });

    it("keeps warm-up and working drafts, open details, and focus keys isolated across redraws", async () => {
      const { el } = setup([], {
        exercise: "Bench Press",
        warmups: 2,
        sets: 2,
        targetReps: 8,
        targetWeight: 80,
      });
      document.body.appendChild(el);
      await flush();

      const rows = rowsOf(el);
      // Every focus key across W1, W2, 1, 2 is unique
      const focusKeys = Array.from(el.querySelectorAll("[data-focus-key]")).map((n) =>
        n.getAttribute("data-focus-key"),
      );
      expect(new Set(focusKeys).size).toBe(focusKeys.length);

      // Type in W1, W2, and Working 1; open details on Working 1 (not W1)
      type(inputsOf(rows[0])[0], "10");
      type(inputsOf(rows[0])[1], "40");
      type(inputsOf(rows[1])[0], "6");
      type(inputsOf(rows[1])[1], "60");
      type(inputsOf(rows[2])[1], "85");
      rows[2].querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
      await flush();

      expect(rowsOf(el)[0].classList.contains("is-open")).toBe(false);
      expect(rowsOf(el)[2].classList.contains("is-open")).toBe(true);

      // Log W1: W2 and Working 1 keep their drafts, Working 1 stays open, focus lands on W2
      check(rowsOf(el)[0]).click();
      await flush();

      const afterLog = rowsOf(el);
      expect(inputsOf(afterLog[1]).map((i) => i.value)).toEqual(["6", "60"]);
      expect(inputsOf(afterLog[2]).map((i) => i.value)).toEqual(["", "85"]);
      expect(afterLog[2].classList.contains("is-open")).toBe(true);
      expect(document.activeElement).toBe(inputsOf(afterLog[1])[0]);

      // Add set focuses the new working row (3), not a colliding key
      const add = Array.from(el.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(t("sets.addSet")),
      )!;
      add.click();
      await flush();
      expect(rowsOf(el)).toHaveLength(5);
      expect(document.activeElement).toBe(inputsOf(rowsOf(el)[4])[0]);
      el.remove();
    });

    it("unticks a logged warm-up set into a draft without warmups: set, and Undo restores its timestamp", async () => {
      const warmup = set(40, 10, today, { timestamp: 42, protocol: "warmup", notes: "bar only" });
      const timestamps: (number | undefined)[] = [];
      const { el, plugin, deleted, added } = setup([warmup], {
        exercise: "Bench Press",
        sets: 2,
      });
      const origAdd = plugin.addWorkoutLogEntry;
      plugin.addWorkoutLogEntry = async (entry, opts) => {
        timestamps.push(opts?.timestamp);
        return origAdd(entry, opts);
      };
      await flush();

      // Type into Working 1 before unticking W1
      type(inputsOf(rowsOf(el)[1])[1], "82.5");
      check(rowsOf(el)[0]).click();
      await flush();

      expect(deleted).toEqual([warmup]);
      expect(notices[0].message.textContent).toContain(t("sets.setRemoved", { set: "W1" }));
      // W1 becomes an unlogged warm-up draft with its values & WU badge; Working 1 keeps its draft
      const afterUnlog = rowsOf(el);
      expect(afterUnlog).toHaveLength(3);
      expect(afterUnlog[0].classList.contains("is-logged")).toBe(false);
      expect(badgeText(afterUnlog[0])).toBe("WU");
      expect(inputsOf(afterUnlog[0]).map((i) => i.value)).toEqual(["10", "40"]);
      expect(inputsOf(afterUnlog[1]).map((i) => i.value)).toEqual(["", "82.5"]);

      // Undo restores the exact set with timestamp 42 and removes the temporary warm-up draft
      notices[0].message.querySelector<HTMLButtonElement>("button")!.click();
      await flush();

      expect(timestamps).toEqual([42]);
      expect(added[0]).toMatchObject({ protocol: "warmup", weight: 40, reps: 10, notes: "bar only" });
      const afterUndo = rowsOf(el);
      expect(afterUndo).toHaveLength(3);
      expect(afterUndo[0].classList.contains("is-logged")).toBe(true);
      expect(inputsOf(afterUndo[1]).map((i) => i.value)).toEqual(["", "82.5"]);
    });
  });

  describe("block protocol", () => {
    beforeAll(() => LocalizationService.initialize({} as never));

    const badgeText = (row: HTMLElement) =>
      row.querySelector(".workout-sets-number .workout-protocol-badge")?.textContent;

    it("renders protocol badges and logs the block protocol on tick without opening chevron", async () => {
      for (const [protocol, expectedBadge] of [
        ["drop_set", "DS"],
        ["myo_reps", "MYO"],
        ["rest_pause", "RP"],
        ["twentyone", "21"],
      ] as const) {
        const { el, added } = setup([], {
          exercise: "Bench Press",
          sets: 2,
          targetReps: 8,
          targetWeight: 80,
          protocol,
        });
        await flush();

        const rows = rowsOf(el);
        expect(rows.map(badgeText)).toEqual([expectedBadge, expectedBadge]);

        check(rows[0]).click();
        await flush();
        expect(added[0].protocol).toBe(protocol);
      }
    });

    it("resolves and logs custom protocols from ProtocolCatalog", async () => {
      const { el, plugin, added } = setup([], {
        exercise: "Bench Press",
        sets: 1,
        targetReps: 8,
        targetWeight: 80,
        protocol: "  Cluster_5  ",
      });
      plugin.settings.customProtocols = [
        ...plugin.settings.customProtocols,
        { id: "cluster_5", name: "Cluster 5", abbreviation: "C5", color: "#14b8a6" },
      ];
      await flush();

      const rows = rowsOf(el);
      const badge = rows[0].querySelector(".workout-sets-number .workout-protocol-badge");
      expect(badge?.textContent).toBe("C5");
      expect(badge?.classList.contains("workout-protocol-badge-custom")).toBe(true);

      check(rows[0]).click();
      await flush();
      expect(added[0].protocol).toBe("cluster_5");
    });

    it("enforces manual > last time > block > standard precedence, preserves warm-ups, and avoids 21 reps fallback", async () => {
      const { el, added } = setup(
        [
          set(40, 10, "2020-01-01", { protocol: "warmup" }),
          set(80, 10, "2020-01-01", { protocol: "myo_reps" }),
          set(80, 8, "2020-01-01", { protocol: "standard" }),
        ],
        {
          exercise: "Bench Press",
          warmups: 1,
          sets: 3,
          protocol: "drop_set",
        },
      );
      await flush();

      expect(rowsOf(el).map(badgeText)).toEqual(["WU", "MYO", "DS", "DS"]);

      // Manual pick ("standard") overrides block protocol ("drop_set") on Working 2
      rowsOf(el)[2].querySelector<HTMLButtonElement>(".workout-disclosure-toggle")!.click();
      await flush();
      const standardChip = rowsOf(el)[2].querySelectorAll<HTMLButtonElement>(".workout-chip")[0];
      standardChip.click();
      await flush();
      expect(badgeText(rowsOf(el)[2])).toBeUndefined();

      check(rowsOf(el)[0]).click();
      await flush();
      check(rowsOf(el)[1]).click();
      await flush();
      check(rowsOf(el)[2]).click();
      await flush();
      check(rowsOf(el)[3]).click();
      await flush();

      expect(added.map((entry) => entry.protocol)).toEqual([
        "warmup",
        "myo_reps",
        "standard",
        "drop_set",
      ]);

      // twentyone has no 21 reps placeholder fallback
      const twentyOne = setup([], {
        exercise: "Bicep Curl",
        sets: 1,
        protocol: "twentyone",
      });
      await flush();
      expect(badgeText(rowsOf(twentyOne.el)[0])).toBe("21");
      expect(inputsOf(rowsOf(twentyOne.el)[0]).map((i) => i.placeholder)).toEqual(["", ""]);
    });
  });

  describe("superset blocks", () => {
    beforeAll(() => LocalizationService.initialize({} as never));

    const TIMED: ParameterDefinition[] = [
      { key: "duration", label: "Duration", type: "number", unit: "s", required: true, min: 0 },
    ];
    const numberText = (row: HTMLElement) =>
      row.querySelector(".workout-sets-number")?.firstChild?.textContent;
    const badgeText = (row: HTMLElement) =>
      row.querySelector(".workout-sets-number .workout-protocol-badge")?.textContent;

    it("renders mixed Strength + Timed triset with warmups, round progress, clickable links, inline labels, and no TargetSection", async () => {
      const prev = [
        set(40, 10, "2020-01-01", { exercise: "Bench Press", protocol: "warmup" }),
        set(80, 8, "2020-01-01", { exercise: "Bench Press" }),
        set(70, 10, "2020-01-01", { exercise: "Barbell Row" }),
        logRow({
          date: "2020-01-01T10:02:00",
          exercise: "Plank",
          workout: "Push Day",
          customFields: { Duration: 45 },
        }),
      ];
      const editBlock = jest.fn();
      const { el, added } = setup(
        prev,
        {
          exercises: ["Bench Press", "Barbell Row", "Plank"],
          warmups: 1,
          sets: 2,
          rest: 120,
          targetReps: 8,
          targetWeight: 100,
        },
        editBlock,
        (ex) => (ex === "Plank" ? TIMED : STRENGTH),
      );
      await flush();

      expect(el.querySelector(".workout-block-title")?.textContent).toBe(
        "Bench Press + Barbell Row + Plank",
      );
      expect(el.textContent).toContain(t("sets.supersetProgress", { done: 0, rounds: 2 }));
      expect(el.querySelector(".workout-target-header")).toBeNull();
      expect(menuItems(el).map((item) => item.textContent)).toEqual([
        t("sets.editBlock"),
        t("sets.editRestTimer"),
      ]);

      const rows = rowsOf(el);
      // 1 warmup round * 3 + 2 working rounds * 3 = 9 slots
      expect(rows).toHaveLength(9);
      expect(rows.map(numberText)).toEqual([
        "W1.A",
        "W1.B",
        "W1.C",
        "1.A",
        "1.B",
        "1.C",
        "2.A",
        "2.B",
        "2.C",
      ]);
      expect(rows.slice(0, 3).map(badgeText)).toEqual(["WU", "WU", "WU"]);
      expect(rows.slice(3).map(badgeText)).toEqual(["SS", "SS", "SS", "SS", "SS", "SS"]);

      // Clickable exercise links per slot in declared order
      const slotLinks = Array.from(
        rows[3].parentElement!.querySelectorAll<HTMLAnchorElement>(".workout-sets-slot-title a.internal-link"),
      );
      expect(slotLinks.slice(0, 3).map((a) => a.textContent)).toEqual([
        "Bench Press",
        "Barbell Row",
        "Plank",
      ]);

      // Inline field labels per slot reflect mixed types (Strength vs Timed)
      expect(
        Array.from(rows[3].querySelectorAll(".workout-sets-cell-label")).map((l) => l.textContent),
      ).toEqual(["Reps", "Weight (kg)"]);
      expect(
        Array.from(rows[5].querySelectorAll(".workout-sets-cell-label")).map((l) => l.textContent),
      ).toEqual(["Duration (s)"]);
      expect(inputsOf(rows[5]).map((i) => i.placeholder)).toEqual(["45"]);

      // Log Round 1 completely -> progress updates to 1/2 rounds
      check(rows[3]).click();
      await flush();
      check(rowsOf(el)[4]).click();
      await flush();
      check(rowsOf(el)[5]).click();
      await flush();

      expect(added.map((e) => ({ ex: e.exercise, protocol: e.protocol }))).toEqual([
        { ex: "Bench Press", protocol: "superset" },
        { ex: "Barbell Row", protocol: "superset" },
        { ex: "Plank", protocol: "superset" },
      ]);
      expect(el.textContent).toContain(t("sets.supersetProgress", { done: 1, rounds: 2 }));
    });

    it("classic superset (restBetween: 0, rest: 120): only rests after final exercise of non-final rounds", async () => {
      const { el } = setup([], {
        exercises: ["Bench Press", "Barbell Row"],
        sets: 2,
        restBetween: 0,
        rest: 120,
      });
      await flush();

      expect(timers[0].params).toEqual({ type: "countdown", duration: 120 });

      // Fill & tick Round 1 A -> no rest timer started
      type(inputsOf(rowsOf(el)[0])[0], "8");
      type(inputsOf(rowsOf(el)[0])[1], "80");
      check(rowsOf(el)[0]).click();
      await flush();
      expect(timers[0].started).toBe(0);

      // Fill & tick Round 1 B -> starts 120s rest
      type(inputsOf(rowsOf(el)[1])[0], "10");
      type(inputsOf(rowsOf(el)[1])[1], "70");
      check(rowsOf(el)[1]).click();
      await flush();
      expect(timers[0].started).toBe(1);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 120 });

      // Fill & tick Round 2 (final round) A then B -> does not restart timer on final B
      timers[0].started = 0;
      type(inputsOf(rowsOf(el)[2])[0], "8");
      type(inputsOf(rowsOf(el)[2])[1], "80");
      check(rowsOf(el)[2]).click();
      await flush();
      expect(timers[0].started).toBe(0);

      type(inputsOf(rowsOf(el)[3])[0], "10");
      type(inputsOf(rowsOf(el)[3])[1], "70");
      check(rowsOf(el)[3]).click();
      await flush();
      expect(timers[0].started).toBe(0);
    });

    it("antagonist paired (restBetween: 90, rest unset): uses 90s between exercises and between rounds", async () => {
      const { el } = setup([], {
        exercises: ["Bench Press", "Barbell Row"],
        sets: 2,
        restBetween: 90,
      });
      await flush();

      expect(timers[0].params).toEqual({ type: "countdown", duration: 90 });

      type(inputsOf(rowsOf(el)[0])[0], "8");
      type(inputsOf(rowsOf(el)[0])[1], "80");
      check(rowsOf(el)[0]).click();
      await flush();
      expect(timers[0].started).toBe(1);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 90 });

      type(inputsOf(rowsOf(el)[1])[0], "10");
      type(inputsOf(rowsOf(el)[1])[1], "70");
      check(rowsOf(el)[1]).click();
      await flush();
      expect(timers[0].startCalls).toBe(2);
      expect(timers[0].started).toBe(1);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 90 });
    });

    it("hybrid (restBetween: 30, rest: 120): keeps running 30s restBetween across log:added redraw, then switches to 120s at round end", async () => {
      const { el } = setup([], {
        exercises: ["Bench Press", "Barbell Row"],
        warmups: 1,
        sets: 2,
        restBetween: 30,
        rest: 120,
      });
      await flush();

      // Warmup W1.A and W1.B never trigger timer
      type(inputsOf(rowsOf(el)[0])[0], "10");
      type(inputsOf(rowsOf(el)[0])[1], "40");
      check(rowsOf(el)[0]).click();
      await flush();
      expect(timers[0].started).toBe(0);

      // Working 1.A triggers 30s restBetween and redraw preserves 30s params on timer strip
      type(inputsOf(rowsOf(el)[2])[0], "8");
      type(inputsOf(rowsOf(el)[2])[1], "80");
      check(rowsOf(el)[2]).click();
      await flush();
      expect(timers[0].started).toBe(1);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 30 });

      // Working 1.B switches to 120s round rest
      type(inputsOf(rowsOf(el)[3])[0], "10");
      type(inputsOf(rowsOf(el)[3])[1], "70");
      check(rowsOf(el)[3]).click();
      await flush();
      expect(timers[0].startCalls).toBe(2);
      expect(timers[0].started).toBe(1);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 120 });
    });

    it("isolates superset sets by blockId from a standalone block of the same exercise", async () => {
      const standalone = set(100, 5, today, { exercise: "Bench Press", block: "standalone-1" });
      const prevSuperset = set(75, 10, "2020-01-01", { exercise: "Bench Press", block: "ss-1" });
      const { el, added } = setup([standalone, prevSuperset], {
        id: "ss-1",
        exercises: ["Bench Press", "Barbell Row"],
        sets: 1,
      });
      await flush();

      // Standalone today's set does NOT appear as logged in the superset; previous superset hints do
      const rows = rowsOf(el);
      expect(rows[0].classList.contains("is-logged")).toBe(false);
      expect(inputsOf(rows[0]).map((i) => i.placeholder)).toEqual(["10", "75"]);

      check(rows[0]).click();
      await flush();
      expect(added[0]).toMatchObject({ exercise: "Bench Press", block: "ss-1", weight: 75, reps: 10 });
    });

    it("adds a complete round with Add round, allows removing extra rounds, and keeps unique focus keys and drafts", async () => {
      const { el } = setup([], {
        exercises: ["Bench Press", "Barbell Row"],
        warmups: 1,
        sets: 1,
      });
      document.body.appendChild(el);
      await flush();

      const focusKeys = Array.from(el.querySelectorAll("[data-focus-key]")).map((n) =>
        n.getAttribute("data-focus-key"),
      );
      expect(new Set(focusKeys).size).toBe(focusKeys.length);

      const addRoundBtn = Array.from(el.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(t("sets.addRound")),
      )!;
      expect(addRoundBtn).toBeDefined();
      addRoundBtn.click();
      await flush();

      // 1 warmup round (2 slots) + 2 working rounds (4 slots) = 6 slots
      expect(rowsOf(el)).toHaveLength(6);
      expect(document.activeElement).toBe(inputsOf(rowsOf(el)[4])[0]);

      // Type into Round 1 B and Round 2 A
      type(inputsOf(rowsOf(el)[3])[1], "70");
      type(inputsOf(rowsOf(el)[4])[1], "85");

      // Planned round 1 has no remove button; extra round 2 has DeleteButton
      const removeButtons = Array.from(
        el.querySelectorAll<HTMLButtonElement>(`button[aria-label="${t("sets.removeRound")}"]`),
      );
      expect(removeButtons).toHaveLength(1);
      removeButtons[0].click();
      await flush();

      expect(rowsOf(el)).toHaveLength(4);
      expect(inputsOf(rowsOf(el)[3])[1].value).toBe("70");
      el.remove();
    });

    it("unticks only the single slot, restores its draft, offers Undo with timestamp & blockId, and cancels rest only for most recent set", async () => {
      const s1 = set(80, 8, today, {
        exercise: "Bench Press",
        block: "ss-1",
        timestamp: 100,
        protocol: "superset",
        notes: "strong",
      });
      const s2 = set(70, 10, today, {
        exercise: "Barbell Row",
        block: "ss-1",
        timestamp: 200,
        protocol: "superset",
      });
      const timestamps: (number | undefined)[] = [];
      const { el, plugin, deleted, added } = setup([s1, s2], {
        id: "ss-1",
        exercises: ["Bench Press", "Barbell Row"],
        sets: 2,
        restBetween: 30,
        rest: 120,
      });
      const origAdd = plugin.addWorkoutLogEntry;
      plugin.addWorkoutLogEntry = async (entry, opts) => {
        timestamps.push(opts?.timestamp);
        return origAdd(entry, opts);
      };
      await flush();

      // Log 2.A so restBetween timer starts (now timestamp > 200 is most recent)
      type(inputsOf(rowsOf(el)[2])[0], "8");
      type(inputsOf(rowsOf(el)[2])[1], "82.5");
      check(rowsOf(el)[2]).click();
      await flush();
      expect(timers[0].started).toBe(1);

      // Unticking 1.B (older set) removes only 1.B and does NOT cancel active timer started by 2.A
      check(rowsOf(el)[1]).click();
      await flush();
      expect(deleted).toEqual([s2]);
      expect(timers[0].started).toBe(1);
      expect(rowsOf(el)[1].classList.contains("is-logged")).toBe(false);
      expect(inputsOf(rowsOf(el)[1]).map((i) => i.value)).toEqual(["10", "70"]);
      expect(notices[0].message.textContent).toContain(t("sets.setRemoved", { set: "1.B" }));

      // Undo 1.B restores exact timestamp 200 and blockId "ss-1"
      notices[0].message.querySelector<HTMLButtonElement>("button")!.click();
      await flush();
      expect(timestamps).toEqual([undefined, 200]);
      expect(added[1]).toMatchObject({
        exercise: "Barbell Row",
        block: "ss-1",
        reps: 10,
        weight: 70,
        protocol: "superset",
      });

      // Unticking 2.A (most recent set) cancels the running timer
      check(rowsOf(el)[2]).click();
      await flush();
      expect(timers[0].started).toBe(0);
    });

    it("cancels active restBetween timer on final slot of final round and on round-end with rest: 0", async () => {
      // Final round case (restBetween: 30, rest: 120, sets: 1)
      const finalRound = setup([], {
        exercises: ["Bench Press", "Barbell Row"],
        sets: 1,
        restBetween: 30,
        rest: 120,
      });
      await flush();

      // Tick 1.A -> starts 30s restBetween
      type(inputsOf(rowsOf(finalRound.el)[0])[0], "8");
      type(inputsOf(rowsOf(finalRound.el)[0])[1], "80");
      check(rowsOf(finalRound.el)[0]).click();
      await flush();
      expect(timers[0].started).toBe(1);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 30 });

      // Tick 1.B (final slot of final round) -> cancels active restBetween, leaves no rest running
      type(inputsOf(rowsOf(finalRound.el)[1])[0], "10");
      type(inputsOf(rowsOf(finalRound.el)[1])[1], "70");
      check(rowsOf(finalRound.el)[1]).click();
      await flush();
      expect(timers[0].startCalls).toBe(1);
      expect(timers[0].started).toBe(0);
      expect(timers[0].params).toEqual({ type: "countdown", duration: 120 });

      // rest: 0 round-end case (restBetween: 30, rest: 0, sets: 2)
      const zeroRoundRest = setup([], {
        exercises: ["Bench Press", "Barbell Row"],
        sets: 2,
        restBetween: 30,
        rest: 0,
      });
      await flush();
      const timer = timers[timers.length - 1];

      type(inputsOf(rowsOf(zeroRoundRest.el)[0])[0], "8");
      type(inputsOf(rowsOf(zeroRoundRest.el)[0])[1], "80");
      check(rowsOf(zeroRoundRest.el)[0]).click();
      await flush();
      expect(timer.started).toBe(1);
      expect(timer.params).toEqual({ type: "countdown", duration: 30 });

      type(inputsOf(rowsOf(zeroRoundRest.el)[1])[0], "10");
      type(inputsOf(rowsOf(zeroRoundRest.el)[1])[1], "70");
      check(rowsOf(zeroRoundRest.el)[1]).click();
      await flush();
      expect(timer.startCalls).toBe(1);
      expect(timer.started).toBe(0);
    });
  });
});

describe("EmbeddedSetsView program week", () => {
  const badge = (el: HTMLElement) => el.querySelector(".workout-block-badge")?.textContent;
  const daysAgo = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return localDay(d);
  };

  it("shows the weeks this workout was trained, plus this one", async () => {
    // Three and five weeks ago: two past weeks, whatever weekday today is
    const { el } = setup([set(80, 8, daysAgo(35)), set(80, 8, daysAgo(21))]);
    await flush();

    expect(badge(el)).toBe(t("common.programWeek", { week: 3 }));
  });

  it("shows week 1 for a workout never trained", async () => {
    const { el } = setup([]);
    await flush();

    expect(badge(el)).toBe(t("common.programWeek", { week: 1 }));
  });

  it("shows nothing once the setting is turned off", async () => {
    const { el } = setup([], undefined, undefined, undefined, { showProgramWeek: false });
    await flush();

    expect(badge(el)).toBeUndefined();
  });
});

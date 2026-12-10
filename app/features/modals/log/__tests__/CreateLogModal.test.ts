/** @jest-environment jsdom */
// Time zone: Europe/Rome, pinned in jest.config.js

import { App, Notice } from "obsidian";

jest.mock("obsidian", () => {
  const actual = jest.requireActual("obsidian");
  return { ...actual, Platform: { isMobile: false } };
});
import { CreateLogModal } from "@app/features/modals/log/CreateLogModal";
import { getExerciseTypeById } from "@app/constants/exerciseTypes.constants";
import { createObsidianContainer } from "@app/components/__tests__/obsidianDomMocks";
import type { LogFormData } from "@app/types/ModalTypes";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { LocalizationService, t } from "@app/i18n";

// Real English text, so a notice is checked with the names it shows
beforeAll(() => LocalizationService.initialize({} as never));
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { InMemoryLogStorage } from "@app/services/data/__tests__/InMemoryLogStorage";
import { WorkoutLogFile } from "@app/services/data/WorkoutLogFile";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import type { LogEntryInput, WorkoutChartsSettings } from "@app/types/WorkoutLogData";
import { UnmatchedExerciseModal } from "@app/features/modals/exercise/UnmatchedExerciseModal";
import type { UnmatchedChoice } from "@app/features/modals/exercise/logic/unmatchedExerciseName";
import type { ExercisePage } from "@app/services/exercise/ExerciseLibrary";

async function openModal(
  exercise?: string,
  initialValues?: Partial<LogFormData>,
  {
    unmatchedNamesBeta = false,
    note = {} as Record<string, unknown>,
  } = {},
) {
  // The page an alias can be added to (the library below is a stand-in), and
  // the workout note the form logs from
  const vault = new FakeVault({ "Exercises/Bench Press.md": {}, "Workouts/Leg day.md": note });
  const app = {
    ...vault.app,
    workspace: { getActiveViewOfType: () => null },
  } as unknown as App;
  const addWorkoutLogEntry = jest.fn().mockResolvedValue(undefined);
  const plugin = {
    app,
    settings: {
      weightUnit: "kg",
      customProtocols: [],
      recentExercises: [],
      weightIncrement: 2.5,
      quickWeightIncrement: 2.5,
      betaFeatures: { unmatchedExerciseNames: unmatchedNamesBeta },
    },
    saveSettings: jest.fn(),
    getWorkoutLogData: async () => [],
    findLastEntryForExercise: async () => undefined,
    getExerciseLibrary: () => ({
      pages: () => [],
      find: () => undefined,
      conflictFor: () => undefined,
      canonicalName: (name: string) => name,
    }),
    getExerciseDefinitionService: () => ({
      getParametersForExercise: async () =>
        getExerciseTypeById("strength")!.parameters,
    }),
    addWorkoutLogEntry,
  } as unknown as WorkoutPluginContext;

  const modal = new CreateLogModal(
    app,
    plugin,
    exercise,
    "Workouts/Leg day.md",
    initialValues,
  );
  const contentEl = createObsidianContainer();
  document.body.append(contentEl);
  const close = jest.fn();
  Object.assign(modal, { contentEl, close });
  await modal.onOpen();

  const button = (text: string) =>
    [...contentEl.querySelectorAll("button")].find(
      (b) => b.textContent === text,
    )!;
  const visible = () =>
    [...contentEl.querySelectorAll<HTMLElement>("[data-step-id]")]
      .filter((p) => !p.hidden)
      .map((p) => p.dataset.stepId);
  const log = async () => {
    button(t("modal.buttons.create")).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const input = (label: string) =>
    contentEl.querySelector<HTMLInputElement>(
      `input[aria-label="${label}"]`,
    )!;
  const exerciseInput = () =>
    contentEl.querySelector<HTMLInputElement>(
      '[data-step-id="exercise"] input[type="text"]',
    )!;
  const next = () => button(t("wizard.next")).click();
  return {
    contentEl,
    button,
    visible,
    log,
    input,
    exerciseInput,
    next,
    close,
    addWorkoutLogEntry,
    vault,
  };
}

describe("CreateLogModal wizard", () => {
  it("opens on step 1 of 3 with the stepper and a Log button on every step", async () => {
    const { contentEl, visible, button, next } = await openModal(
      "Squat",
      {
        exercise: "Squat",
        reps: 8,
        weight: 80,
      },
    );

    expect(visible()).toEqual(["exercise"]);
    expect(
      contentEl.querySelector(".workout-wizard-counter")!.textContent,
    ).toBe(t("wizard.stepCounter", { current: 1, total: 3 }));
    expect(
      contentEl.querySelectorAll(".workout-wizard-step"),
    ).toHaveLength(3);
    expect(button(t("modal.buttons.create"))).toBeDefined();
    next();
    expect(visible()).toEqual(["fields"]);
    expect(button(t("modal.buttons.create"))).toBeDefined();
    next();
    expect(visible()).toEqual(["details"]);
    expect(button(t("modal.buttons.create"))).toBeDefined();
  });

  it("logs from the first step exactly the prefilled entry, with protocol, notes and block id", async () => {
    const { log, addWorkoutLogEntry } = await openModal("Squat", {
      exercise: "Squat",
      reps: 8,
      weight: 80,
      notes: "felt good",
      protocol: "drop_set",
      block: "abc123",
    });

    await log();

    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        exercise: "Squat",
        reps: 8,
        weight: 80,
        notes: "felt good",
        protocol: "drop_set",
        block: "abc123",
        origine: "[[Leg day]]",
      }),
    );
  });

  it("gives the note it logs from an id and logs the set with it", async () => {
    const { log, addWorkoutLogEntry, vault } = await openModal("Squat", {
      exercise: "Squat",
      reps: 8,
      weight: 80,
    });

    await log();

    const id = vault.frontmatter("Workouts/Leg day.md")?.id;
    expect(id).toEqual(expect.any(String));
    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ workout: "Leg day", workoutId: id, origine: "[[Leg day]]" }),
    );
  });

  it("logs with the id the note already has, without changing it", async () => {
    const { log, addWorkoutLogEntry, vault } = await openModal(
      "Squat",
      { exercise: "Squat", reps: 8, weight: 80 },
      { note: { id: "w1" } },
    );

    await log();

    expect(vault.frontmatter("Workouts/Leg day.md")).toEqual({ id: "w1" });
    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ workoutId: "w1" }),
    );
  });

  it("blocks Next with an inline error on the exercise and focuses it", async () => {
    const { contentEl, visible, next, exerciseInput } =
      await openModal();

    next();

    expect(visible()).toEqual(["exercise"]);
    const error = contentEl.querySelector(
      "#workout-log-field-error",
    )!;
    expect(error.textContent).toBe(
      t("modal.notices.validChooseExercise"),
    );
    expect(document.activeElement).toBe(exerciseInput());
  });

  it("blocks leaving the fields step while a required field is empty, and Back keeps what was typed", async () => {
    const {
      contentEl,
      visible,
      next,
      input,
      button,
      addWorkoutLogEntry,
      log,
    } = await openModal("Squat", {
      exercise: "Squat",
      reps: 8,
      weight: 80,
      notes: "n",
    });
    next();
    input("Reps").value = "";

    next();

    expect(visible()).toEqual(["fields"]);
    expect(
      contentEl.querySelector("#workout-log-field-error"),
    ).not.toBeNull();
    expect(document.activeElement).toBe(input("Reps"));

    input("Reps").value = "5";
    input("Reps").dispatchEvent(
      new Event("input", { bubbles: true }),
    );
    next();
    expect(visible()).toEqual(["details"]);
    button(t("wizard.back")).click();
    button(t("wizard.back")).click();
    expect(visible()).toEqual(["exercise"]);
    next();
    expect(input("Reps").value).toBe("5");

    await log();
    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ reps: 5, notes: "n" }),
    );
  });

  it("Log from the first step with an empty required field shows its step and error, and writes nothing", async () => {
    const { contentEl, visible, log, input, addWorkoutLogEntry } =
      await openModal("Squat", {
        exercise: "Squat",
        reps: 8,
        weight: 80,
      });
    input("Reps").value = "";

    await log();

    expect(visible()).toEqual(["fields"]);
    expect(document.activeElement).toBe(input("Reps"));
    expect(addWorkoutLogEntry).not.toHaveBeenCalled();
    expect(
      contentEl.querySelectorAll(
        "#workout-log-field-error, .workout-wizard-error",
      ),
    ).toHaveLength(1);
  });

  it("closing on any step writes nothing", async () => {
    const { button, next, close, addWorkoutLogEntry } =
      await openModal("Squat");
    next();

    button(t("modal.buttons.cancel")).click();

    expect(close).toHaveBeenCalled();
    expect(addWorkoutLogEntry).not.toHaveBeenCalled();
  });
});

describe("CreateLogModal with exercise aliases", () => {
  /** The log form over a real log file and exercise library */
  async function openWithPages(
    initialValues?: Partial<LogFormData>,
    morePages: Record<string, Record<string, unknown>> = {},
    betaFeatures: Record<string, boolean> = {},
  ) {
    const vault = new FakeVault({
      "Gym/Exercises/Seated Cable Row.md": {
        aliases: ["Low row neutral grip", "Seated cable row with V-handle"],
      },
      "Gym/Exercises/Squat.md": {},
      ...morePages,
    });
    const library = new ExerciseLibrary(vault.app as never, {
      exerciseFolderPath: "Gym/Exercises",
    });
    library.watch(() => {});
    const storage = new InMemoryLogStorage(
      "date,exercise,reps,weight,volume,origine,workout,timestamp,notes,protocol",
    );
    const settings = {
      csvLogFilePath: "workout_logs.csv",
      weightUnit: "kg",
      customProtocols: [],
      recentExercises: [],
      weightIncrement: 2.5,
      quickWeightIncrement: 2.5,
      betaFeatures,
    } as unknown as WorkoutChartsSettings;
    const logFile = new WorkoutLogFile(storage, settings, new WorkoutEventBus(), {
      retryDelayMs: 0,
    });
    const app = {
      ...vault.app,
      workspace: { getActiveViewOfType: () => null },
    } as unknown as App;
    const plugin = {
      app,
      settings,
      saveSettings: jest.fn(),
      getWorkoutLogData: () => logFile.read(),
      findLastEntryForExercise: async () => undefined,
      getExerciseLibrary: () => library,
      getExerciseDefinitionService: () => ({
        getParametersForExercise: async () =>
          getExerciseTypeById("strength")!.parameters,
      }),
      addWorkoutLogEntry: (entry: LogEntryInput) => logFile.add(entry),
    } as unknown as WorkoutPluginContext;
    const modal = new CreateLogModal(
      app,
      plugin,
      initialValues?.exercise,
      "[[Pull day]]",
      initialValues,
    );
    const contentEl = createObsidianContainer();
    document.body.append(contentEl);
    Object.assign(modal, { contentEl, close: jest.fn() });
    await modal.onOpen();

    const exerciseInput = contentEl.querySelector<HTMLInputElement>(
      '[data-step-id="exercise"] input[type="text"]',
    )!;
    const type = (text: string) => {
      exerciseInput.value = text;
      exerciseInput.dispatchEvent(new Event("input"));
    };
    const suggestions = () =>
      [
        ...contentEl.querySelectorAll<HTMLElement>(
          ".workout-exercise-autocomplete-suggestion:not(.workout-exercise-autocomplete-create)",
        ),
      ];
    const log = async () => {
      [...contentEl.querySelectorAll("button")]
        .find((b) => b.textContent === t("modal.buttons.create"))!
        .click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    const loggedRow = () => (storage.content ?? "").split("\n")[1].split(",");
    return { exerciseInput, type, suggestions, log, loggedRow };
  }

  it("logs a set typed under an alias with the page's name", async () => {
    const { log, loggedRow } = await openWithPages({
      exercise: "low row neutral grip",
      reps: 10,
      weight: 60,
    });

    await log();

    expect(loggedRow().slice(1, 4)).toEqual(["Seated Cable Row", "10", "60"]);
  });

  it.each([true, false])(
    "logs a name two pages claim as typed, with a notice naming both files (beta on: %s)",
    async (beta) => {
      (Notice as unknown as jest.Mock).mockClear();
      const { log, loggedRow } = await openWithPages(
        { exercise: "Low row neutral grip", reps: 10, weight: 60 },
        { "Gym/Exercises/Machine Row.md": { aliases: ["low row neutral grip"] } },
        { unmatchedExerciseNames: beta },
      );

      await log();

      expect(loggedRow().slice(1, 4)).toEqual(["Low row neutral grip", "10", "60"]);
      expect(Notice).toHaveBeenCalledWith(
        t("modal.notices.exerciseNameConflict", {
          name: "Low row neutral grip",
          pages: "Gym/Exercises/Machine Row.md, Gym/Exercises/Seated Cable Row.md",
        }),
      );
    },
  );

  it("suggests the page an alias belongs to, and picking it fills the page's name", async () => {
    const { type, suggestions, exerciseInput } = await openWithPages();

    type("neutral grip");

    const texts = suggestions().map((s) =>
      s.querySelector(".workout-autocomplete-text")!.textContent,
    );
    expect(texts).toEqual([
      t("modal.autocomplete.aliasOf", {
        alias: "Low row neutral grip",
        page: "Seated Cable Row",
      }),
    ]);

    suggestions()[0].click();
    expect(exerciseInput.value).toBe("Seated Cable Row");
  });

  it("suggests an alias's page for a name typed with a typo", async () => {
    const { type, suggestions } = await openWithPages();

    type("Sqaut");

    expect(
      suggestions().map((s) => s.querySelector(".workout-autocomplete-text")!.textContent),
    ).toContain("Squat");
  });

  it("suggests a page once when its name and an alias both match", async () => {
    const { type, suggestions } = await openWithPages();

    type("seated cable row");

    expect(
      suggestions().map((s) => s.querySelector(".workout-autocomplete-text")!.textContent),
    ).toEqual(["Seated Cable Row"]);
  });
});

describe("CreateLogModal with a name that finds no exercise page", () => {
  const set = { reps: 8, weight: 80 };
  const benchPress = {
    file: { basename: "Bench Press", path: "Exercises/Bench Press.md" },
    names: ["Bench Press"],
    tags: [],
  } as unknown as ExercisePage;
  let ask: jest.SpyInstance;

  beforeEach(() => {
    ask = jest.spyOn(UnmatchedExerciseModal, "ask");
  });
  afterEach(() => ask.mockRestore());

  async function typeAndLog(choice: UnmatchedChoice | null, beta = true) {
    ask.mockResolvedValue(choice);
    const modal = await openModal(undefined, set, { unmatchedNamesBeta: beta });
    modal.exerciseInput().value = "Panca";
    await modal.log();
    return modal;
  }

  it("logs the name unchanged without asking while the beta is off", async () => {
    const { addWorkoutLogEntry } = await typeAndLog({ action: "alias", page: benchPress }, false);

    expect(ask).not.toHaveBeenCalled();
    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ exercise: "Panca" }),
    );
  });

  it("keeps the name as typed", async () => {
    const { addWorkoutLogEntry } = await typeAndLog({ action: "keep" });

    expect(ask).toHaveBeenCalledWith(expect.anything(), expect.anything(), "Panca");
    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ exercise: "Panca" }),
    );
  });

  it("adds the name as an alias and logs the set under the page's name", async () => {
    const { addWorkoutLogEntry, vault } = await typeAndLog({
      action: "alias",
      page: benchPress,
    });

    expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toEqual(["Panca"]);
    expect(addWorkoutLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ exercise: "Bench Press" }),
    );
  });

  it("saves nothing and stays open when the prompt is cancelled", async () => {
    const { addWorkoutLogEntry, close } = await typeAndLog(null);

    expect(addWorkoutLogEntry).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("never asks about the exercise the form was opened for", async () => {
    ask.mockResolvedValue({ action: "keep" });
    const { log, addWorkoutLogEntry } = await openModal(
      "Panca",
      { exercise: "Panca", ...set },
      { unmatchedNamesBeta: true },
    );

    await log();

    expect(ask).not.toHaveBeenCalled();
    expect(addWorkoutLogEntry).toHaveBeenCalled();
  });
});

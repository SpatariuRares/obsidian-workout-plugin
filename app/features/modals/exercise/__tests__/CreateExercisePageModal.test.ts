/** @jest-environment jsdom */
import { App, Notice } from "obsidian";

jest.mock("obsidian", () => {
  const actual = jest.requireActual("obsidian");
  return {
    ...actual,
    Notice: jest.fn(),
    Modal: class {
      constructor(public app: App) {}
      open() {}
      close() {}
    },
  };
});
import { CreateExercisePageModal } from "@app/features/modals/exercise/CreateExercisePageModal";
import { openWizard } from "@app/features/modals/base/__tests__/wizardHarness";
import { LocalizationService, t } from "@app/i18n";

// Real English text, so a notice is checked with the names it shows
beforeAll(() => LocalizationService.initialize({} as never));
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";

const TEMPLATE = "---\nexercise_name: \"\"\nexercise_type: strength\ntags: []\n---\n# Page\n";

function open(exerciseName?: string, library = new FakeVault().app) {
  const create = jest.fn().mockResolvedValue(undefined);
  const openFile = jest.fn().mockResolvedValue(undefined);
  const exercises = new ExerciseLibrary(library as never, { exerciseFolderPath: "Exercises" });
  exercises.watch(() => {});
  const w = openWizard(
    class extends CreateExercisePageModal {
      constructor(app: App, plugin: never) {
        super(app, plugin, exerciseName);
        (app as unknown as { vault: { create: unknown } }).vault.create = create;
        (app as unknown as { workspace: { getLeaf: unknown } }).workspace.getLeaf = () => ({
          openFile,
        });
      }
    } as never,
    {
      settings: { exerciseFolderPath: "Exercises", exerciseTypes: [] },
      templateGeneratorService: { getExercisePageTemplate: async () => TEMPLATE },
      getMuscleTagService: () => ({ tagMap: async () => new Map() }),
      getExerciseLibrary: () => exercises,
    },
  );
  return { ...w, create, openFile };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("CreateExercisePageModal", () => {
  it("has two steps with the shared stepper and counter", () => {
    const { visible, contentEl } = open();

    expect(visible()).toEqual(["exercise"]);
    expect(contentEl.querySelectorAll(".workout-wizard-step")).toHaveLength(2);
    expect(contentEl.querySelector(".workout-wizard-counter")?.textContent).toBe(
      t("wizard.stepCounter", { current: 1, total: 2 }),
    );
  });

  it("blocks Next without a name, with an inline error and focus", () => {
    const { visible, next, exercise, contentEl } = open();

    next();

    expect(visible()).toEqual(["exercise"]);
    expect(contentEl.querySelector(".workout-wizard-error")?.textContent).toBe(
      t("modal.notices.exercisePageNameRequired"),
    );
    expect(document.activeElement).toBe(exercise());
  });

  it("blocks the second stepper tab while the name is empty", () => {
    const { tab, visible } = open();

    tab(2).click();

    expect(visible()).toEqual(["exercise"]);
  });

  it("keeps the typed name when going Back", () => {
    const { exercise, next, button, visible } = open();
    exercise().value = "Squat";
    next();
    button(t("wizard.back"))!.click();

    expect(visible()).toEqual(["exercise"]);
    expect(exercise().value).toBe("Squat");
  });

  it("creates the page in the chosen folder through the template writer", async () => {
    const { exercise, next, button, create } = open();
    exercise().value = "Bench: press";
    next();
    button(t("modal.buttons.createExercise"))!.click();
    await flush();

    expect(create).toHaveBeenCalledTimes(1);
    const [path, content] = create.mock.calls[0];
    expect(path).toBe("Exercises/Bench_ press.md");
    expect(content).toContain("Bench: press");
    expect(Notice).toHaveBeenCalledWith(t("modal.notices.exercisePageCreated"));
  });

  it("opens the page a name is an alias of instead of creating a new one", async () => {
    const vault = new FakeVault({ "Exercises/Seated Cable Row.md": { aliases: ["Low row"] } });
    const { exercise, next, button, create, openFile, close } = open(undefined, vault.app);
    exercise().value = "low row";
    next();
    button(t("modal.buttons.createExercise"))!.click();
    await flush();

    expect(create).not.toHaveBeenCalled();
    expect(openFile).toHaveBeenCalledWith(vault.file("Exercises/Seated Cable Row.md"));
    expect(close).toHaveBeenCalled();
    expect(Notice).toHaveBeenCalledWith(
      t("modal.notices.exercisePageExists", { name: "low row", page: "Seated Cable Row" }),
    );
  });

  it("creates nothing for a name two pages claim, and names their files", async () => {
    (Notice as unknown as jest.Mock).mockClear();
    const vault = new FakeVault({
      "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
      "Exercises/Machine Row.md": { aliases: ["Low row"] },
    });
    const { exercise, next, button, create, openFile } = open(undefined, vault.app);
    exercise().value = "low row";
    next();
    button(t("modal.buttons.createExercise"))!.click();
    await flush();

    expect(create).not.toHaveBeenCalled();
    expect(openFile).not.toHaveBeenCalled();
    expect(Notice).toHaveBeenCalledWith(
      t("modal.notices.exerciseNameConflict", {
        name: "low row",
        pages: "Exercises/Machine Row.md, Exercises/Seated Cable Row.md",
      }),
    );
  });

  it("creates nothing when cancelled", () => {
    const { exercise, next, button, create, close } = open();
    exercise().value = "Squat";
    next();
    button(t("modal.buttons.cancel"))!.click();

    expect(close).toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});

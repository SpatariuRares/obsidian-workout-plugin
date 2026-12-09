/** @jest-environment jsdom */
import { UnmatchedExerciseModal } from "@app/features/modals/exercise/UnmatchedExerciseModal";
import type { UnmatchedChoice } from "@app/features/modals/exercise/logic/unmatchedExerciseName";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { LocalizationService, t } from "@app/i18n";

// Real English text, so a notice is checked with the names it shows
beforeAll(() => LocalizationService.initialize({} as never));

function open(notes: ConstructorParameters<typeof FakeVault>[0], name: string) {
  const vault = new FakeVault(notes);
  const library = new ExerciseLibrary(vault.app as never, { exerciseFolderPath: "Exercises" });
  const choices: Array<UnmatchedChoice | null> = [];
  const modal = new UnmatchedExerciseModal(vault.app as never, library, name, (choice) =>
    choices.push(choice),
  );
  modal.onOpen();
  const el = modal.contentEl;
  const button = (text: string) =>
    Array.from(el.querySelectorAll("button")).find((b) => b.textContent === text)!;
  const select = el.querySelector("select")!;
  return { modal, el, choices, button, select };
}

describe("UnmatchedExerciseModal", () => {
  const notes = {
    "Exercises/Bench Press.md": {},
    "Exercises/Squat.md": {},
    "Exercises/Bench Dip.md": {},
  };

  it("names the typed exercise", () => {
    const { el } = open(notes, "Bench pres");

    expect(el.textContent).toContain(t("unmatchedExercise.intro", { name: "Bench pres" }));
  });

  it("lists every page, the similar ones first with the closest picked", () => {
    const { select } = open(notes, "Bench pres");

    expect(Array.from(select.options).map((o) => o.text)).toEqual([
      "Bench Press",
      "Bench Dip",
      "Squat",
    ]);
    expect(select.selectedOptions[0].text).toBe("Bench Press");
    expect(Array.from(select.querySelectorAll("optgroup")).map((g) => g.label)).toEqual([
      t("unmatchedExercise.similar"),
      t("unmatchedExercise.otherPages"),
    ]);
  });

  it("picks no page when none is similar, and can't add the alias until one is picked", () => {
    const { select, button, choices } = open(notes, "Panca");
    const addAlias = button(t("unmatchedExercise.addAlias"));

    expect(select.value).toBe("");
    expect(select.selectedOptions[0].text).toBe(t("unmatchedExercise.choosePage"));
    expect(addAlias.disabled).toBe(true);
    addAlias.click();
    expect(choices).toEqual([]);

    select.value = "Exercises/Squat.md";
    select.dispatchEvent(new Event("change"));
    expect(addAlias.disabled).toBe(false);
    addAlias.click();

    expect(choices).toHaveLength(1);
    expect(choices[0]?.action === "alias" && choices[0].page.file.basename).toBe("Squat");
  });

  it("can add the closest page at once when one is similar", () => {
    const { button } = open(notes, "Bench pres");

    expect(button(t("unmatchedExercise.addAlias")).disabled).toBe(false);
  });

  it("adds the name as an alias of the picked page", () => {
    const { select, button, choices } = open(notes, "Bench pres");
    select.value = "Exercises/Squat.md";

    button(t("unmatchedExercise.addAlias")).click();

    expect(choices).toHaveLength(1);
    const [choice] = choices;
    expect(choice?.action).toBe("alias");
    expect(choice?.action === "alias" && choice.page.file.basename).toBe("Squat");
  });

  it("offers to create a page or keep the name", () => {
    const create = open(notes, "Panca");
    create.button(t("unmatchedExercise.createPage")).click();
    const keep = open(notes, "Panca");
    keep.button(t("unmatchedExercise.keep")).click();

    expect(create.choices).toEqual([{ action: "create" }]);
    expect(keep.choices).toEqual([{ action: "keep" }]);
  });

  it("answers null once when cancelled or closed without a choice", () => {
    const { modal, button, choices } = open(notes, "Panca");

    button(t("modal.buttons.cancel")).click();
    modal.onClose();

    expect(choices).toEqual([null]);
  });

  it("can't add an alias when there are no exercise pages", () => {
    const { el, button } = open({}, "Panca");

    expect(el.textContent).toContain(t("unmatchedExercise.noPages"));
    expect(el.querySelector("select")).toBeNull();
    expect(button(t("unmatchedExercise.addAlias")).disabled).toBe(true);
  });

  it("only offers the alias when asked for a name already in the log", () => {
    const vault = new FakeVault(notes);
    const library = new ExerciseLibrary(vault.app as never, { exerciseFolderPath: "Exercises" });
    const modal = new UnmatchedExerciseModal(vault.app as never, library, "Panca", () => {}, {
      aliasOnly: true,
    });
    modal.onOpen();
    const labels = Array.from(modal.contentEl.querySelectorAll("button")).map(
      (b) => b.textContent,
    );

    expect(labels).toContain(t("unmatchedExercise.addAlias"));
    expect(labels).not.toContain(t("unmatchedExercise.createPage"));
    expect(labels).not.toContain(t("unmatchedExercise.keep"));
    expect(modal.contentEl.textContent).toContain(
      t("unmatchedExercise.aliasIntro", { name: "Panca" }),
    );
  });
});

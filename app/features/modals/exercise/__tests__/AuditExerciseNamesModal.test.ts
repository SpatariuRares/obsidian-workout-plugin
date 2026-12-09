/** @jest-environment jsdom */
import { AuditExerciseNamesModal } from "@app/features/modals/exercise/AuditExerciseNamesModal";
import { UnmatchedExerciseModal } from "@app/features/modals/exercise/UnmatchedExerciseModal";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { logRow } from "@app/types/__tests__/logRow";
import { LocalizationService, t } from "@app/i18n";

// Real English text, so a sentence built from a key is checked as a sentence
beforeAll(() => LocalizationService.initialize({} as never));

async function open(
  notes: ConstructorParameters<typeof FakeVault>[0],
  logNames: string[] = [],
) {
  const vault = new FakeVault(notes);
  const library = new ExerciseLibrary(vault.app as never, {
    exerciseFolderPath: "Exercises",
  });
  const openLinkText = jest.fn().mockResolvedValue(undefined);
  const app = { ...vault.app, workspace: { openLinkText } };
  const plugin = {
    getWorkoutLogData: async () => logNames.map((exercise) => logRow({ exercise })),
    getExerciseLibrary: () => library,
    renameExercise: jest.fn(),
  };
  const modal = new AuditExerciseNamesModal(app as never, plugin as never);
  await modal.onOpen();
  return { contentEl: modal.contentEl, openLinkText, vault, plugin };
}

describe("AuditExerciseNamesModal", () => {
  it("should list a name two pages claim, naming both files", async () => {
    const { contentEl, openLinkText } = await open(
      {
        "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
        "Exercises/Machine Row.md": { aliases: ["Low row"] },
      },
      ["Seated Cable Row", "Machine Row"],
    );

    const section = contentEl.querySelector(".workout-audit-conflicts");
    expect(section?.textContent).toContain(
      t("modal.notices.auditConflictCount", { count: 1 }),
    );
    const item = section?.querySelector("li");
    // One sentence from one key, the pages as links where {pages} goes
    expect(item?.textContent).toBe(
      t("modal.notices.auditConflictItem", {
        name: "Low row",
        pages: "Machine Row, Seated Cable Row",
      }),
    );
    const links = Array.from(item?.querySelectorAll("a") ?? []);
    expect(links.map((a) => a.textContent)).toEqual([
      "Machine Row",
      "Seated Cable Row",
    ]);

    links[1].click();
    expect(openLinkText).toHaveBeenCalledWith(
      "Exercises/Seated Cable Row.md",
      "",
      false,
    );
    // Every page matches the log, so only the conflict is reported
    expect(contentEl.textContent).toContain(t("modal.notices.auditNoMismatches"));
  });

  it("should show no conflicts section when every name belongs to one page", async () => {
    const { contentEl } = await open(
      {
        "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
        "Exercises/Machine Row.md": {},
      },
      ["Seated Cable Row", "Machine Row"],
    );

    expect(contentEl.querySelector(".workout-audit-conflicts")).toBeNull();
    expect(contentEl.textContent).toContain(t("modal.notices.auditNoMismatches"));
  });

  describe("log names with no page", () => {
    const notes = {
      "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
      "Exercises/Bench Press.md": {},
    };

    afterEach(() => jest.restoreAllMocks());

    const orphanNames = (el: HTMLElement) =>
      Array.from(el.querySelectorAll(".workout-audit-orphans table.workout-card-table tbody td:first-child")).map(
        (s) => s.textContent,
      );

    it("lists each name that finds no page, but not one an alias resolves", async () => {
      const { contentEl } = await open(notes, [
        "Bench Press",
        "Low row",
        "Panca",
        "panca",
        "Squat bulgaro",
      ]);

      const section = contentEl.querySelector(".workout-audit-orphans");
      expect(section?.textContent).toContain(t("modal.notices.auditOrphanCount", { count: 2 }));
      expect(orphanNames(contentEl)).toEqual(["Panca", "Squat bulgaro"]);
      expect(section?.textContent).toContain(t("modal.notices.auditOrphanSets", { count: 2 }));
    });

    it("counts one set in the singular", async () => {
      const { contentEl } = await open(notes, ["Bench Press", "Low row", "Squat bulgaro"]);

      const section = contentEl.querySelector(".workout-audit-orphans");
      expect(section?.textContent).toContain(t("modal.notices.auditOrphanSetOne"));
      expect(section?.textContent).not.toContain(
        t("modal.notices.auditOrphanSets", { count: 1 }),
      );
    });

    it("shows no section when every log name finds a page", async () => {
      const { contentEl } = await open(notes, ["Bench Press", "Low row"]);

      expect(contentEl.querySelector(".workout-audit-orphans")).toBeNull();
    });

    it("adds a name as an alias of the picked page and takes it off the list", async () => {
      const { contentEl, vault, plugin } = await open(notes, [
        "Bench Press",
        "Low row",
        "Panca",
        "Squat",
      ]);
      const ask = jest
        .spyOn(UnmatchedExerciseModal, "ask")
        .mockImplementation(async (_app, library) => ({
          action: "alias",
          page: library.pages().find((p) => p.file.basename === "Bench Press")!,
        }));

      const button = Array.from(
        contentEl.querySelectorAll<HTMLButtonElement>(".workout-audit-orphans tbody button"),
      )[0];
      expect(button.textContent).toBe(t("unmatchedExercise.addAlias"));
      button.click();
      await new Promise((r) => setTimeout(r, 0));

      expect(ask).toHaveBeenCalledWith(expect.anything(), expect.anything(), "Panca", {
        aliasOnly: true,
      });
      expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toEqual(["Panca"]);
      expect(orphanNames(contentEl)).toEqual(["Squat"]);
      // The sets keep the name they were logged under
      expect(plugin.renameExercise).not.toHaveBeenCalled();
    });

    it("changes nothing when the picker is cancelled", async () => {
      const { contentEl, vault } = await open(notes, ["Bench Press", "Low row", "Panca"]);
      jest.spyOn(UnmatchedExerciseModal, "ask").mockResolvedValue(null);

      contentEl.querySelector<HTMLButtonElement>(".workout-audit-orphans tbody button")!.click();
      await new Promise((r) => setTimeout(r, 0));

      expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toBeUndefined();
      expect(orphanNames(contentEl)).toEqual(["Panca"]);
    });
  });
});

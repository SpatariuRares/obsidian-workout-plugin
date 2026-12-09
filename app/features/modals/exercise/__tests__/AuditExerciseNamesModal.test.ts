/** @jest-environment jsdom */
import { AuditExerciseNamesModal } from "@app/features/modals/exercise/AuditExerciseNamesModal";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { logRow } from "@app/types/__tests__/logRow";
import { t } from "@app/i18n";

async function open(
  notes: ConstructorParameters<typeof FakeVault>[0],
  logNames: string[] = [],
) {
  const vault = new FakeVault(notes);
  const library = new ExerciseLibrary(vault.app as never, {
    exerciseFolderPath: "Exercises",
  });
  const openLinkText = jest.fn().mockResolvedValue(undefined);
  const app = { workspace: { openLinkText } };
  const plugin = {
    getWorkoutLogData: async () => logNames.map((exercise) => logRow({ exercise })),
    getExerciseLibrary: () => library,
  };
  const modal = new AuditExerciseNamesModal(app as never, plugin as never);
  await modal.onOpen();
  return { contentEl: modal.contentEl, openLinkText };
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
    expect(item?.textContent).toContain("Low row");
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
});

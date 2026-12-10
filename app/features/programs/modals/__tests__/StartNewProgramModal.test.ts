/** @jest-environment jsdom */
import { Notice } from "obsidian";
import { LocalizationService, t } from "@app/i18n";
import { createObsidianContainer } from "@app/components/__tests__/obsidianDomMocks";
import { StartNewProgramModal } from "@app/features/programs/modals/StartNewProgramModal";
import type { ArchivePlan, ArchiveResult } from "@app/services/programs/ProgramArchive";

beforeAll(() => LocalizationService.initialize({} as never));

function planFor(archiveName = "2026-12-10", writeIndex = true, legacySets = 0): ArchivePlan {
  return {
    sourceFolder: "Workouts",
    archiveName,
    archiveFolder: `Archive/${archiveName}`,
    notes: [
      {
        path: "Workouts/Day 1.md",
        name: "Day 1",
        id: "day1id",
        destination: `Archive/${archiveName}/Day 1.md`,
        sessions: 12,
        exercises: 5,
      },
      {
        path: "Workouts/Day 2.md",
        name: "Day 2",
        destination: `Archive/${archiveName}/Day 2.md`,
        sessions: 3,
        exercises: 4,
      },
    ],
    skipped: [{ path: "Workouts/Template.md", reason: "noBlocks" }],
    legacySets,
    writeIndex,
    indexNotes: writeIndex
      ? [
          { kind: "archive", path: `Archive/${archiveName}/${archiveName}.md`, text: "" },
          { kind: "current", path: "Program.md", text: "" },
        ]
      : [],
    token: `token-${archiveName}-${writeIndex}`,
  };
}

async function openModal(
  apply: ArchiveResult = { status: "done", archiveFolder: "Archive/2026-12-10", moved: ["a", "b"] },
  legacySets = 0,
) {
  const archive = {
    plan: jest.fn(
      async (_today: Date, options: { archiveName?: string; writeIndex?: boolean } = {}) =>
        planFor(options.archiveName, options.writeIndex, legacySets),
    ),
    apply: jest.fn(async () => apply),
  };
  const modal = new StartNewProgramModal({} as never, archive);
  const close = jest.fn();
  Object.assign(modal, { contentEl: createObsidianContainer(), close });
  await modal.load();
  const el = modal.contentEl;
  const buttons = () => [...el.querySelectorAll<HTMLButtonElement>(".workout-modal-actions button")];
  return { modal, archive, close, el, buttons };
}

describe("StartNewProgramModal", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the destination first, then each note with its id and counts, then the skipped notes", async () => {
    const { el } = await openModal();

    const text = el.textContent ?? "";
    expect(text).toContain("Archive/2026-12-10");
    expect(text.indexOf("Archive/2026-12-10")).toBeLessThan(text.indexOf("Day 1"));
    expect(text).toContain("day1id");
    expect(text).toContain(t("programs.preview.idAssigned"));
    expect(text).toContain(
      t("programs.preview.counts", {
        sessions: t("programs.preview.sessions", { count: 12 }),
        exercises: t("programs.preview.exercises", { count: 5 }),
      }),
    );
    expect(text).toContain("Workouts/Template.md");
    expect(text).toContain(t("programs.preview.skipReasons.noBlocks"));
    expect(el.querySelector(".workout-program-archive-legacy")).toBeNull();
  });

  it("says how many old sets receive their note's id and that the log is backed up first", async () => {
    const { el } = await openModal(undefined, 42);

    expect(el.querySelector(".workout-program-archive-legacy")?.textContent).toBe(
      t("programs.preview.legacySets", { count: 42 }),
    );
    expect(t("programs.preview.legacySets", { count: 42 })).toContain("42");
  });

  it("says one session, one exercise and one set in the singular", async () => {
    const archive = {
      plan: jest.fn(async () => {
        const plan = planFor("2026-12-10", false, 1);
        plan.notes = [{ ...plan.notes[0], sessions: 1, exercises: 1 }];
        return plan;
      }),
      apply: jest.fn(),
    };
    const modal = new StartNewProgramModal({} as never, archive);
    Object.assign(modal, { contentEl: createObsidianContainer(), close: jest.fn() });
    await modal.load();
    const el = modal.contentEl;

    expect(el.querySelector(".workout-program-archive-detail")?.textContent).toContain(
      `${t("programs.preview.sessionOne")} · ${t("programs.preview.exerciseOne")}`,
    );
    expect(el.querySelector(".workout-program-archive-legacy")?.textContent).toBe(
      t("programs.preview.legacySetOne"),
    );
  });

  it("marks Archive and start as destructive", async () => {
    const { buttons } = await openModal();

    const confirm = buttons().find((b) => b.textContent === t("programs.preview.confirm"));
    expect(confirm?.classList.contains("workout-btn-danger")).toBe(true);
  });

  it("changes nothing on Cancel", async () => {
    const { archive, close, buttons } = await openModal();

    buttons().find((b) => b.textContent === t("modal.buttons.cancel"))?.click();

    expect(close).toHaveBeenCalled();
    expect(archive.apply).not.toHaveBeenCalled();
  });

  it("archives the plan shown and closes", async () => {
    const { archive, close, buttons } = await openModal();

    buttons().find((b) => b.textContent === t("programs.preview.confirm"))?.click();
    await flush();

    expect(archive.apply).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token-2026-12-10-true" }),
    );
    expect(close).toHaveBeenCalled();
    expect(Notice).toHaveBeenCalledWith(
      t("programs.messages.done", { count: 2, folder: "Archive/2026-12-10" }),
    );
  });

  it("recomputes the plan when the archive name changes, and archives that one", async () => {
    const { el, archive, buttons } = await openModal();
    const input = el.querySelector<HTMLInputElement>("input")!;

    input.value = "Block A";
    input.dispatchEvent(new Event("input"));
    await flush();

    expect(archive.plan).toHaveBeenLastCalledWith(expect.any(Date), {
      archiveName: "Block A",
      writeIndex: true,
    });
    expect(el.textContent).toContain("Archive/Block A");
    buttons().find((b) => b.textContent === t("programs.preview.confirm"))?.click();
    await flush();
    expect(archive.apply).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token-Block A-true" }),
    );
  });

  it("shows the index toggle and the index notes the plan writes", async () => {
    const { el } = await openModal();

    const toggle = el.querySelector<HTMLInputElement>("input[type=checkbox]")!;
    expect(toggle.checked).toBe(true);
    expect(el.textContent).toContain(t("programs.preview.writeIndex"));
    expect(el.textContent).toContain(t("programs.preview.indexNotes", { count: 2 }));
    expect(el.textContent).toContain("Archive/2026-12-10/2026-12-10.md");
    expect(el.textContent).toContain(t("programs.preview.indexCreate"));
    expect(el.textContent).toContain("Program.md");
    expect(el.textContent).toContain(t("programs.preview.indexRewrite"));
  });

  it("recomputes the plan without index notes when the toggle is turned off, and archives that one", async () => {
    const { el, archive, buttons } = await openModal();
    const toggle = el.querySelector<HTMLInputElement>("input[type=checkbox]")!;

    toggle.checked = false;
    toggle.dispatchEvent(new Event("change"));
    await flush();

    expect(archive.plan).toHaveBeenLastCalledWith(expect.any(Date), {
      archiveName: "2026-12-10",
      writeIndex: false,
    });
    expect(el.textContent).not.toContain("Program.md");
    buttons().find((b) => b.textContent === t("programs.preview.confirm"))?.click();
    await flush();
    expect(archive.apply).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token-2026-12-10-false", writeIndex: false }),
    );
  });

  it("stays open and says which notes moved when a move fails", async () => {
    const { el, close, buttons } = await openModal({
      status: "failed",
      archiveFolder: "Archive/2026-12-10",
      moved: ["Workouts/Day 1.md"],
      failedAt: "Workouts/Day 2.md",
      error: "disk full",
    });

    buttons().find((b) => b.textContent === t("programs.preview.confirm"))?.click();
    await flush();

    expect(close).not.toHaveBeenCalled();
    expect(el.textContent).toContain(
      t("programs.messages.failed", { note: "Workouts/Day 2.md", error: "disk full" }),
    );
    expect(el.textContent).toContain("Workouts/Day 1.md");
  });
});

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

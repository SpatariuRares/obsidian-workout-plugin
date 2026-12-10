/** @jest-environment jsdom */
import { Notice } from "obsidian";
import { LocalizationService, t } from "@app/i18n";
import { createObsidianContainer } from "@app/components/__tests__/obsidianDomMocks";
import { wizardHandles } from "@app/features/modals/base/__tests__/wizardHarness";
import { StartNewProgramModal } from "@app/features/programs/modals/StartNewProgramModal";
import {
  ProgramArchive,
  type ArchivePlan,
  type ArchiveResult,
  type PlanOptions,
} from "@app/services/programs/ProgramArchive";
import type { PlanDay } from "@app/services/programs/ProgramDays";

beforeAll(() => LocalizationService.initialize({} as never));

const checker = new ProgramArchive({ settings: { timerPresets: {} } } as never);

function planFor(options: PlanOptions = {}, legacySets = 0): ArchivePlan {
  const archiveName = options.archiveName ?? "2026-12-10";
  const writeIndex = options.writeIndex ?? true;
  const days = (options.days ?? []).map((day) => ({
    ...day,
    path: `Workouts/${day.name}.md`,
    errors: [],
    problems: day.blocks.map(() => ({ errors: [], warnings: [] })),
  }));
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
    days,
    token: `token-${archiveName}-${writeIndex}-${days.map((d) => d.name).join("+")}`,
  };
}

const DONE: ArchiveResult = {
  status: "done",
  archiveFolder: "Archive/2026-12-10",
  moved: ["a", "b"],
  created: [],
};

async function openModal(apply: ArchiveResult = DONE, legacySets = 0) {
  const archive = {
    plan: jest.fn(async (_today: Date, options: PlanOptions = {}) => planFor(options, legacySets)),
    apply: jest.fn(async () => apply),
    checkDays: (plan: ArchivePlan, days: PlanDay[]) => checker.checkDays(plan, days),
  };
  const modal = new StartNewProgramModal({} as never, archive);
  const close = jest.fn();
  const contentEl = createObsidianContainer();
  document.body.appendChild(contentEl);
  Object.assign(modal, { contentEl, close });
  await modal.load();
  const el = modal.contentEl;
  const wizard = wizardHandles(el);
  const confirmButton = () => wizard.button(t("programs.preview.confirm"));
  const dayInputs = () =>
    [...wizard.panel("days").querySelectorAll<HTMLInputElement>("input[type='text']")];
  const addDay = (name: string) => {
    wizard.button(t("programs.days.add"))!.click();
    const input = dayInputs().at(-1)!;
    input.value = name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return { modal, archive, close, el, ...wizard, confirmButton, dayInputs, addDay };
}

describe("StartNewProgramModal: Archive step", () => {
  beforeEach(() => jest.clearAllMocks());

  it("is the first of three steps: Archive, Days, Summary", async () => {
    const { el, visible } = await openModal();

    expect(
      [...el.querySelectorAll(".workout-wizard-step-label")].map((s) => s.textContent),
    ).toEqual([
      t("programs.wizard.archive"),
      t("programs.wizard.days"),
      t("programs.wizard.summary"),
    ]);
    expect(visible()).toEqual(["archive"]);
    expect(el.querySelector(".workout-wizard-footer")).not.toBeNull();
  });

  it("shows the destination first, then each note with its id and counts, then the skipped notes", async () => {
    const { panel } = await openModal();

    const text = panel("archive").textContent ?? "";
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
    expect(panel("archive").querySelector(".workout-program-archive-legacy")).toBeNull();
  });

  it("says how many old sets receive their note's id and that the log is backed up first", async () => {
    const { panel } = await openModal(undefined, 42);

    expect(panel("archive").querySelector(".workout-program-archive-legacy")?.textContent).toBe(
      t("programs.preview.legacySets", { count: 42 }),
    );
  });

  it("says one session, one exercise and one set in the singular", async () => {
    const archive = {
      plan: jest.fn(async () => {
        const plan = planFor({ writeIndex: false }, 1);
        plan.notes = [{ ...plan.notes[0], sessions: 1, exercises: 1 }];
        return plan;
      }),
      apply: jest.fn(),
      checkDays: jest.fn(() => []),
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

  it("recomputes the plan when the archive name changes", async () => {
    const { panel, archive } = await openModal();
    const input = panel("archive").querySelector<HTMLInputElement>("input[type='text']")!;

    input.value = "Block A";
    input.dispatchEvent(new Event("input"));
    await flush();

    expect(archive.plan).toHaveBeenLastCalledWith(expect.any(Date), {
      archiveName: "Block A",
      writeIndex: true,
    });
    expect(panel("archive").textContent).toContain("Archive/Block A");
  });

  it("shows the index toggle and the index notes, and replans without them when turned off", async () => {
    const { panel, archive } = await openModal();
    const archiveStep = panel("archive");
    const toggle = archiveStep.querySelector<HTMLInputElement>("input[type=checkbox]")!;

    expect(toggle.checked).toBe(true);
    expect(archiveStep.textContent).toContain(t("programs.preview.indexNotes", { count: 2 }));
    expect(archiveStep.textContent).toContain(t("programs.preview.indexRewrite"));

    toggle.checked = false;
    toggle.dispatchEvent(new Event("change"));
    await flush();

    expect(archive.plan).toHaveBeenLastCalledWith(expect.any(Date), {
      archiveName: "2026-12-10",
      writeIndex: false,
    });
    expect(archiveStep.textContent).not.toContain("Program.md");
  });
});

describe("StartNewProgramModal: Days step", () => {
  beforeEach(() => jest.clearAllMocks());

  it("adds, renames and removes days, and plans the ones left on Summary", async () => {
    const { next, visible, addDay, dayInputs, panel, archive, button } = await openModal();
    next();
    expect(visible()).toEqual(["days"]);

    addDay("Upper A");
    addDay("Lowr A");
    addDay("Pull");
    const second = dayInputs()[1];
    second.value = "Lower A";
    second.dispatchEvent(new Event("input", { bubbles: true }));
    panel("days")
      .querySelectorAll<HTMLButtonElement>(`[aria-label="${t("programs.days.remove")}"]`)[2]
      .click();
    expect(dayInputs().map((i) => i.value)).toEqual(["Upper A", "Lower A"]);

    next();
    await flush();

    expect(visible()).toEqual(["summary"]);
    expect(archive.plan).toHaveBeenLastCalledWith(expect.any(Date), {
      archiveName: "2026-12-10",
      writeIndex: true,
      days: [
        { name: "Upper A", blocks: [{ type: "workout-session" }] },
        { name: "Lower A", blocks: [{ type: "workout-session" }] },
      ],
    });
    const summary = panel("summary").textContent ?? "";
    expect(summary).toContain(t("programs.summary.create", { count: 2 }));
    expect(summary).toContain("Workouts/Upper A.md");
    expect(summary).toContain("Workouts/Lower A.md");
    expect(summary).toContain("Day 1");
    expect(button(t("programs.preview.confirm"))).toBeDefined();
  });

  it.each([
    ["  ", "emptyName"],
    ["Upper: A", "invalidName"],
    ["template", "nameTaken"],
  ])("blocks Next for the day name %j (%s)", async (name, error) => {
    const { next, visible, addDay, panel } = await openModal();
    next();

    addDay(name);
    next();

    expect(visible()).toEqual(["days"]);
    expect(panel("days").textContent).toContain(
      t(`programs.days.errors.${error}`, { folder: "Workouts" }),
    );
  });

  it("blocks Next for two days with the same name, whatever the case, and lets through once renamed", async () => {
    const { next, visible, addDay, panel, dayInputs } = await openModal();
    next();
    addDay("Upper A");
    addDay("UPPER A");

    next();
    expect(visible()).toEqual(["days"]);
    expect(panel("days").textContent).toContain(t("programs.days.errors.duplicateName"));

    const second = dayInputs()[1];
    second.value = "Upper B";
    second.dispatchEvent(new Event("input", { bubbles: true }));
    next();
    await flush();
    expect(visible()).toEqual(["summary"]);
  });

  it("goes on with no days, as an archive only", async () => {
    const { next, visible, panel } = await openModal();
    next();
    expect(panel("days").textContent).toContain(t("programs.days.none"));

    next();
    await flush();

    expect(visible()).toEqual(["summary"]);
    expect(panel("summary").textContent).toContain(t("programs.summary.noDays"));
  });
});

describe("StartNewProgramModal: Summary and confirm", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([0, 1, 2])("changes nothing on Cancel at step %i", async (steps) => {
    const { next, cancel, archive, close, addDay } = await openModal();
    if (steps > 0) next();
    if (steps > 0) addDay("Upper A");
    if (steps > 1) next();
    await flush();

    cancel();

    expect(close).toHaveBeenCalled();
    expect(archive.apply).not.toHaveBeenCalled();
  });

  it("archives and starts with the plan shown on Summary, and closes", async () => {
    const { next, addDay, confirmButton, archive, close } = await openModal({
      ...DONE,
      created: ["Workouts/Upper A.md"],
    });
    next();
    addDay("Upper A");
    next();
    await flush();

    expect(confirmButton()?.classList.contains("workout-btn-danger")).toBe(true);
    confirmButton()!.click();
    await flush();

    expect(archive.apply).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token-2026-12-10-true-Upper A" }),
    );
    expect(close).toHaveBeenCalled();
    expect(Notice).toHaveBeenCalledWith(
      [
        t("programs.messages.done", { count: 2, folder: "Archive/2026-12-10" }),
        t("programs.messages.createdOne", { folder: "Workouts" }),
      ].join("\n"),
    );
  });

  it("stays open and says which notes moved and which were created when a step fails", async () => {
    const { next, addDay, confirmButton, close, panel } = await openModal({
      status: "failed",
      archiveFolder: "Archive/2026-12-10",
      moved: ["Workouts/Day 1.md"],
      created: ["Workouts/Upper A.md"],
      failedAt: "Workouts/Lower A.md",
      error: "disk full",
    });
    next();
    addDay("Upper A");
    addDay("Lower A");
    next();
    await flush();

    confirmButton()!.click();
    await flush();

    expect(close).not.toHaveBeenCalled();
    const text = panel("summary").textContent ?? "";
    expect(text).toContain(
      t("programs.messages.failed", { note: "Workouts/Lower A.md", error: "disk full" }),
    );
    expect(text).toContain(t("programs.preview.moved", { notes: "Workouts/Day 1.md" }));
    expect(text).toContain(t("programs.summary.alreadyCreated", { notes: "Workouts/Upper A.md" }));
  });

  it("shows the new plan and says so when the folder changed since the summary", async () => {
    const stale = planFor({ archiveName: "2026-12-10 (2)" });
    const { next, confirmButton, close, panel } = await openModal({ status: "stale", plan: stale });
    next();
    next();
    await flush();

    confirmButton()!.click();
    await flush();

    expect(close).not.toHaveBeenCalled();
    expect(panel("summary").textContent).toContain("Archive/2026-12-10 (2)");
    expect(panel("summary").textContent).toContain(t("programs.messages.stale"));
  });
});

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

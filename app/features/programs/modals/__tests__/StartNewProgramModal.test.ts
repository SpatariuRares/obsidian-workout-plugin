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
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { InsertSetsModal } from "@app/features/tables/modals/InsertSetsModal";
import { InsertChartModal } from "@app/features/charts/modals/InsertChartModal";
import { InsertTimerModal } from "@app/features/timer/modals/InsertTimerModal";
import { FormatUtils } from "@app/utils/FormatUtils";

beforeAll(() => LocalizationService.initialize({} as never));

/** The real day checks (names, blocks, warnings) over two exercise pages, Squat and Dips */
function dayChecker() {
  const pages = new FakeVault();
  pages.note("Exercises/Squat.md", "", { aliases: ["squats"] });
  pages.note("Exercises/Dips.md", "");
  return new ProgramArchive({
    settings: { timerPresets: {} },
    exercises: new ExerciseLibrary(pages.app as never, { exerciseFolderPath: "Exercises" }),
  } as never);
}

function planFor(options: PlanOptions = {}, legacySets = 0): ArchivePlan {
  const archiveName = options.archiveName ?? "2026-12-10";
  const writeIndex = options.writeIndex ?? true;
  const days = dayChecker().checkDays(
    { sourceFolder: "Workouts", skipped: [], indexNotes: [] },
    options.days ?? [],
  );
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
  const checker = dayChecker();
  const archive = {
    plan: jest.fn(async (_today: Date, options: PlanOptions = {}) => planFor(options, legacySets)),
    apply: jest.fn(async () => apply),
    checkDays: checker.checkDays.bind(checker),
  };
  const modal = new StartNewProgramModal({} as never, archive, {} as never);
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

  it("is the first of four steps: Archive, Days, Blocks, Summary", async () => {
    const { el, visible } = await openModal();

    expect(
      [...el.querySelectorAll(".workout-wizard-step-label")].map((s) => s.textContent),
    ).toEqual([
      t("programs.wizard.archive"),
      t("programs.wizard.days"),
      t("programs.wizard.blocks"),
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
    const modal = new StartNewProgramModal({} as never, archive, {} as never);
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
    expect(visible()).toEqual(["blocks"]);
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
    next();
    await flush();
    expect(visible()).toEqual(["summary"]);
  });

  it("unlocks the next steps in the stepper as soon as a day's name is fixed", async () => {
    const { next, addDay, dayInputs, tab } = await openModal();
    next();
    addDay("Upper: A");
    expect(tab(3).disabled).toBe(true);

    const input = dayInputs()[0];
    input.value = "Upper A";
    input.dispatchEvent(new Event("input"));

    expect(tab(3).disabled).toBe(false);
    expect(tab(4).disabled).toBe(false);
  });

  it("goes on with no days, as an archive only", async () => {
    const { next, visible, panel } = await openModal();
    next();
    expect(panel("days").textContent).toContain(t("programs.days.none"));

    next();
    next();
    await flush();

    expect(visible()).toEqual(["summary"]);
    expect(panel("summary").textContent).toContain(t("programs.summary.noDays"));
  });
});

describe("StartNewProgramModal: Summary and confirm", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([0, 1, 2, 3])("changes nothing on Cancel at step %i", async (steps) => {
    const { next, cancel, archive, close, addDay } = await openModal();
    if (steps > 0) next();
    if (steps > 0) addDay("Upper A");
    if (steps > 1) next();
    if (steps > 2) next();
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

  it("keeps the latest summary plan when an older one is read after it", async () => {
    const { next, back, addDay, confirmButton, archive, panel } = await openModal();
    const pending: Array<(plan: ArchivePlan) => void> = [];
    archive.plan.mockImplementation(
      (_today: Date, _options?: PlanOptions) =>
        new Promise<ArchivePlan>((resolve) => pending.push(resolve)),
    );
    next();
    addDay("Upper A");
    next();
    next(); // Summary: the first plan is asked for
    back();
    next(); // Summary again: a second plan is asked for

    pending[1](planFor({ archiveName: "Newer", days: [{ name: "Upper A", blocks: [] }] }));
    await flush();
    pending[0](planFor({ archiveName: "Older" }));
    await flush();

    expect(panel("summary").textContent).toContain("Archive/Newer");
    confirmButton()!.click();
    await flush();
    expect(archive.apply).toHaveBeenCalledWith(
      expect.objectContaining({ archiveName: "Newer" }),
    );
  });

  it("shows the new plan and says so when the folder changed since the summary", async () => {
    const stale = planFor({ archiveName: "2026-12-10 (2)" });
    const { next, confirmButton, close, panel } = await openModal({ status: "stale", plan: stale });
    next();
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

describe("StartNewProgramModal: Blocks step", () => {
  const SQUAT = { exercise: "Squat", sets: 4, targetReps: 8, rest: 120 };
  const PAIR = { exercises: ["Squat", "Dips"], sets: 3, targetReps: 10 };
  const CHART = { exercise: "Squat", type: "e1rm" as const };
  const TIMER = { duration: 90 };

  beforeEach(() => jest.restoreAllMocks());

  /** The pick forms stubbed: each resolves the values queued on it */
  function stubPicks() {
    return {
      sets: jest.spyOn(InsertSetsModal, "pick"),
      chart: jest.spyOn(InsertChartModal, "pick"),
      timer: jest.spyOn(InsertTimerModal, "pick"),
    };
  }

  async function openBlocks(...days: string[]) {
    const ctx = await openModal();
    ctx.next();
    for (const day of days) ctx.addDay(day);
    ctx.next();
    const step = () => ctx.panel("blocks");
    const dayEl = (n: number) =>
      step().querySelectorAll<HTMLElement>(".workout-program-blocks-day")[n];
    const rows = (n: number) => [
      ...dayEl(n).querySelectorAll<HTMLElement>(".workout-program-block"),
    ];
    const rowText = (n: number) =>
      rows(n).map((row) =>
        [
          ".workout-program-block-kind",
          ".workout-program-block-title",
          ".workout-program-block-summary",
        ]
          .map((cls) => row.querySelector(cls)?.textContent ?? "")
          .join("|"),
      );
    type AddKey = "addExercise" | "addChart" | "addTimer" | "addSession" | "addDuration";
    const addButton = (n: number, key: AddKey) =>
      [...dayEl(n).querySelectorAll("button")].find(
        (b) => b.textContent === t(`programs.blocks.${key}`),
      )!;
    const add = (n: number, key: AddKey) => addButton(n, key).click();
    // The block types of a day's rows, read back from their kind labels
    const kinds = (n: number) =>
      rows(n).map((row) => {
        const text = row.querySelector(".workout-program-block-kind")?.textContent;
        return KINDS.find((type) => t(`programs.blocks.kinds.${type}`) === text);
      });
    const remove = (row: HTMLElement) =>
      row.querySelector<HTMLButtonElement>(`[aria-label="${t("programs.blocks.remove")}"]`)!.click();
    const key = (row: HTMLElement, name: string) =>
      row.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
    const plannedDays = () => (ctx.archive.plan.mock.calls.at(-1)?.[1] as PlanOptions).days;
    return { ...ctx, step, dayEl, rows, rowText, add, addButton, kinds, remove, key, plannedDays };
  }

  const SESSION = "workout-session";
  const DURATION = "workout-duration";
  const EXERCISE = "workout-sets";
  const CHART_KIND = "workout-chart";
  const KINDS = [SESSION, DURATION, EXERCISE, CHART_KIND, "workout-timer"];

  it("adds a duration block, and disables + Session and + Duration while the day has one", async () => {
    const { add, addButton, kinds, rows, remove } = await openBlocks("Upper A", "Lower A");

    expect(addButton(0, "addSession").disabled).toBe(true);
    expect(addButton(0, "addDuration").disabled).toBe(false);

    add(0, "addDuration");
    expect(kinds(0)).toEqual([SESSION, DURATION]);
    expect(addButton(0, "addDuration").disabled).toBe(true);
    expect(addButton(1, "addDuration").disabled).toBe(false);

    remove(rows(0)[0]);
    expect(kinds(0)).toEqual([DURATION]);
    expect(addButton(0, "addSession").disabled).toBe(false);

    add(0, "addSession");
    expect(kinds(0)).toEqual([DURATION, SESSION]);
    remove(rows(0)[0]);
    expect(addButton(0, "addDuration").disabled).toBe(false);
  });

  it("has no edit on session and duration rows, and ignores a double click or Enter on them", async () => {
    const picks = stubPicks();
    const { add, rows, key } = await openBlocks("Upper A");
    add(0, "addDuration");

    for (const row of rows(0)) {
      expect(row.querySelector(`[aria-label="${t("programs.blocks.edit")}"]`)).toBeNull();
      row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      key(row, "Enter");
    }
    await flush();

    expect(picks.sets).not.toHaveBeenCalled();
    expect(picks.chart).not.toHaveBeenCalled();
    expect(picks.timer).not.toHaveBeenCalled();
  });

  it("moves a block with ↑/↓ within its day only, keeps it focused, and plans the order shown", async () => {
    const picks = stubPicks();
    picks.sets.mockResolvedValueOnce(SQUAT);
    picks.chart.mockResolvedValueOnce(CHART);
    const { add, rows, kinds, key, next, plannedDays } = await openBlocks("Upper A", "Lower A");
    add(0, "addExercise");
    await flush();
    add(0, "addDuration");
    add(1, "addChart");
    await flush();

    key(rows(0)[2], "ArrowUp");
    expect(kinds(0)).toEqual([SESSION, DURATION, EXERCISE]);
    expect(document.activeElement).toBe(rows(0)[1]);
    key(rows(0)[1], "ArrowUp");
    expect(kinds(0)).toEqual([DURATION, SESSION, EXERCISE]);
    // The first block never goes up into the day before, the last never down into the next
    key(rows(0)[0], "ArrowUp");
    key(rows(0)[2], "ArrowDown");
    key(rows(1)[0], "ArrowUp");
    expect(kinds(0)).toEqual([DURATION, SESSION, EXERCISE]);
    expect(kinds(1)).toEqual([SESSION, CHART_KIND]);
    key(rows(1)[0], "ArrowDown");
    expect(kinds(1)).toEqual([CHART_KIND, SESSION]);

    next();
    await flush();
    expect(plannedDays()).toEqual([
      {
        name: "Upper A",
        blocks: [
          { type: "workout-duration" },
          { type: "workout-session" },
          { type: "workout-sets", params: SQUAT },
        ],
      },
      {
        name: "Lower A",
        blocks: [{ type: "workout-chart", params: CHART }, { type: "workout-session" }],
      },
    ]);
  });

  it("edits the block in its new place after a move, and never opens the form on a double click on the grip", async () => {
    const picks = stubPicks();
    picks.sets.mockResolvedValueOnce(SQUAT);
    const { add, rows, key, rowText } = await openBlocks("Upper A");
    add(0, "addExercise");
    await flush();
    key(rows(0)[1], "ArrowUp");

    const grip = rows(0)[0].querySelector<HTMLElement>(".workout-program-block-grip")!;
    expect(grip.getAttribute("aria-label")).toBe(t("programs.blocks.move"));
    grip.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
    expect(picks.sets).toHaveBeenCalledTimes(1);

    picks.sets.mockResolvedValueOnce({ ...SQUAT, sets: 2 });
    rows(0)[0].dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
    expect(picks.sets).toHaveBeenLastCalledWith({}, {}, SQUAT);
    expect(rowText(0)[0]).toContain("2 × 8");
  });

  it("adds exercise, chart and timer blocks after the session, and plans them in order on Summary", async () => {
    const picks = stubPicks();
    picks.sets.mockResolvedValueOnce(SQUAT).mockResolvedValueOnce(PAIR);
    picks.chart.mockResolvedValueOnce(CHART);
    picks.timer.mockResolvedValueOnce(TIMER);
    const { visible, add, rowText, next, plannedDays, panel } = await openBlocks(
      "Upper A",
      "Lower A",
    );
    expect(visible()).toEqual(["blocks"]);

    add(0, "addExercise");
    await flush();
    add(0, "addTimer");
    await flush();
    add(0, "addExercise");
    await flush();
    add(1, "addChart");
    await flush();

    expect(picks.sets).toHaveBeenCalledWith({}, {}, undefined);
    expect(rowText(0)).toEqual([
      `${t("programs.blocks.kinds.workout-session")}||`,
      `${t("programs.blocks.kinds.workout-sets")}|Squat|4 × 8 · ${FormatUtils.formatDuration(120)}`,
      `${t("programs.blocks.kinds.workout-timer")}|${t("timer.countdown")}|${FormatUtils.formatDuration(90)}`,
      `${t("programs.blocks.kinds.workout-sets")}|Squat + Dips|${t("programs.blocks.superset")} · 3 × 10`,
    ]);
    expect(rowText(1)).toEqual([
      `${t("programs.blocks.kinds.workout-session")}||`,
      `${t("programs.blocks.kinds.workout-chart")}|Squat|${t("charts.types.e1rm")}`,
    ]);

    next();
    await flush();
    expect(plannedDays()).toEqual([
      {
        name: "Upper A",
        blocks: [
          { type: "workout-session" },
          { type: "workout-sets", params: SQUAT },
          { type: "workout-timer", params: TIMER },
          { type: "workout-sets", params: PAIR },
        ],
      },
      {
        name: "Lower A",
        blocks: [{ type: "workout-session" }, { type: "workout-chart", params: CHART }],
      },
    ]);
    const summary = panel("summary").textContent ?? "";
    expect(summary).toContain("Squat + Dips");
    expect(summary).toContain(`${t("programs.blocks.superset")} · 3 × 10`);
    expect(summary).toContain(t("charts.types.e1rm"));
  });

  it("adds nothing when a pick form is cancelled", async () => {
    stubPicks().sets.mockResolvedValueOnce(null);
    const { add, rows } = await openBlocks("Upper A");

    add(0, "addExercise");
    await flush();

    expect(rows(0)).toHaveLength(1);
  });

  it("edits a block in place by ✎, double click and Enter, and keeps it when the edit is cancelled", async () => {
    const picks = stubPicks();
    picks.sets.mockResolvedValueOnce(SQUAT);
    picks.timer.mockResolvedValueOnce(TIMER);
    const { add, rows, rowText } = await openBlocks("Upper A");
    add(0, "addExercise");
    await flush();
    add(0, "addTimer");
    await flush();

    picks.sets.mockResolvedValueOnce({ ...SQUAT, sets: 5 });
    rows(0)[1]
      .querySelector<HTMLButtonElement>(`[aria-label="${t("programs.blocks.edit")}"]`)!
      .click();
    await flush();
    expect(picks.sets).toHaveBeenLastCalledWith({}, {}, SQUAT);
    expect(rowText(0)[1]).toContain("5 × 8");

    picks.timer.mockResolvedValueOnce({ duration: 60 });
    rows(0)[2].dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
    expect(picks.timer).toHaveBeenLastCalledWith({}, {}, TIMER);
    expect(rowText(0)[2]).toContain(FormatUtils.formatDuration(60));

    picks.sets.mockResolvedValueOnce(null);
    rows(0)[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect(picks.sets).toHaveBeenLastCalledWith({}, {}, { ...SQUAT, sets: 5 });
    expect(rowText(0)[1]).toContain("5 × 8");
    expect(rowText(0)).toHaveLength(3);
  });

  it("removes a block, the session included, with its delete button", async () => {
    stubPicks().chart.mockResolvedValueOnce(CHART);
    const { add, rows, kinds, remove } = await openBlocks("Upper A");
    add(0, "addChart");
    await flush();

    remove(rows(0)[1]);
    expect(kinds(0)).toEqual([SESSION]);
    remove(rows(0)[0]);
    expect(rows(0)).toHaveLength(0);
  });

  it("warns about an exercise with no page and shows an alias as its page, on Blocks and Summary, without blocking", async () => {
    stubPicks().sets.mockResolvedValueOnce({ exercises: ["squats", "Lunge"] });
    const { add, step, next, visible, panel, rowText } = await openBlocks("Upper A");
    add(0, "addExercise");
    await flush();

    const warning = t("programs.blocks.warnings.noPage", { exercise: "Lunge" });
    expect(step().querySelector(".workout-program-block-warning")?.textContent).toBe(warning);
    expect(rowText(0)[1]).toContain("Squat + Lunge");

    next();
    await flush();
    expect(visible()).toEqual(["summary"]);
    expect(panel("summary").textContent).toContain(warning);
  });
});

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

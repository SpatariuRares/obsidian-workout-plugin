import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { logRow } from "@app/types/__tests__/logRow";
import type { WorkoutChartsSettings, WorkoutLogData } from "@app/types/WorkoutLogData";
import { ProgramArchive, type ProgramSettings } from "@app/services/programs/ProgramArchive";
import { WorkoutLogFile } from "@app/services/data/WorkoutLogFile";
import { InMemoryLogStorage } from "@app/services/data/__tests__/InMemoryLogStorage";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import type { WorkoutEvent } from "@app/services/events/WorkoutEventTypes";
import { TrainingHistory } from "@app/services/history/TrainingHistory";
import { LocalizationService, t } from "@app/i18n";
import { parseYaml } from "obsidian";
import { readWorkoutNote } from "@app/services/notes/WorkoutNote";
import { readSessionPlan } from "@app/features/session/business/sessionPlan";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { setsBlock } from "@app/features/tables/setsBlock";
import { chartBlock } from "@app/features/charts/chartBlock";
import { timerBlock } from "@app/features/timer/timerBlock";
import { TIMER_TYPE } from "@app/types/WorkoutConfigTypes";

beforeAll(() => LocalizationService.initialize({} as never));

const TODAY = new Date(2026, 11, 10, 9, 30);

const DAY_1 = [
  "# Day 1",
  "",
  "```workout-sets",
  "exercise: Squat",
  "sets: 3",
  "```",
  "",
  "```workout-sets",
  "exercise: Bench Press",
  "```",
].join("\n");

function setup(
  options: {
    settings?: Partial<ProgramSettings>;
    logs?: WorkoutLogData[];
    /** Alias → page name */
    aliases?: Record<string, string>;
    /** Exercise pages by name, with their aliases */
    pages?: Record<string, string[]>;
  } = {},
) {
  const vault = new FakeVault();
  vault.folderAt("Workouts");
  vault.folderAt("Archive");
  const settings: ProgramSettings = {
    currentProgramFolder: "Workouts",
    programArchiveFolder: "Archive",
    programArchiveNamePattern: "{date}",
    programIndexNote: "",
    writeProgramIndex: false,
    csvLogFilePath: "workout_logs.csv",
    timerPresets: {},
    ...options.settings,
  };
  const archive = new ProgramArchive({
    app: vault.app as never,
    settings,
    readLog: async () => options.logs ?? [],
    assignWorkoutIds: async () => 0,
    exercises: exerciseLibrary(options.aliases ?? {}, options.pages ?? {}),
    newId: counterIds(),
  });
  return { vault, archive, settings };
}

/**
 * The exercise pages, in a vault of their own so they never show among the
 * program's notes: one page per alias target and per entry of `pages`
 */
function exerciseLibrary(aliases: Record<string, string>, pages: Record<string, string[]>) {
  const named: Record<string, string[]> = { ...pages };
  for (const [alias, page] of Object.entries(aliases)) {
    named[page] = [...(named[page] ?? []), alias];
  }
  const vault = new FakeVault();
  for (const [name, list] of Object.entries(named)) {
    vault.note(`Exercises/${name}.md`, "", { aliases: list });
  }
  return new ExerciseLibrary(vault.app as never, { exerciseFolderPath: "Exercises" });
}

/** The archive over a real log: WorkoutLogFile on InMemoryLogStorage */
function setupWithLog(csv: string) {
  const vault = new FakeVault();
  vault.folderAt("Workouts");
  vault.folderAt("Archive");
  const storage = new InMemoryLogStorage(csv);
  const eventBus = new WorkoutEventBus();
  const events: WorkoutEvent[] = [];
  eventBus.on("log:bulk-changed", (payload) => events.push({ type: "log:bulk-changed", payload }));
  const logFile = new WorkoutLogFile(
    storage,
    { csvLogFilePath: "workout_logs.csv", weightUnit: "kg" } as WorkoutChartsSettings,
    eventBus,
    { retryDelayMs: 0 },
  );
  const archive = new ProgramArchive({
    app: vault.app as never,
    settings: {
      currentProgramFolder: "Workouts",
      programArchiveFolder: "Archive",
      programArchiveNamePattern: "{date}",
      programIndexNote: "",
      writeProgramIndex: false,
      csvLogFilePath: "workout_logs.csv",
      timerPresets: {},
    },
    readLog: () => logFile.read(),
    assignWorkoutIds: (assignments) => logFile.assignWorkoutIds(assignments),
  });
  return { vault, archive, storage, events, logFile };
}

/** A deterministic id generator: new-1, new-2 … */
function counterIds(): () => string {
  let n = 0;
  return () => `new-${++n}`;
}

const HEADER = "date,exercise,reps,weight,volume,origine,workout,timestamp,notes,protocol";

describe("ProgramArchive.plan", () => {
  it("lists the workout notes directly in the folder and skips the rest with a reason", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });
    vault.note("Workouts/Day 2.md", "```workout-timer\nduration: 60\n```");
    vault.note("Workouts/Template.md", "Just prose, no blocks");
    vault.note("Workouts/Old/Day 0.md", DAY_1);

    const plan = await archive.plan(TODAY);

    expect(plan.problem).toBeUndefined();
    expect(plan.archiveFolder).toBe("Archive/2026-12-10");
    expect(plan.notes.map((n) => [n.path, n.id, n.destination])).toEqual([
      ["Workouts/Day 1.md", "day1", "Archive/2026-12-10/Day 1.md"],
      ["Workouts/Day 2.md", undefined, "Archive/2026-12-10/Day 2.md"],
    ]);
    expect(plan.skipped).toEqual([
      { path: "Workouts/Old", reason: "subfolder" },
      { path: "Workouts/Template.md", reason: "noBlocks" },
    ]);
    expect(plan.token).toEqual(expect.any(String));
  });
});

describe("ProgramArchive.plan details", () => {
  it("counts each note's sessions and the distinct exercises of its plan", async () => {
    const { vault, archive } = setup({
      logs: [
        logRow({ date: "2026-12-01T10:00:00", workout: "Day 1", exercise: "Squat" }),
        logRow({ date: "2026-12-01T10:05:00", workout: "Day 1", exercise: "Bench Press" }),
        logRow({ date: "2026-12-08T10:00:00", workout: "[[Day 1]]", exercise: "Squat" }),
        logRow({ date: "2026-12-08T11:00:00", workout: "Day 2", exercise: "Squat" }),
      ],
    });
    vault.note("Workouts/Day 1.md", `${DAY_1}\n\n## Finisher\n\n\`\`\`workout-log\nexercise: squat\n\`\`\``);

    const plan = await archive.plan(TODAY);

    expect(plan.notes[0]).toMatchObject({ name: "Day 1", sessions: 2, exercises: 2 });
  });

  it("counts only the sessions of the note's id when it has one", async () => {
    const { vault, archive } = setup({
      logs: [
        logRow({ date: "2026-12-01T10:00:00", workout: "Day 1", workoutId: "new" }),
        logRow({ date: "2026-11-01T10:00:00", workout: "Day 1", workoutId: "old" }),
        logRow({ date: "2026-10-01T10:00:00", workout: "Day 1" }),
      ],
    });
    vault.note("Workouts/Day 1.md", DAY_1, { id: "new" });

    const plan = await archive.plan(TODAY);

    expect(plan.notes[0].sessions).toBe(2);
  });

  it("adds a suffix when the archive folder is taken", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1);
    vault.folderAt("Archive/2026-12-10");
    vault.note("Archive/2026-12-10 (2)/Day 1.md", DAY_1);

    const plan = await archive.plan(TODAY);

    expect(plan.archiveFolder).toBe("Archive/2026-12-10 (3)");
    expect(plan.notes[0].destination).toBe("Archive/2026-12-10 (3)/Day 1.md");
  });

  it("never nests folders from a typed name: characters a file name can't hold become dashes", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1);
    vault.folderAt("Archive/Block A-B");

    const plan = await archive.plan(TODAY, { archiveName: ' Block A/B ' });
    const odd = await archive.plan(TODAY, { archiveName: 'Q1: "push|pull"?' });
    const onlyIllegal = await archive.plan(TODAY, { archiveName: "///" });

    expect(plan.archiveName).toBe("Block A-B");
    expect(plan.archiveFolder).toBe("Archive/Block A-B (2)");
    expect(plan.notes[0].destination).toBe("Archive/Block A-B (2)/Day 1.md");
    expect(odd.archiveFolder).toBe("Archive/Q1- -push-pull--");
    expect(onlyIllegal.archiveFolder).toBe("Archive/2026-12-10");
  });

  it("names the folder from the pattern, or from the name typed in the preview", async () => {
    const { vault, archive } = setup({
      settings: { programArchiveNamePattern: "Program {date}" },
    });
    vault.note("Workouts/Day 1.md", DAY_1);

    expect((await archive.plan(TODAY)).archiveFolder).toBe("Archive/Program 2026-12-10");
    const named = await archive.plan(TODAY, { archiveName: " Hypertrophy block A " });
    expect(named.archiveName).toBe("Hypertrophy block A");
    expect(named.archiveFolder).toBe("Archive/Hypertrophy block A");
  });

  it("changes nothing in the vault", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1);
    const rename = jest.spyOn(vault.app.fileManager, "renameFile");
    const frontmatter = jest.spyOn(vault.app.fileManager, "processFrontMatter");
    const createFolder = jest.spyOn(vault.app.vault, "createFolder");

    await archive.plan(TODAY);

    expect(vault.paths()).toEqual(["Workouts/Day 1.md"]);
    expect(vault.frontmatter("Workouts/Day 1.md")).toBeUndefined();
    expect(rename).not.toHaveBeenCalled();
    expect(frontmatter).not.toHaveBeenCalled();
    expect(createFolder).not.toHaveBeenCalled();
  });

  it("gives the same token to the same plan and another once the folder changed", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1);
    const first = await archive.plan(TODAY);

    expect((await archive.plan(TODAY)).token).toBe(first.token);
    vault.note("Workouts/Day 2.md", DAY_1);
    expect((await archive.plan(TODAY)).token).not.toBe(first.token);
  });

  it("is an empty plan with the reason when no current-program folder is set", async () => {
    const { archive } = setup({ settings: { currentProgramFolder: "  " } });

    const plan = await archive.plan(TODAY);

    expect(plan.problem).toBe("noCurrentFolder");
    expect(plan.notes).toEqual([]);
  });

  it("says when the current-program folder does not exist", async () => {
    const { archive } = setup({ settings: { currentProgramFolder: "Nowhere" } });

    expect((await archive.plan(TODAY)).problem).toBe("currentFolderMissing");
  });
});

describe("ProgramArchive.apply", () => {
  it("gives notes without an id one, creates the folder and moves every note, leaving the folder empty", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });
    vault.note("Workouts/Day 2.md", DAY_1);
    vault.note("Workouts/Template.md", "No blocks");
    const rename = jest.spyOn(vault.app.fileManager, "renameFile");

    const plan = await archive.plan(TODAY, { archiveName: "Block A" });
    const result = await archive.apply(plan, TODAY);

    expect(result).toEqual({
      status: "done",
      archiveFolder: "Archive/Block A",
      moved: ["Workouts/Day 1.md", "Workouts/Day 2.md"],
      created: [],
    });
    expect(rename).toHaveBeenCalledTimes(2);
    expect(vault.paths()).toEqual([
      "Archive/Block A/Day 1.md",
      "Archive/Block A/Day 2.md",
      "Workouts/Template.md",
    ]);
    expect(vault.frontmatter("Archive/Block A/Day 1.md")).toEqual({ id: "day1" });
    expect(vault.frontmatter("Archive/Block A/Day 2.md")).toEqual({ id: expect.any(String) });
    expect(vault.content("Archive/Block A/Day 2.md")).toBe(DAY_1);
  });

  it("refuses a stale plan and changes nothing", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1);
    const plan = await archive.plan(TODAY);
    vault.note("Workouts/Day 2.md", DAY_1);

    const result = await archive.apply(plan, TODAY);

    expect(result.status).toBe("stale");
    expect(vault.paths()).toEqual(["Workouts/Day 1.md", "Workouts/Day 2.md"]);
    expect(vault.frontmatter("Workouts/Day 1.md")).toBeUndefined();
    expect(vault.app.vault.getAbstractFileByPath("Archive/2026-12-10")).toBeNull();
  });

  it("stops at a failing move and says which notes already moved", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });
    vault.note("Workouts/Day 2.md", DAY_1, { id: "b" });
    vault.note("Workouts/Day 3.md", DAY_1, { id: "c" });
    const rename = vault.app.fileManager.renameFile;
    jest
      .spyOn(vault.app.fileManager, "renameFile")
      .mockImplementation(async (file, to) => {
        if (file.path === "Workouts/Day 2.md") throw new Error("disk full");
        return rename(file, to);
      });

    const result = await archive.apply(await archive.plan(TODAY), TODAY);

    expect(result).toEqual({
      status: "failed",
      archiveFolder: "Archive/2026-12-10",
      moved: ["Workouts/Day 1.md"],
      created: [],
      failedAt: "Workouts/Day 2.md",
      error: "disk full",
    });
    expect(vault.paths()).toEqual([
      "Archive/2026-12-10/Day 1.md",
      "Workouts/Day 2.md",
      "Workouts/Day 3.md",
    ]);
  });

  it("does nothing for a plan with nothing to move", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Template.md", "No blocks");

    const result = await archive.apply(await archive.plan(TODAY), TODAY);

    expect(result.status).toBe("nothing");
    expect(vault.paths()).toEqual(["Workouts/Template.md"]);
  });
});

const DAY_2 = [
  "```workout-sets",
  "exercises: [Pull-up, Dips]",
  "```",
  "",
  "> ```workout-chart",
  "> exercise: Barbell row",
  "> ```",
  "",
  "```workout-log",
  "exercise: pullup",
  "```",
].join("\n");

const ARCHIVE_INDEX = [
  "# Block A",
  "",
  "## [[Archive/Block A/Day 1|Day 1]]",
  "",
  "- [[Squat]]",
  "- [[Bench Press]]",
  "",
  "## [[Archive/Block A/Day 2|Day 2]]",
  "",
  "- [[Pull-up]]",
  "- [[Dips]]",
  "- [[Barbell Row]]",
  "",
].join("\n");

function indexSetup(settings: Partial<ProgramSettings> = {}) {
  const ctx = setup({
    settings: { programIndexNote: "Program.md", writeProgramIndex: true, ...settings },
    aliases: { pullup: "Pull-up", "Barbell row": "Barbell Row" },
  });
  ctx.vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });
  ctx.vault.note("Workouts/Day 2.md", DAY_2, { id: "b" });
  return ctx;
}

function currentIndex(lines: string[] = [t("programs.index.noNotes")]): string {
  return [`# ${t("programs.index.currentTitle")}`, "", ...lines, ""].join("\n");
}

describe("ProgramArchive index notes", () => {
  it("plans an archive index with each note's exercises, aliases under their page's name, and the current index", async () => {
    const { archive } = indexSetup();

    const plan = await archive.plan(TODAY, { archiveName: "Block A" });

    expect(plan.writeIndex).toBe(true);
    expect(plan.indexNotes).toEqual([
      { kind: "archive", path: "Archive/Block A/Block A.md", text: ARCHIVE_INDEX },
      { kind: "current", path: "Program.md", text: currentIndex() },
    ]);
    expect(plan.notes.map((n) => n.exercises)).toEqual([2, 3]);
  });

  it("plans no index notes with the toggle off, and the preview can turn it on or off", async () => {
    const { archive } = indexSetup({ writeProgramIndex: false });

    const off = await archive.plan(TODAY);
    expect(off.writeIndex).toBe(false);
    expect(off.indexNotes).toEqual([]);

    const on = await archive.plan(TODAY, { writeIndex: true });
    expect(on.indexNotes.map((n) => n.path)).toEqual([
      "Archive/2026-12-10/2026-12-10.md",
      "Program.md",
    ]);
    expect(on.token).not.toBe(off.token);
    expect((await archive.plan(TODAY, { writeIndex: false })).indexNotes).toEqual([]);
  });

  it("writes only the archive index when no current index note is set", async () => {
    const { archive } = indexSetup({ programIndexNote: " " });

    const plan = await archive.plan(TODAY);

    expect(plan.indexNotes.map((n) => n.path)).toEqual(["Archive/2026-12-10/2026-12-10.md"]);
  });

  it("names the archive index so that it takes no archived note's place", async () => {
    const { vault, archive } = indexSetup();
    vault.note("Workouts/2026-12-10.md", DAY_1);

    const plan = await archive.plan(TODAY);

    expect(plan.indexNotes[0].path).toBe("Archive/2026-12-10/2026-12-10 (2).md");
  });

  it("writes the archive index and rewrites the current index after moving the notes", async () => {
    const { vault, archive } = indexSetup();
    vault.note("Program.md", "- [[Day 1]]\n- [[Day 2]]\n");

    const plan = await archive.plan(TODAY, { archiveName: "Block A" });
    const result = await archive.apply(plan, TODAY);

    expect(result.status).toBe("done");
    expect(vault.content("Archive/Block A/Block A.md")).toBe(ARCHIVE_INDEX);
    expect(vault.content("Program.md")).toBe(currentIndex());
  });

  it("creates the current index note, and its folder, when it does not exist", async () => {
    const { vault, archive } = indexSetup({ programIndexNote: "Programs/Current.md" });

    await archive.apply(await archive.plan(TODAY), TODAY);

    expect(vault.content("Programs/Current.md")).toBe(currentIndex());
  });

  it("writes neither note with the toggle off", async () => {
    const { vault, archive } = indexSetup({ writeProgramIndex: false });
    vault.note("Program.md", "My index");

    await archive.apply(await archive.plan(TODAY), TODAY);

    expect(vault.content("Program.md")).toBe("My index");
    expect(vault.paths()).toEqual([
      "Archive/2026-12-10/Day 1.md",
      "Archive/2026-12-10/Day 2.md",
      "Program.md",
    ]);
  });

  it("never overwrites a note already in the archive folder", async () => {
    const { vault, archive } = indexSetup();
    const plan = await archive.plan(TODAY);
    vault.note("Archive/2026-12-10/2026-12-10.md", "Mine");

    const result = await archive.apply(plan, TODAY);

    expect(result.status).toBe("stale");
    expect(vault.content("Archive/2026-12-10/2026-12-10.md")).toBe("Mine");
  });

  it("stops and reports a failed index note after the notes moved", async () => {
    const { vault, archive } = indexSetup();
    const create = vault.app.vault.create;
    jest.spyOn(vault.app.vault, "create").mockImplementation(async (path, text) => {
      if (path === "Program.md") throw new Error("read-only");
      return create(path, text);
    });

    const result = await archive.apply(await archive.plan(TODAY), TODAY);

    expect(result).toEqual({
      status: "failed",
      archiveFolder: "Archive/2026-12-10",
      moved: ["Workouts/Day 1.md", "Workouts/Day 2.md"],
      created: [],
      failedAt: "Program.md",
      error: "read-only",
    });
    expect(vault.content("Archive/2026-12-10/2026-12-10.md")).toEqual(expect.any(String));
  });
});

describe("ProgramArchive: sets logged before workout note ids", () => {
  const LOG = [
    `${HEADER},workoutId,weightUnit`,
    "2026-11-24T10:00:00,Squat,5,100,500,,Day 1,1,,standard,,kg",
    "2026-12-01T10:00:00,Squat,5,100,500,,[[day 1]],2,,standard,,kg",
    "2026-12-02T10:00:00,Squat,5,100,500,,Day 1,3,,standard,other,kg",
    "2026-12-03T10:00:00,Squat,5,100,500,,Day 2,4,,standard,,kg",
    "2026-12-04T10:00:00,Squat,5,100,500,,Push,5,,standard,,kg",
  ].join("\n");

  it("counts, in the plan and its token, the sets with no id of each note's workout", async () => {
    const { vault, archive, storage, events } = setupWithLog(LOG);
    vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });
    vault.note("Workouts/Day 2.md", DAY_1);

    const plan = await archive.plan(TODAY);

    expect(plan.legacySets).toBe(3);
    expect(storage.content).toBe(LOG);
    expect(storage.backups).toEqual([]);
    expect(events).toEqual([]);

    const withoutLegacy = setupWithLog(`${HEADER},workoutId,weightUnit`);
    withoutLegacy.vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });
    withoutLegacy.vault.note("Workouts/Day 2.md", DAY_1);
    const other = await withoutLegacy.archive.plan(TODAY);
    expect(other.legacySets).toBe(0);
    expect(other.token).not.toBe(plan.token);
  });

  it("backs up the log, then gives those sets their note's id in one rewrite and one event, before moving the notes", async () => {
    const { vault, archive, storage, events } = setupWithLog(LOG);
    vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });
    vault.note("Workouts/Day 2.md", DAY_1);
    const rename = vault.app.fileManager.renameFile;
    const logWhenMoving: string[] = [];
    jest.spyOn(vault.app.fileManager, "renameFile").mockImplementation(async (file, to) => {
      logWhenMoving.push(storage.content ?? "");
      return rename(file, to);
    });

    const result = await archive.apply(await archive.plan(TODAY), TODAY);

    expect(result.status).toBe("done");
    const day2 = vault.frontmatter("Archive/2026-12-10/Day 2.md")?.id as string;
    expect(day2).toEqual(expect.any(String));
    expect(storage.backups).toEqual([LOG]);
    const after = [
      `${HEADER},workoutId,weightUnit`,
      "2026-11-24T10:00:00,Squat,5,100,500,,Day 1,1,,standard,day1,kg",
      "2026-12-01T10:00:00,Squat,5,100,500,,[[day 1]],2,,standard,day1,kg",
      "2026-12-02T10:00:00,Squat,5,100,500,,Day 1,3,,standard,other,kg",
      `2026-12-03T10:00:00,Squat,5,100,500,,Day 2,4,,standard,${day2},kg`,
      "2026-12-04T10:00:00,Squat,5,100,500,,Push,5,,standard,,kg",
    ].join("\n");
    expect(storage.content).toBe(after);
    expect(logWhenMoving).toEqual([after, after]);
    expect(events).toEqual([
      { type: "log:bulk-changed", payload: { count: 3, operation: "workout-id" } },
    ]);
  });

  it("leaves the log alone when no set lacks an id", async () => {
    const log = [
      `${HEADER},workoutId,weightUnit`,
      "2026-12-02T10:00:00,Squat,5,100,500,,Day 1,3,,standard,day1,kg",
    ].join("\n");
    const { vault, archive, storage, events } = setupWithLog(log);
    vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });

    expect((await archive.apply(await archive.plan(TODAY), TODAY)).status).toBe("done");
    expect(storage.content).toBe(log);
    expect(storage.backups).toEqual([]);
    expect(events).toEqual([]);
  });

  it("moves nothing when the log cannot be backed up", async () => {
    const { vault, archive, storage } = setupWithLog(LOG);
    vault.note("Workouts/Day 1.md", DAY_1, { id: "day1" });
    jest.spyOn(storage, "backup").mockRejectedValue(new Error("disk full"));

    const result = await archive.apply(await archive.plan(TODAY), TODAY);

    expect(result).toEqual({
      status: "failed",
      archiveFolder: "Archive/2026-12-10",
      moved: [],
      created: [],
      failedAt: "workout_logs.csv",
      error: "disk full",
    });
    expect(storage.content).toBe(LOG);
    expect(vault.paths()).toEqual(["Workouts/Day 1.md"]);
  });

  it("starts a new note with the old name at Week 1, while the archived note keeps only its own sets", async () => {
    const { vault, archive, logFile } = setupWithLog(
      [
        `${HEADER},weightUnit`,
        "2026-11-24T10:00:00,Squat,5,100,500,,Day 1,1,,standard,kg",
        "2026-12-01T10:00:00,Squat,5,100,500,,Day 1,2,,standard,kg",
      ].join("\n"),
    );
    vault.note("Workouts/Day 1.md", DAY_1, { id: "old" });
    await archive.apply(await archive.plan(TODAY), TODAY);
    await logFile.add({
      date: "2026-12-10T10:00:00",
      exercise: "Squat",
      reps: 5,
      weight: 100,
      workout: "Day 1",
      workoutId: "new",
    });

    const history = new TrainingHistory(await logFile.read());

    expect(history.programWeek({ workout: "Day 1", workoutId: "new" }, TODAY)).toBe(1);
    expect(history.sessions({ workout: { workout: "Day 1", workoutId: "old" } })).toHaveLength(2);
    expect(history.sessions({ workout: { workout: "Day 1", workoutId: "new" } })).toHaveLength(1);
  });
});

const SESSION_ONLY = [{ type: "workout-session" as const }];
const NO_PROBLEMS = [{ errors: [], warnings: [] }];

function day(name: string) {
  return { name, blocks: SESSION_ONLY };
}

describe("ProgramArchive: the new plan's days", () => {
  it("lists the notes to create in the current-program folder, and changes nothing", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });

    const plan = await archive.plan(TODAY, { days: [day("Upper A"), day("Lower A")] });

    expect(plan.days).toEqual([
      { name: "Upper A", path: "Workouts/Upper A.md", blocks: SESSION_ONLY, errors: [], problems: NO_PROBLEMS },
      { name: "Lower A", path: "Workouts/Lower A.md", blocks: SESSION_ONLY, errors: [], problems: NO_PROBLEMS },
    ]);
    expect(vault.paths()).toEqual(["Workouts/Day 1.md"]);
  });

  it("gives another token when the days change", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });

    const none = await archive.plan(TODAY);
    const one = await archive.plan(TODAY, { days: [day("Upper A")] });
    const renamed = await archive.plan(TODAY, { days: [day("Upper B")] });

    expect(none.days).toEqual([]);
    expect(new Set([none.token, one.token, renamed.token]).size).toBe(3);
    expect((await archive.plan(TODAY, { days: [day("Upper A")] })).token).toBe(one.token);
  });

  it("reports each name error and never changes a name", async () => {
    const { vault, archive } = setup({
      settings: { programIndexNote: "Workouts/Program.md", writeProgramIndex: true },
    });
    vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });
    vault.note("Workouts/Template.md", "No blocks");

    const plan = await archive.plan(TODAY, {
      days: [
        day("  "),
        day("Upper: A"),
        day("Push.md"),
        day("Pull.MD"),
        day("Upper A"),
        day("upper a"),
        day("template"),
        day("Program"),
        day("Day 1"),
      ],
    });

    expect(plan.days.map((d) => [d.name, d.errors])).toEqual([
      ["", ["emptyName"]],
      ["Upper: A", ["invalidName"]],
      // A note name, not a file name: "Push.md" would become Push.md.md
      ["Push.md", ["invalidName"]],
      ["Pull.MD", ["invalidName"]],
      ["Upper A", []],
      ["upper a", ["duplicateName"]],
      ["template", ["nameTaken"]],
      ["Program", ["nameTaken"]],
      // Day 1 moves to the archive first, so the new Day 1 takes its place
      ["Day 1", []],
    ]);
  });

  it("refuses a plan with a day error and changes nothing", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });

    const plan = await archive.plan(TODAY, { days: [day("Upper A"), day("UPPER A")] });
    const result = await archive.apply(plan, TODAY);

    expect(result.status).toBe("invalid");
    expect(vault.paths()).toEqual(["Workouts/Day 1.md"]);
  });
});

/** The frontmatter of a note's text, read as YAML */
function frontmatterOf(text: string | undefined): unknown {
  const yaml = /^---\n([\s\S]*?)\n---\n/.exec(text ?? "")?.[1];
  return yaml === undefined ? undefined : parseYaml(yaml);
}

describe("ProgramArchive.apply: the new plan's day notes", () => {
  it("moves the old notes, then creates each day with a new id and a session block, then the index notes", async () => {
    const { vault, archive } = setup({
      settings: { programIndexNote: "Program.md", writeProgramIndex: true },
    });
    vault.note("Workouts/Day 1.md", DAY_1, { id: "old" });
    vault.note("Program.md", "old index");

    const plan = await archive.plan(TODAY, {
      archiveName: "Block A",
      days: [day("Day 1"), day("Lower A")],
    });
    const result = await archive.apply(plan, TODAY);

    expect(result).toEqual({
      status: "done",
      archiveFolder: "Archive/Block A",
      moved: ["Workouts/Day 1.md"],
      created: ["Workouts/Day 1.md", "Workouts/Lower A.md"],
    });
    expect(vault.frontmatter("Archive/Block A/Day 1.md")).toEqual({ id: "old" });
    expect(vault.content("Archive/Block A/Day 1.md")).toBe(DAY_1);
    for (const [path, id] of [
      ["Workouts/Day 1.md", "new-1"],
      ["Workouts/Lower A.md", "new-2"],
    ]) {
      const text = vault.content(path) ?? "";
      expect(frontmatterOf(text)).toEqual({ id });
      expect(readWorkoutNote(text).blocks.map((b) => [b.type, b.body])).toEqual([
        ["workout-session", ""],
      ]);
      expect(readSessionPlan(text)).toEqual([]);
    }
    expect(vault.content("Program.md")).toBe(
      currentIndex([
        "## [[Workouts/Day 1|Day 1]]",
        "",
        t("programs.index.noExercises"),
        "",
        "## [[Workouts/Lower A|Lower A]]",
        "",
        t("programs.index.noExercises"),
      ]),
    );
  });

  it("creates the days when there is nothing to archive, with no archive folder", async () => {
    const { vault, archive } = setup({
      settings: { programIndexNote: "Program.md", writeProgramIndex: true },
    });

    const plan = await archive.plan(TODAY, { days: [day("Upper A")] });
    const result = await archive.apply(plan, TODAY);

    expect(plan.indexNotes.map((n) => n.kind)).toEqual(["current"]);
    expect(result).toMatchObject({ status: "done", moved: [], created: ["Workouts/Upper A.md"] });
    expect(vault.paths()).toEqual(["Program.md", "Workouts/Upper A.md"]);
    expect(vault.app.vault.getAbstractFileByPath("Archive/2026-12-10")).toBeNull();
  });

  it("plans the days of a first program when the current-program folder does not exist yet, and creates the folder first", async () => {
    const { vault, archive } = setup({ settings: { currentProgramFolder: "Plans/New plan" } });
    const createFolder = jest.spyOn(vault.app.vault, "createFolder");
    const create = jest.spyOn(vault.app.vault, "create");

    const plan = await archive.plan(TODAY, { days: [day("Upper A"), day("upper a")] });
    expect(plan.problem).toBeUndefined();
    expect(plan.days.map((d) => [d.path, d.errors])).toEqual([
      ["Plans/New plan/Upper A.md", []],
      ["Plans/New plan/upper a.md", ["duplicateName"]],
    ]);

    const valid = await archive.plan(TODAY, { days: [day("Upper A")] });
    const result = await archive.apply(valid, TODAY);

    expect(result).toMatchObject({ status: "done", moved: [], created: ["Plans/New plan/Upper A.md"] });
    expect(createFolder).toHaveBeenCalledWith("Plans/New plan");
    expect(createFolder.mock.invocationCallOrder.at(-1)!).toBeLessThan(
      create.mock.invocationCallOrder[0],
    );
    expect(vault.paths()).toEqual(["Plans/New plan/Upper A.md"]);
  });

  it("still does nothing without days when the current-program folder does not exist", async () => {
    const { vault, archive } = setup({ settings: { currentProgramFolder: "Nowhere" } });

    const plan = await archive.plan(TODAY, { days: [] });
    const result = await archive.apply(plan, TODAY);

    expect(plan.problem).toBe("currentFolderMissing");
    expect(result.status).toBe("nothing");
    expect(vault.paths()).toEqual([]);
  });

  it("never overwrites a file at a day's path: it stops and says what moved and what was created", async () => {
    const { vault, archive } = setup();
    vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });
    const plan = await archive.plan(TODAY, { days: [day("Upper A"), day("Lower A")] });
    // A note appears while applying, after the plan was checked
    const create = vault.app.vault.create;
    jest.spyOn(vault.app.vault, "create").mockImplementation(async (path, text) => {
      if (path === "Workouts/Lower A.md") vault.note(path, "mine");
      return create(path, text);
    });

    const result = await archive.apply(plan, TODAY);

    expect(result).toEqual({
      status: "failed",
      archiveFolder: "Archive/2026-12-10",
      moved: ["Workouts/Day 1.md"],
      created: ["Workouts/Upper A.md"],
      failedAt: "Workouts/Lower A.md",
      error: "File already exists: Workouts/Lower A.md",
    });
    expect(vault.content("Workouts/Lower A.md")).toBe("mine");
  });

  it("with no days, archives exactly as before", async () => {
    const run = async (days?: never[]) => {
      const { vault, archive } = setup({
        settings: { programIndexNote: "Program.md", writeProgramIndex: true },
      });
      vault.note("Workouts/Day 1.md", DAY_1, { id: "a" });
      vault.note("Workouts/Day 2.md", DAY_2);
      const plan = await archive.plan(TODAY, { archiveName: "Block A", days });
      const result = await archive.apply(plan, TODAY);
      const notes = vault.paths().map((path) => [path, vault.content(path)]);
      return { plan, result, notes };
    };

    const before = await run();
    expect(await run([])).toEqual(before);
    expect(before.result).toMatchObject({ status: "done", created: [] });
    expect(before.notes).toContainEqual(["Program.md", currentIndex()]);
    expect(before.notes.map(([path]) => path)).toEqual([
      "Archive/Block A/Block A.md",
      "Archive/Block A/Day 1.md",
      "Archive/Block A/Day 2.md",
      "Program.md",
    ]);
  });
});

/** A note's plugin blocks read back and parsed with their schemas, with its section headings */
function blocksOf(text: string) {
  const schemas = [setsBlock, chartBlock, timerBlock];
  const note = readWorkoutNote(text);
  return {
    blocks: note.blocks.map((block) => {
      const schema = schemas.find((s) => s.type === block.type);
      return schema ? { type: block.type, params: schema.parse(block.body).params } : { type: block.type };
    }),
    headings: note.sections.map((section) => section.heading),
  };
}

describe("ProgramArchive: the blocks of the new plan's days", () => {
  const SQUAT = { exercise: "Squat", sets: 4, targetReps: 8, rest: 120 };
  const PAIR = { exercises: ["Pull-up", "Dips"], sets: 3, targetReps: 10 };
  const CHART = { exercise: "Squat", type: "e1rm" as const, dateRange: 180 };
  const TIMER = { type: "countdown" as const, duration: 300 };

  it("writes each block with its schema, in order, with a new id, each sets block opening its section", async () => {
    const { vault, archive } = setup({ pages: { Squat: [], "Pull-up": [], Dips: [] } });

    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Upper A",
          blocks: [
            { type: "workout-session" },
            { type: "workout-timer", params: TIMER },
            { type: "workout-sets", params: SQUAT },
            { type: "workout-chart", params: CHART },
            { type: "workout-sets", params: PAIR },
          ],
        },
      ],
    });
    const result = await archive.apply(plan, TODAY);

    expect(result).toMatchObject({ status: "done", created: ["Workouts/Upper A.md"] });
    const text = vault.content("Workouts/Upper A.md") ?? "";
    expect(frontmatterOf(text)).toEqual({ id: "new-1" });
    expect(blocksOf(text)).toEqual({
      blocks: [
        { type: "workout-session" },
        { type: "workout-timer", params: { id: "new-2", ...TIMER } },
        { type: "workout-sets", params: { id: "new-3", ...SQUAT } },
        { type: "workout-chart", params: { id: "new-4", ...CHART } },
        { type: "workout-sets", params: { id: "new-5", ...PAIR } },
      ],
      headings: [null, "Squat", "Pull-up + Dips"],
    });
    expect(plan.days[0].problems).toEqual(plan.days[0].blocks.map(() => ({ errors: [], warnings: [] })));
  });

  it("makes a timer in an exercise's section that exercise's rest when its sets block has none", async () => {
    const { vault, archive } = setup({ pages: { Squat: [] } });
    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Lower A",
          blocks: [
            { type: "workout-session" },
            { type: "workout-sets", params: { exercise: "Squat", sets: 3 } },
            { type: "workout-timer", params: { duration: 90 } },
          ],
        },
      ],
    });
    await archive.apply(plan, TODAY);

    const [step] = readSessionPlan(vault.content("Workouts/Lower A.md") ?? "");
    expect(step).toMatchObject({ exercise: "Squat", sets: 3, rest: { duration: 90 } });
  });

  it("writes an alias, in a sets block, a superset and a chart, as its page's name, and drops a given id", async () => {
    const { vault, archive } = setup({ aliases: { squats: "Squat", pullup: "Pull-up" }, pages: { Dips: [] } });
    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Upper A",
          blocks: [
            { type: "workout-sets", params: { id: "given", exercise: "squats" } },
            { type: "workout-sets", params: { exercises: ["pullup", "Dips"] } },
            { type: "workout-chart", params: { exercise: "squats" } },
          ],
        },
      ],
    });

    expect(plan.days[0].blocks).toEqual([
      { type: "workout-sets", params: { exercise: "Squat" } },
      { type: "workout-sets", params: { exercises: ["Pull-up", "Dips"] } },
      { type: "workout-chart", params: { exercise: "Squat" } },
    ]);
    await archive.apply(plan, TODAY);
    expect(blocksOf(vault.content("Workouts/Upper A.md") ?? "").headings).toEqual([
      null,
      "Squat",
      "Pull-up + Dips",
    ]);
  });

  it("reports parameters a block's schema rejects and refuses the plan", async () => {
    const { vault, archive } = setup({ pages: { Squat: [] } });
    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Upper A",
          blocks: [
            { type: "workout-sets", params: { exercise: "Squat", sets: 0 } },
            { type: "workout-timer", params: { type: "tabata" as never } },
            { type: "workout-chart", params: { exercise: "Squat" } },
          ],
        },
      ],
    });

    const [sets, timer, chart] = plan.days[0].problems;
    expect(sets.errors).toHaveLength(1);
    expect(timer.errors).toHaveLength(1);
    expect(chart.errors).toEqual([]);
    expect(await archive.apply(plan, TODAY)).toMatchObject({ status: "invalid" });
    expect(vault.paths()).toEqual([]);
  });

  it("warns, without blocking, about an exercise with no page, a name two pages claim and a missing timer preset", async () => {
    const { vault, archive } = setup({
      pages: { "Back Squat": ["sq"], "Front Squat": ["sq"], Dips: [] },
      settings: {
        timerPresets: {
          rest: { name: "rest", type: TIMER_TYPE.COUNTDOWN, duration: 90, showControls: true, sound: true },
        },
      },
    });
    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Upper A",
          blocks: [
            { type: "workout-sets", params: { exercises: ["Lunge", "Dips"] } },
            { type: "workout-chart", params: { exercise: "sq" } },
            { type: "workout-timer", params: { preset: "gone" } },
            { type: "workout-timer", params: { preset: "rest" } },
            { type: "workout-timer", params: { preset: "Tabata" } },
          ],
        },
      ],
    });

    expect(plan.days[0].problems.map((p) => p.warnings)).toEqual([
      [{ kind: "noPage", exercise: "Lunge" }],
      [{ kind: "nameConflict", exercise: "sq" }],
      [{ kind: "missingPreset", preset: "gone" }],
      [],
      [],
    ]);
    expect(await archive.apply(plan, TODAY)).toMatchObject({ status: "done" });
    expect(vault.paths()).toEqual(["Workouts/Upper A.md"]);
  });

  it("gives another token when a block changes", async () => {
    const { archive } = setup();
    const withSets = (sets: number) =>
      archive.plan(TODAY, {
        days: [{ name: "A", blocks: [{ type: "workout-sets", params: { exercise: "Squat", sets } }] }],
      });

    expect((await withSets(3)).token).not.toBe((await withSets(4)).token);
    expect((await withSets(3)).token).toBe((await withSets(3)).token);
  });
});

describe("ProgramArchive: session and duration blocks", () => {
  const SQUAT = { exercise: "Squat", sets: 3 };

  it("writes session and duration blocks where they are in the day, without an id", async () => {
    const { vault, archive } = setup({ pages: { Squat: [] } });
    const blocks = [
      { type: "workout-duration" as const },
      { type: "workout-sets" as const, params: SQUAT },
      { type: "workout-session" as const },
    ];

    const plan = await archive.plan(TODAY, { days: [{ name: "Lower A", blocks }] });
    expect(plan.days[0].blocks).toEqual(blocks);
    expect(plan.days[0].problems).toEqual(blocks.map(() => ({ errors: [], warnings: [] })));
    await archive.apply(plan, TODAY);

    const text = vault.content("Workouts/Lower A.md") ?? "";
    expect(readWorkoutNote(text).blocks.map((b) => [b.type, b.body])).toEqual([
      ["workout-duration", ""],
      ["workout-sets", "id: new-2\nexercise: Squat\nsets: 3"],
      ["workout-session", ""],
    ]);
  });

  it("creates a day without a session block as a note without one", async () => {
    const { vault, archive } = setup({ pages: { Squat: [] } });

    const plan = await archive.plan(TODAY, {
      days: [{ name: "Cardio", blocks: [{ type: "workout-sets", params: SQUAT }] }],
    });
    await archive.apply(plan, TODAY);

    const note = readWorkoutNote(vault.content("Workouts/Cardio.md") ?? "");
    expect(note.blocks.map((b) => b.type)).toEqual(["workout-sets"]);
  });

  it("reports a second session or a second duration in a day and refuses the plan", async () => {
    const { vault, archive } = setup();
    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Upper A",
          blocks: [
            { type: "workout-session" },
            { type: "workout-duration" },
            { type: "workout-session" },
            { type: "workout-duration" },
          ],
        },
        { name: "Lower A", blocks: [{ type: "workout-session" }, { type: "workout-duration" }] },
      ],
    });

    expect(plan.days.map((d) => d.problems.map((p) => p.errors))).toEqual([
      [
        [],
        [],
        [t("programs.blocks.errors.secondSession")],
        [t("programs.blocks.errors.secondDuration")],
      ],
      [[], []],
    ]);
    expect(await archive.apply(plan, TODAY)).toMatchObject({ status: "invalid" });
    expect(vault.paths()).toEqual([]);
  });
});

describe("ProgramArchive: the current index of the new plan", () => {
  it("lists each new day with the exercises its sets and chart blocks link, each once, under their pages' names", async () => {
    const { vault, archive } = setup({
      settings: { programIndexNote: "Program.md", writeProgramIndex: true },
      aliases: { squats: "Squat" },
      pages: { "Pull-up": [], Dips: [] },
    });

    const plan = await archive.plan(TODAY, {
      days: [
        {
          name: "Upper A",
          blocks: [
            { type: "workout-session" },
            { type: "workout-sets", params: { exercises: ["Pull-up", "Dips"] } },
            { type: "workout-chart", params: { exercise: "squats" } },
            { type: "workout-sets", params: { exercise: "Squat" } },
            { type: "workout-timer", params: { duration: 60 } },
          ],
        },
        { name: "Rest", blocks: [{ type: "workout-session" }] },
      ],
    });
    await archive.apply(plan, TODAY);

    expect(vault.content("Program.md")).toBe(
      [
        `# ${t("programs.index.currentTitle")}`,
        "",
        "## [[Workouts/Upper A|Upper A]]",
        "",
        "- [[Pull-up]]",
        "- [[Dips]]",
        "- [[Squat]]",
        "",
        "## [[Workouts/Rest|Rest]]",
        "",
        t("programs.index.noExercises"),
        "",
      ].join("\n"),
    );
  });
});

import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { logRow } from "@app/types/__tests__/logRow";
import type { WorkoutChartsSettings, WorkoutLogData } from "@app/types/WorkoutLogData";
import { ProgramArchive, type ProgramSettings } from "@app/services/programs/ProgramArchive";
import { WorkoutLogFile } from "@app/services/data/WorkoutLogFile";
import { InMemoryLogStorage } from "@app/services/data/__tests__/InMemoryLogStorage";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import type { WorkoutEvent } from "@app/services/events/WorkoutEventTypes";
import { TrainingHistory } from "@app/services/history/TrainingHistory";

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
  } = {},
) {
  const vault = new FakeVault();
  vault.folderAt("Workouts");
  vault.folderAt("Archive");
  const settings: ProgramSettings = {
    currentProgramFolder: "Workouts",
    programArchiveFolder: "Archive",
    programArchiveNamePattern: "{date}",
    csvLogFilePath: "workout_logs.csv",
    ...options.settings,
  };
  const archive = new ProgramArchive({
    app: vault.app as never,
    settings,
    readLog: async () => options.logs ?? [],
    assignWorkoutIds: async () => 0,
  });
  return { vault, archive, settings };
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
      csvLogFilePath: "workout_logs.csv",
    },
    readLog: () => logFile.read(),
    assignWorkoutIds: (assignments) => logFile.assignWorkoutIds(assignments),
  });
  return { vault, archive, storage, events, logFile };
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

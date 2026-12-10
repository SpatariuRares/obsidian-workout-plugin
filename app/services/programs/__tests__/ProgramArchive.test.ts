import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { logRow } from "@app/types/__tests__/logRow";
import type { WorkoutLogData } from "@app/types/WorkoutLogData";
import { ProgramArchive, type ProgramSettings } from "@app/services/programs/ProgramArchive";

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
    ...options.settings,
  };
  const archive = new ProgramArchive({
    app: vault.app as never,
    settings,
    readLog: async () => options.logs ?? [],
  });
  return { vault, archive, settings };
}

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

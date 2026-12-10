import type { App } from "obsidian";
import { blockWorkout, noteWorkoutFilter, workoutNoteId } from "@app/services/notes/WorkoutNoteId";
import { TrainingHistory } from "@app/services/history/TrainingHistory";
import { logRow } from "@app/types/__tests__/logRow";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";

function appOf(vault: FakeVault): App {
  return vault.app as unknown as App;
}

describe("workoutNoteId", () => {
  it("writes an id into a note that has none and returns it", async () => {
    const vault = new FakeVault({ "Program/Day 1.md": { tags: ["workout"] } });

    const id = await workoutNoteId(appOf(vault), "Program/Day 1.md", "Day 1");

    expect(id).toMatch(/^[a-z0-9]+$/);
    expect(vault.frontmatter("Program/Day 1.md")).toEqual({ tags: ["workout"], id });
  });

  it("never changes an id the note already has, also after it is renamed or moved", async () => {
    const vault = new FakeVault({ "Program/Day 1.md": { id: "w1" } });
    const process = jest.spyOn(vault.app.fileManager, "processFrontMatter");

    expect(await workoutNoteId(appOf(vault), "Program/Day 1.md", "Day 1")).toBe("w1");
    vault.rename("Program/Day 1.md", "Archive/Monday.md");
    expect(await workoutNoteId(appOf(vault), "Archive/Monday.md", "Monday")).toBe("w1");

    expect(vault.frontmatter("Archive/Monday.md")).toEqual({ id: "w1" });
    expect(process).not.toHaveBeenCalled();
  });

  it("reads an id written as a number as text", async () => {
    const vault = new FakeVault({ "Day 1.md": { id: 42 } });

    expect(await workoutNoteId(appOf(vault), "Day 1.md", "Day 1")).toBe("42");
  });

  it("gives no id when the set is logged under another workout than the note's", async () => {
    const vault = new FakeVault({ "Program/Day 1.md": {} });

    expect(await workoutNoteId(appOf(vault), "Program/Day 1.md", "Push Day")).toBeUndefined();
    expect(await workoutNoteId(appOf(vault), "Program/Day 1.md", undefined)).toBeUndefined();
    expect(vault.frontmatter("Program/Day 1.md")).toEqual({});
  });

  it("matches the note's name however the workout is written", async () => {
    const vault = new FakeVault({ "Day 1.md": { id: "w1" } });

    expect(await workoutNoteId(appOf(vault), "Day 1.md", "[[day  1]]")).toBe("w1");
  });

  it("gives no id without a note to log from", async () => {
    const vault = new FakeVault();

    expect(await workoutNoteId(appOf(vault), "", "Day 1")).toBeUndefined();
    expect(await workoutNoteId(appOf(vault), "Missing.md", "Missing")).toBeUndefined();
    expect(vault.paths()).toEqual([]);
  });
});

describe("blockWorkout", () => {
  const day = "2026-12-07";
  const sets = [
    logRow({ date: day, workout: "Day 1", workoutId: "old", weight: 90 }),
    logRow({ date: day, workout: "Day 1", weight: 80 }),
    logRow({ date: day, workout: "Day 1", workoutId: "new", weight: 100 }),
    logRow({ date: day, workout: "Day 1 B", workoutId: "other", weight: 70 }),
  ];
  const shown = (workout: ReturnType<typeof blockWorkout>) =>
    new TrainingHistory(sets).setsOn("Bench Press", day, { workout }).map((s) => s.weight);

  it("is the note's name and id for a block with no workout", () => {
    const vault = new FakeVault({ "Program/Day 1.md": { id: "new" } });

    const workout = blockWorkout(appOf(vault), "Program/Day 1.md", undefined);

    expect(workout).toEqual({ workout: "Day 1", workoutId: "new" });
    // The note's sets plus legacy sets of its name
    expect(shown(workout)).toEqual([80, 100]);
  });

  it("is only the note's name while the note has no id, and writes nothing", () => {
    const vault = new FakeVault({ "Program/Day 1.md": {} });

    const workout = blockWorkout(appOf(vault), "Program/Day 1.md", "");

    expect(workout).toEqual({ workout: "Day 1" });
    // Only sets of its name with no id: never another note's (an archived "Day 1")
    expect(shown(workout)).toEqual([80]);
    expect(vault.frontmatter("Program/Day 1.md")).toEqual({});
  });

  it("knows the id it just wrote while the metadata cache has not caught up", async () => {
    const vault = new FakeVault({ "Program/Day 1.md": {} });
    const id = await workoutNoteId(appOf(vault), "Program/Day 1.md", "Day 1");
    jest.spyOn(vault.app.metadataCache, "getFileCache").mockReturnValue(null);

    expect(blockWorkout(appOf(vault), "Program/Day 1.md", undefined)).toEqual({
      workout: "Day 1",
      workoutId: id,
    });
  });

  it("keeps the name rule for a block with an explicit workout, whatever the note's id", () => {
    const vault = new FakeVault({ "Program/Day 1.md": { id: "new" } });

    const workout = blockWorkout(appOf(vault), "Program/Day 1.md", "Day 1");

    expect(workout).toBe("Day 1");
    expect(shown(workout)).toEqual([90, 80, 100]);
  });
});

describe("noteWorkoutFilter", () => {
  const vault = new FakeVault({ "Program/Day 1.md": { id: "new" }, "Program/Day 2.md": {} });

  it("is the note's name and id for a thisWorkout block", () => {
    expect(noteWorkoutFilter(appOf(vault), "Program/Day 1.md", { thisWorkout: true })).toEqual({
      workout: "Day 1",
      workoutId: "new",
    });
  });

  it("is the note's name for a thisWorkout block in a note without an id", () => {
    expect(noteWorkoutFilter(appOf(vault), "Program/Day 2.md", { thisWorkout: true })).toEqual({
      workout: "Day 2",
    });
  });

  it("is nothing without thisWorkout, with an explicit workout, or without a note", () => {
    const app = appOf(vault);
    expect(noteWorkoutFilter(app, "Program/Day 1.md", {})).toBeUndefined();
    expect(noteWorkoutFilter(app, "Program/Day 1.md", { thisWorkout: false })).toBeUndefined();
    expect(
      noteWorkoutFilter(app, "Program/Day 1.md", { thisWorkout: true, workout: "Push" }),
    ).toBeUndefined();
    expect(noteWorkoutFilter(app, "", { thisWorkout: true })).toBeUndefined();
  });
});

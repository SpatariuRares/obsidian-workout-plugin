import type { App } from "obsidian";
import { workoutNoteId } from "@app/services/notes/WorkoutNoteId";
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

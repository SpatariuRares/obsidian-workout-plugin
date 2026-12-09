/** @jest-environment jsdom */
import { MarkdownRenderChild } from "obsidian";
import { NoteWeekLabel, noteWeek, weekOfNote } from "@app/services/notes/noteWeek";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { t } from "@app/i18n";
import { DEFAULT_SETTINGS } from "@app/constants/defaults.constants";

const NOTE = "Workouts/Lower Body A.md";

describe("noteWeek", () => {
  it("reads a whole number of 1 or more", () => {
    expect(noteWeek({ week: 3 })).toBe(3);
    expect(noteWeek({ week: "3" })).toBe(3);
    expect(noteWeek({ week: " 12 " })).toBe(12);
  });

  it("ignores a missing or invalid week", () => {
    expect(noteWeek(undefined)).toBeUndefined();
    expect(noteWeek({})).toBeUndefined();
    for (const week of [0, -1, 2.5, "abc", "", "0x3", "1e1", "2.5", null, true, [3]]) {
      expect(noteWeek({ week })).toBeUndefined();
    }
  });
});

describe("weekOfNote", () => {
  it("gives the note's week, nothing for another note", () => {
    const { app } = new FakeVault({ [NOTE]: { week: 4 } });

    expect(weekOfNote({ app }, NOTE)).toBe(4);
    expect(weekOfNote({ app }, "Other.md")).toBeUndefined();
  });

  it("is on by default and gives nothing once the setting is turned off", () => {
    const { app } = new FakeVault({ [NOTE]: { week: 4 } });

    expect(weekOfNote({ app, settings: DEFAULT_SETTINGS }, NOTE)).toBe(4);
    expect(weekOfNote({ app, settings: { showProgramWeek: false } }, NOTE)).toBeUndefined();
  });
});

describe("NoteWeekLabel", () => {
  function setup(frontmatter: Record<string, unknown> | undefined) {
    const vault = new FakeVault({ [NOTE]: frontmatter, "Other.md": {} });
    const label = new NoteWeekLabel({ app: vault.app }, NOTE);
    const child = new MarkdownRenderChild(document.createElement("div"));
    const redraw = jest.fn();
    label.watch(child, redraw);
    child.load();
    return { vault, label, redraw };
  }

  it("gives the badge text, or none without a week", () => {
    expect(setup({ week: 3 }).label.badge()).toBe(t("common.programWeek", { week: 3 }));
    expect(setup(undefined).label.badge()).toBeUndefined();
  });

  it("redraws only when the note's own week changes", () => {
    const { vault, label, redraw } = setup({ week: 3 });
    label.badge();

    vault.write(NOTE, { week: 3, mood: "good" });
    vault.write("Other.md", { week: 9 });
    expect(redraw).not.toHaveBeenCalled();

    vault.write(NOTE, { week: 4 });
    expect(redraw).toHaveBeenCalledTimes(1);
  });
});

import { noteWeek, weekOfNote } from "@app/services/notes/noteWeek";

describe("noteWeek", () => {
  it("reads a whole number of 1 or more", () => {
    expect(noteWeek({ week: 3 })).toBe(3);
    expect(noteWeek({ week: "3" })).toBe(3);
    expect(noteWeek({ week: " 12 " })).toBe(12);
  });

  it("ignores a missing or invalid week", () => {
    expect(noteWeek(undefined)).toBeUndefined();
    expect(noteWeek({})).toBeUndefined();
    for (const week of [0, -1, 2.5, "abc", "", null, true, [3]]) {
      expect(noteWeek({ week })).toBeUndefined();
    }
  });
});

describe("weekOfNote", () => {
  const app = (frontmatter?: Record<string, unknown>) => ({
    metadataCache: {
      getCache: (path: string) => (path === "Note.md" ? { frontmatter } : null),
    },
  });
  const on = { betaFeatures: { weekLabel: true } };

  it("gives the note's week with the beta on", () => {
    expect(weekOfNote(app({ week: 4 }), on, "Note.md")).toBe(4);
  });

  it("gives nothing with the beta off or for another note", () => {
    expect(weekOfNote(app({ week: 4 }), { betaFeatures: {} }, "Note.md")).toBeUndefined();
    expect(weekOfNote(app({ week: 4 }), on, "Other.md")).toBeUndefined();
  });
});

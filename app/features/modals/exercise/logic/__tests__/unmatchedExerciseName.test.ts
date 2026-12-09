import {
  addAliasToPage,
  isUnmatchedName,
  orphanLogNames,
  resolveTypedExercise,
  similarPages,
  type UnmatchedChoice,
} from "@app/features/modals/exercise/logic/unmatchedExerciseName";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";

function libraryOf(notes: ConstructorParameters<typeof FakeVault>[0]) {
  const vault = new FakeVault(notes);
  const library = new ExerciseLibrary(vault.app as never, { exerciseFolderPath: "Exercises" });
  library.watch(() => {});
  return { vault, library };
}

describe("isUnmatchedName", () => {
  const { library } = libraryOf({
    "Exercises/Seated Cable Row.md": { aliases: ["Low row neutral grip"] },
  });

  it("is false for a page's name or alias, ignoring case and spacing", () => {
    expect(isUnmatchedName(library, "seated  cable row")).toBe(false);
    expect(isUnmatchedName(library, "Low Row Neutral Grip")).toBe(false);
  });

  it("is true for a name no page answers to", () => {
    expect(isUnmatchedName(library, "Seated row V-handle")).toBe(true);
  });

  it("is false for an empty name", () => {
    expect(isUnmatchedName(library, "  ")).toBe(false);
  });

  it("is false for a name two pages claim: a conflict, not a missing page", () => {
    const { library: clashing } = libraryOf({
      "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
      "Exercises/Machine Row.md": { aliases: ["Low row"] },
    });

    expect(isUnmatchedName(clashing, "low row")).toBe(false);
  });
});

describe("similarPages", () => {
  it("lists the pages whose names are close to the typed one, closest first", () => {
    const { library } = libraryOf({
      "Exercises/Bench Press.md": {},
      "Exercises/Bench Dip.md": {},
      "Exercises/Squat.md": {},
    });

    expect(similarPages(library, "Bench pres").map((p) => p.file.basename)).toEqual([
      "Bench Press",
      "Bench Dip",
    ]);
  });

  it("matches on any of a page's names and lists a page once", () => {
    const { library } = libraryOf({
      "Exercises/Seated Cable Row.md": { aliases: ["Low row", "Low rows"] },
    });

    expect(similarPages(library, "Low roww").map((p) => p.file.basename)).toEqual([
      "Seated Cable Row",
    ]);
  });

  it("keeps at most `max` pages", () => {
    const { library } = libraryOf({
      "Exercises/Row A.md": {},
      "Exercises/Row B.md": {},
      "Exercises/Row C.md": {},
    });

    expect(similarPages(library, "Row", 2)).toHaveLength(2);
  });
});

describe("addAliasToPage", () => {
  it("adds the name to a page without aliases", async () => {
    const { vault, library } = libraryOf({ "Exercises/Bench Press.md": { exercise_type: "strength" } });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, "Panca piana");

    expect(vault.frontmatter("Exercises/Bench Press.md")).toEqual({
      exercise_type: "strength",
      aliases: ["Panca piana"],
    });
    expect(library.find("panca piana")?.file.basename).toBe("Bench Press");
  });

  it("keeps the aliases already in a list", async () => {
    const { vault, library } = libraryOf({
      "Exercises/Bench Press.md": { aliases: ["BP", "Flat bench"] },
    });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, "Panca");

    expect(vault.frontmatter("Exercises/Bench Press.md").aliases).toEqual(["BP", "Flat bench", "Panca"]);
  });

  it("turns a single string alias into a list that keeps it", async () => {
    const { vault, library } = libraryOf({ "Exercises/Bench Press.md": { aliases: "BP" } });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, "Panca");

    expect(vault.frontmatter("Exercises/Bench Press.md").aliases).toEqual(["BP", "Panca"]);
  });

  it("does not add an alias the page already has, ignoring case and spacing", async () => {
    const { vault, library } = libraryOf({ "Exercises/Bench Press.md": { aliases: ["Panca"] } });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, " panca ");

    expect(vault.frontmatter("Exercises/Bench Press.md").aliases).toEqual(["Panca"]);
  });
});

describe("resolveTypedExercise", () => {
  function setup(choose: (library: ExerciseLibrary) => UnmatchedChoice | null, enabled = true) {
    const { vault, library } = libraryOf({
      "Exercises/Bench Press.md": {},
      "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
      "Exercises/Machine Row.md": { aliases: ["Low row"] },
    });
    const ask = jest.fn().mockResolvedValue(choose(library));
    const createPage = jest.fn();
    const onConflict = jest.fn();
    const resolve = (name: string, openedWith?: string) =>
      resolveTypedExercise(name, {
        app: vault.app as never,
        library,
        enabled,
        openedWith,
        ask,
        createPage,
        onConflict,
      });
    return { vault, ask, createPage, onConflict, resolve };
  }
  const keep = (): UnmatchedChoice => ({ action: "keep" });

  it("logs a name that finds a page without asking", async () => {
    const { ask, resolve } = setup(keep);

    await expect(resolve("bench press")).resolves.toBe("bench press");
    expect(ask).not.toHaveBeenCalled();
  });

  it("never asks while the beta is off", async () => {
    const { ask, resolve } = setup(keep, false);

    await expect(resolve("Panca")).resolves.toBe("Panca");
    expect(ask).not.toHaveBeenCalled();
  });

  it("never asks about the name the form was opened with", async () => {
    const { ask, resolve } = setup(keep);

    await expect(resolve("Panca", "panca")).resolves.toBe("Panca");
    expect(ask).not.toHaveBeenCalled();
  });

  it("keeps the name as typed", async () => {
    const { vault, ask, resolve } = setup(keep);

    await expect(resolve("Panca")).resolves.toBe("Panca");
    expect(ask).toHaveBeenCalledWith("Panca");
    expect(vault.frontmatter("Exercises/Bench Press.md")).toEqual({});
  });

  it("adds the name as an alias of the chosen page and logs under the page's name", async () => {
    const { vault, resolve } = setup((library) => ({
      action: "alias",
      page: library.find("Bench Press")!,
    }));

    await expect(resolve("Panca")).resolves.toBe("Bench Press");
    expect(vault.frontmatter("Exercises/Bench Press.md").aliases).toEqual(["Panca"]);
  });

  it("opens the new page form with the name and logs it as typed", async () => {
    const { createPage, resolve } = setup(() => ({ action: "create" }));

    await expect(resolve("Panca")).resolves.toBe("Panca");
    expect(createPage).toHaveBeenCalledWith("Panca");
  });

  it("saves nothing when the prompt is cancelled", async () => {
    const { resolve } = setup(() => null);

    await expect(resolve("Panca")).resolves.toBeNull();
  });

  it.each([true, false])(
    "reports a name two pages claim and logs it as typed, without asking (beta on: %s)",
    async (enabled) => {
      const { ask, onConflict, resolve } = setup(keep, enabled);

      await expect(resolve("low ROW")).resolves.toBe("low ROW");
      expect(ask).not.toHaveBeenCalled();
      expect(onConflict).toHaveBeenCalledTimes(1);
      expect(
        onConflict.mock.calls[0][0].pages.map((p: { file: { path: string } }) => p.file.path),
      ).toEqual(["Exercises/Machine Row.md", "Exercises/Seated Cable Row.md"]);
    },
  );

  it("reports nothing for a name that finds a page or none", async () => {
    const { onConflict, resolve } = setup(keep);

    await resolve("Bench Press");
    await resolve("Panca");

    expect(onConflict).not.toHaveBeenCalled();
  });
});

describe("orphanLogNames", () => {
  const { library } = libraryOf({
    "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
  });

  it("lists each log name that finds no page once, with its set count, by name", () => {
    expect(orphanLogNames(library, ["Panca", "Squat bulgaro", "panca ", "Panca"])).toEqual([
      { name: "Panca", sets: 3 },
      { name: "Squat bulgaro", sets: 1 },
    ]);
  });

  it("leaves out names a page answers to by name or alias, and empty names", () => {
    expect(orphanLogNames(library, ["Seated cable row", "low  ROW", "", "Panca"])).toEqual([
      { name: "Panca", sets: 1 },
    ]);
  });

  it("leaves out a name two pages claim (the audit lists it as a conflict)", () => {
    const { library: clashing } = libraryOf({
      "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
      "Exercises/Machine Row.md": { aliases: ["Low row"] },
    });

    expect(orphanLogNames(clashing, ["Low row", "Panca"])).toEqual([
      { name: "Panca", sets: 1 },
    ]);
  });
});

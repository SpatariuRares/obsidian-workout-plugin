import { addAliasToPage } from "@app/services/exercise/ExercisePageAliases";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";

function libraryOf(notes: ConstructorParameters<typeof FakeVault>[0]) {
  const vault = new FakeVault(notes);
  const library = new ExerciseLibrary(vault.app as never, { exerciseFolderPath: "Exercises" });
  library.watch(() => {});
  return { vault, library };
}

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

    expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toEqual(["BP", "Flat bench", "Panca"]);
  });

  it("turns a single string alias into a list that keeps it", async () => {
    const { vault, library } = libraryOf({ "Exercises/Bench Press.md": { aliases: "BP" } });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, "Panca");

    expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toEqual(["BP", "Panca"]);
  });

  it("does not add an alias the page already has, ignoring case and spacing", async () => {
    const { vault, library } = libraryOf({ "Exercises/Bench Press.md": { aliases: ["Panca"] } });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, " panca ");

    expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toEqual(["Panca"]);
  });

  it("does not add an alias the page has as its single string alias", async () => {
    const { vault, library } = libraryOf({ "Exercises/Bench Press.md": { aliases: "Panca" } });

    await addAliasToPage(vault.app as never, library.find("Bench Press")!.file, "PANCA");

    expect(vault.frontmatter("Exercises/Bench Press.md")?.aliases).toBe("Panca");
  });
});

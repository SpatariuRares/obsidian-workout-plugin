import { DataFilter, type DataFilterParams } from "@app/services/data/DataFilter";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";
import { logRow } from "@app/types/__tests__/logRow";

/** The exercise pages, with real matching (DataFilter.test.ts mocks it) */
function libraryOf(notes: ConstructorParameters<typeof FakeVault>[0]) {
  const library = new ExerciseLibrary(new FakeVault(notes).app as never, {
    exerciseFolderPath: "Exercises",
  });
  library.watch(() => {});
  return library;
}

const rows = [
  logRow({ exercise: "Seated Cable Row", date: "2024-01-01" }),
  logRow({ exercise: "Low row neutral grip", date: "2024-01-02" }),
  logRow({ exercise: "Squat", date: "2024-01-03" }),
  logRow({ exercise: "Squat Multi Power", date: "2024-01-04" }),
  logRow({ exercise: "Bench Press", date: "2024-01-05" }),
];
const exercisesOf = (data: { exercise: string }[]) => data.map((r) => r.exercise);

describe("DataFilter with exercise aliases", () => {
  const library = libraryOf({
    "Exercises/Seated Cable Row.md": { aliases: ["Low row neutral grip"] },
    "Exercises/Squat.md": {},
  });

  it.each([true, false])(
    "a block naming an alias shows the page's sets and those logged under the alias (exactMatch: %s)",
    (exactMatch) => {
      const { filteredData } = DataFilter.filterData(
        rows,
        { exercise: "low row neutral grip", exactMatch },
        library,
      );

      expect(exercisesOf(filteredData)).toEqual(["Seated Cable Row", "Low row neutral grip"]);
    },
  );

  it.each([true, false])(
    "a block naming the page also shows sets logged under its alias (exactMatch: %s)",
    (exactMatch) => {
      const { filteredData } = DataFilter.filterData(
        rows,
        { exercise: "Seated Cable Row", exactMatch },
        library,
      );

      expect(exercisesOf(filteredData)).toEqual(["Seated Cable Row", "Low row neutral grip"]);
    },
  );

  it("keeps the rows themselves (not copies), so a row can be edited", () => {
    const { filteredData } = DataFilter.filterData(
      rows,
      { exercise: "Low row neutral grip", exactMatch: true },
      library,
    );

    expect(filteredData[1]).toBe(rows[1]);
  });

  it("keeps the block's name as typed in the title", () => {
    const { titlePrefix } = DataFilter.filterData(
      rows,
      { exercise: "Low row neutral grip", exactMatch: true },
      library,
    );

    expect(titlePrefix).toBe("Low row neutral grip");
  });
});

describe("DataFilter without aliases (regression)", () => {
  const cases: [string, DataFilterParams][] = [
    ["exact match", { exercise: "squat", exactMatch: true }],
    ["fuzzy match", { exercise: "Squat" }],
    ["fuzzy match, partial name", { exercise: "Bench" }],
    ["no match", { exercise: "Deadlift" }],
    ["exact match, no match", { exercise: "Deadlift", exactMatch: true }],
    ["workout", { workout: "Leg Day" }],
    ["no filter", {}],
  ];

  it.each(cases)("gives the same rows with no library, a library without aliases, or none (%s)", (_, params) => {
    const plain = DataFilter.filterData(rows, params);
    const withPages = DataFilter.filterData(
      rows,
      params,
      libraryOf({ "Exercises/Squat.md": {}, "Exercises/Bench Press.md": {} }),
    );
    const noPages = DataFilter.filterData(rows, params, libraryOf({}));
    // filterMethodUsed is a debug string (never shown): it names the page's name
    const shown = ({ filteredData, titlePrefix }: typeof plain) => ({ filteredData, titlePrefix });

    expect(shown(withPages)).toEqual(shown(plain));
    expect(shown(noPages)).toEqual(shown(plain));
  });

  it("exact match keeps only the exercise, ignoring case and spacing", () => {
    expect(
      exercisesOf(DataFilter.filterRows(rows, { exercise: "  SQUAT ", exactMatch: true })),
    ).toEqual(["Squat"]);
  });

  it("fuzzy match keeps the best-scoring name and the names close to it", () => {
    expect(exercisesOf(DataFilter.filterRows(rows, { exercise: "Squat" }))).toEqual([
      "Squat",
      "Squat Multi Power",
    ]);
  });
});

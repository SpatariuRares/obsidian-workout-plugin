import { DataFilter } from "@app/services/data/DataFilter";
import { logRow } from "@app/types/__tests__/logRow";

// Two programs with a "Day 1" each: the archived note (id "old") and the new one ("new")
const rows = [
  logRow({ date: "2026-11-02", workout: "Day 1", weight: 70 }),
  logRow({ date: "2026-11-09", workout: "Day 1", workoutId: "old", weight: 80 }),
  logRow({ date: "2026-12-07", workout: "Day 1", workoutId: "new", weight: 90 }),
  logRow({ date: "2026-12-07", workout: "Day 1 B", workoutId: "other", weight: 60 }),
  logRow({ date: "2026-12-07", workout: "Day 2", weight: 50 }),
];
const weights = (data: { weight: number }[]) => data.map((r) => r.weight);

describe("DataFilter with the block's note workout (thisWorkout)", () => {
  it("shows the note's sets by id plus legacy sets of its name", () => {
    const { filteredData } = DataFilter.filterData(rows, {
      exercise: "Bench Press",
      noteWorkout: { workout: "Day 1", workoutId: "new" },
    });

    expect(weights(filteredData)).toEqual([70, 90]);
  });

  it("shows different sets for an archived note and a new note with the same name", () => {
    const archived = DataFilter.filterRows(rows, {
      noteWorkout: { workout: "Day 1", workoutId: "old" },
    });
    const current = DataFilter.filterRows(rows, {
      noteWorkout: { workout: "Day 1", workoutId: "new" },
    });

    expect(weights(archived)).toEqual([70, 80]);
    expect(weights(current)).toEqual([70, 90]);
  });

  it("shows only sets of its name with no id when the note has no id", () => {
    // A new "Day 1" made after the old one was archived: none of the archived sets
    const shown = DataFilter.filterRows(rows, { noteWorkout: { workout: "Day 1" } });

    expect(weights(shown)).toEqual([70]);
  });

  it("lets an explicit workout win over the note's workout", () => {
    const shown = DataFilter.filterRows(rows, {
      workout: "Day 1",
      noteWorkout: { workout: "Day 2" },
    });

    // The loose name rule: "Day 1" also matches "Day 1 B", whatever the id
    expect(weights(shown)).toEqual([70, 80, 90, 60]);
  });
});

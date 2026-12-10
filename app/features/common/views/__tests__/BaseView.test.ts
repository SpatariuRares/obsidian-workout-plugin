/** @jest-environment jsdom */
jest.mock("@app/components/atoms/Feedback", () => ({
  Feedback: { renderWarning: jest.fn(), renderError: jest.fn() },
}));
jest.mock("@app/features/modals/log/LogCallouts", () => ({
  LogCallouts: {
    renderCreateLogButtonForExercise: jest.fn(),
    renderNoMatchMessage: jest.fn(),
  },
}));

import { BaseView } from "@app/features/common/views/BaseView";
import { Feedback } from "@app/components/atoms/Feedback";
import { VIEW_TYPES } from "@app/types/ViewTypes";
import { CHART_TYPE } from "@app/types/WorkoutConfigTypes";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { t } from "@app/i18n";
import type { WorkoutLogData } from "@app/types/WorkoutLogData";
import { logRow } from "@app/types/__tests__/logRow";
import { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { FakeVault } from "@app/services/exercise/__tests__/FakeVault";

class TestView extends BaseView {
  noFilteredData(titlePrefix: string, chartType?: CHART_TYPE) {
    this.handleNoFilteredData(
      document.createElement("div"),
      { chartType },
      titlePrefix,
      VIEW_TYPES.CHART,
    );
  }
}

describe("BaseView.handleNoFilteredData", () => {
  const view = new TestView({} as WorkoutPluginContext);

  it("names the workout that has no data", () => {
    view.noFilteredData("Leg Day", CHART_TYPE.WORKOUT);
    expect(Feedback.renderWarning).toHaveBeenCalledWith(
      expect.anything(),
      t("codeBlocks.noDataForWorkout", { workout: "Leg Day" }),
    );
  });

  it("names the exercise and the workout of a combined filter", () => {
    view.noFilteredData("Squat + Notes/Leg Day.md");
    expect(Feedback.renderWarning).toHaveBeenCalledWith(
      expect.anything(),
      t("codeBlocks.noDataForExerciseInWorkout", {
        exercise: "Squat",
        workout: "Leg Day",
      }),
    );
  });
});

describe("BaseView.filterData", () => {
  class FilteringView extends BaseView {
    rows(logData: WorkoutLogData[], exercise: string, exactMatch: boolean) {
      return this.filterData(logData, { exercise, exactMatch }).filteredData;
    }
  }

  it.each([true, false])(
    "shows the page's sets in a block naming an alias (exactMatch: %s)",
    (exactMatch) => {
      const library = new ExerciseLibrary(
        new FakeVault({
          "Exercises/Seated Cable Row.md": { aliases: ["Low row"] },
        }).app as never,
        { exerciseFolderPath: "Exercises" },
      );
      library.watch(() => {});
      const view = new FilteringView({
        getExerciseLibrary: () => library,
      } as unknown as WorkoutPluginContext);
      const logged = [logRow({ exercise: "Seated Cable Row" }), logRow({ exercise: "Squat" })];

      expect(view.rows(logged, "Low row", exactMatch)).toEqual([logged[0]]);
    },
  );
});

describe("BaseView.filterData with thisWorkout", () => {
  class NoteView extends BaseView {
    weights(
      logData: WorkoutLogData[],
      params: { exercise?: string; workout?: string; thisWorkout?: boolean },
      sourcePath: string,
    ) {
      return this.filterData(logData, params, sourcePath).filteredData.map((r) => r.weight);
    }
  }
  const vault = new FakeVault({
    "Program/Day 1.md": { id: "new" },
    "Archive/2026-11-30/Day 1.md": { id: "old" },
    "Program/Day 2.md": {},
  });
  const library = new ExerciseLibrary(vault.app as never, { exerciseFolderPath: "Exercises" });
  library.watch(() => {});
  const view = new NoteView({
    app: vault.app,
    getExerciseLibrary: () => library,
  } as unknown as WorkoutPluginContext);
  const logged = [
    logRow({ workout: "Day 1", weight: 70 }),
    logRow({ workout: "Day 1", workoutId: "old", weight: 80 }),
    logRow({ workout: "Day 1", workoutId: "new", weight: 90 }),
    logRow({ workout: "Day 2", weight: 60 }),
  ];

  it("shows only the note's sets plus legacy sets of its name", () => {
    expect(view.weights(logged, { thisWorkout: true }, "Program/Day 1.md")).toEqual([70, 90]);
    expect(view.weights(logged, { thisWorkout: true }, "Archive/2026-11-30/Day 1.md")).toEqual([
      70, 80,
    ]);
  });

  it("falls back to the note's name in a note without an id", () => {
    expect(view.weights(logged, { thisWorkout: true }, "Program/Day 2.md")).toEqual([60]);
  });

  it("lets an explicit workout win", () => {
    expect(
      view.weights(logged, { workout: "Day 1", thisWorkout: true }, "Program/Day 2.md"),
    ).toEqual([70, 80, 90]);
  });

  it("shows every workout's sets without thisWorkout, as before", () => {
    expect(view.weights(logged, { exercise: "Bench Press" }, "Program/Day 1.md")).toEqual([
      70, 80, 90, 60,
    ]);
  });
});

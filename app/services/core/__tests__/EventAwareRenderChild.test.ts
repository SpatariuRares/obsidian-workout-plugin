/**
 * @jest-environment jsdom
 */
import {
  EventAwareRenderChild,
  type ViewFilter,
} from "@app/services/core/EventAwareRenderChild";
import { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import type { WorkoutLogData } from "@app/types/WorkoutLogData";
import { logRow } from "@app/types/__tests__/logRow";

// Override the obsidian mock for this test file to include register()
jest.mock(
  "obsidian",
  () => ({
    MarkdownRenderChild: class {
      containerEl: HTMLElement;
      _cleanups: Array<() => void> = [];
      constructor(el: HTMLElement) {
        this.containerEl = el;
      }
      register(fn: () => void) {
        this._cleanups.push(fn);
      }
      onunload() {
        this._cleanups.forEach((fn) => fn());
      }
    },
  }),
  { virtual: true },
);

function makeEntry(
  exercise: string,
  workout = "Test",
): WorkoutLogData {
  return logRow({ exercise, workout, date: "2025-01-01", reps: 10, weight: 50 });
}

describe("EventAwareRenderChild", () => {
  let bus: WorkoutEventBus;
  let el: HTMLElement;
  let renderFn: jest.Mock;

  beforeEach(() => {
    bus = new WorkoutEventBus();
    el = document.createElement("div");
    renderFn = jest.fn().mockResolvedValue(undefined);
  });

  afterEach(() => {
    bus.destroy();
  });

  function makeChild(filter: ViewFilter): EventAwareRenderChild {
    const child = new EventAwareRenderChild(
      el,
      bus,
      filter,
      renderFn,
    );
    child.onload();
    return child;
  }

  // ---- log:added ----

  describe("log:added", () => {
    it("refreshes a block filtered on [[Push Day]] for a set of Push Day", () => {
      makeChild({ workout: "[[Push Day]]" });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Bench Press", "Push Day"),
          context: { exercise: "Bench Press", workout: "Push Day" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("refreshes a block filtered on Push Day for a set of [[Push Day]]", () => {
      makeChild({ workout: "Push Day" });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Bench Press", "[[Push Day]]"),
          context: { exercise: "Bench Press", workout: "[[Push Day]]" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("does not refresh a block filtered on one workout for a set of another", () => {
      makeChild({ workout: "Push Day" });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Bench Press", "Pull Day"),
          context: { exercise: "Bench Press", workout: "Pull Day" },
        },
      });
      expect(renderFn).not.toHaveBeenCalled();
    });

    it("should refresh when no filter (global view)", () => {
      makeChild({});
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Squat"),
          context: { exercise: "Squat" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should refresh when exercise matches (normalized)", () => {
      makeChild({ exercise: "squat" });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Squat"),
          context: { exercise: "Squat" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should NOT refresh when exercise does not match", () => {
      makeChild({ exercise: "Bench Press" });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Squat"),
          context: { exercise: "Squat" },
        },
      });
      expect(renderFn).not.toHaveBeenCalled();
    });

    it("should handle trailing spaces in exercise name", () => {
      makeChild({ exercise: "Squat " });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Squat"),
          context: { exercise: "Squat" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should use partial match by default", () => {
      makeChild({ exercise: "squat" });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Squat Paused"),
          context: { exercise: "Squat Paused" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should use exact match when exactMatch=true", () => {
      makeChild({ exercise: "Squat", exactMatch: true });
      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Squat Paused"),
          context: { exercise: "Squat Paused" },
        },
      });
      expect(renderFn).not.toHaveBeenCalled();
    });

    it("refreshes when exercises list includes a matching exercise (normalized exact match)", () => {
      makeChild({ exercises: ["Bench Press", "Barbell Row"], exactMatch: true });

      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("  barbell  row "),
          context: { exercise: "  barbell  row " },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);

      bus.emit({
        type: "log:added",
        payload: {
          entry: makeEntry("Bench Press Incline"),
          context: { exercise: "Bench Press Incline" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("refreshes on log:updated and log:deleted when exercises list matches, and still filters by workout", () => {
      makeChild({ exercises: ["Bench Press", "Barbell Row"], workout: "Push Day" });

      bus.emit({
        type: "log:updated",
        payload: {
          previous: makeEntry("Squat", "Push Day"),
          updated: makeEntry("Bench Press", "Push Day"),
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);

      bus.emit({
        type: "log:deleted",
        payload: {
          entry: makeEntry("Barbell Row", "Pull Day"),
          context: { exercise: "Barbell Row", workout: "Pull Day" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);

      bus.emit({
        type: "log:deleted",
        payload: {
          entry: makeEntry("Barbell Row", "Push Day"),
          context: { exercise: "Barbell Row", workout: "Push Day" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(2);
    });
  });

  // ---- log:updated (caso rename) ----

  describe("log:updated", () => {
    it("should refresh when previous exercise matches (rename case)", () => {
      makeChild({ exercise: "Squat" });
      bus.emit({
        type: "log:updated",
        payload: {
          previous: makeEntry("Squat"),
          updated: makeEntry("Leg Press"),
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should refresh when updated exercise matches", () => {
      makeChild({ exercise: "Leg Press" });
      bus.emit({
        type: "log:updated",
        payload: {
          previous: makeEntry("Squat"),
          updated: makeEntry("Leg Press"),
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should NOT refresh when neither old nor new exercise matches", () => {
      makeChild({ exercise: "Bench Press" });
      bus.emit({
        type: "log:updated",
        payload: {
          previous: makeEntry("Squat"),
          updated: makeEntry("Leg Press"),
        },
      });
      expect(renderFn).not.toHaveBeenCalled();
    });
  });

  // ---- log:deleted ----

  describe("log:deleted", () => {
    it("should refresh when deleted exercise matches", () => {
      makeChild({ exercise: "Squat" });
      bus.emit({
        type: "log:deleted",
        payload: {
          entry: makeEntry("Squat"),
          context: { exercise: "Squat" },
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should NOT refresh when deleted exercise does not match", () => {
      makeChild({ exercise: "Bench Press" });
      bus.emit({
        type: "log:deleted",
        payload: {
          entry: makeEntry("Squat"),
          context: { exercise: "Squat" },
        },
      });
      expect(renderFn).not.toHaveBeenCalled();
    });
  });

  // ---- log:bulk-changed ----

  describe("log:bulk-changed", () => {
    it("should always refresh on bulk-changed regardless of filter", () => {
      makeChild({ exercise: "Squat", exactMatch: true });
      bus.emit({
        type: "log:bulk-changed",
        payload: { count: 10, operation: "import" },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });
  });

  // ---- settings:changed ----

  describe("settings:changed", () => {
    it("should refresh every view when a display setting changes", () => {
      makeChild({ exercise: "Squat", exactMatch: true });
      bus.emit({
        type: "settings:changed",
        payload: { key: "weightUnit", previousValue: "kg", newValue: "lb" },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });
  });

  // ---- thisWorkout: the note's own workout ----

  describe("noteWorkout (thisWorkout blocks)", () => {
    const noteWorkout = () => ({ workout: "Day 1", workoutId: "new" });
    const added = (workout: string, workoutId?: string) =>
      bus.emit({
        type: "log:added",
        payload: {
          entry: logRow({ exercise: "Squat", workout, workoutId }),
          context: { exercise: "Squat", workout },
        },
      });

    it("refreshes for a set of the note, by id or legacy by name", () => {
      makeChild({ exercise: "Squat", noteWorkout });
      added("Day 1", "new");
      added("Day 1");
      expect(renderFn).toHaveBeenCalledTimes(2);
    });

    it("does not refresh for a set of another note with the same name", () => {
      makeChild({ exercise: "Squat", noteWorkout });
      added("Day 1", "old");
      added("Day 2");
      expect(renderFn).not.toHaveBeenCalled();
    });

    it("refreshes when an edit moves a set into or out of the note", () => {
      makeChild({ noteWorkout });
      bus.emit({
        type: "log:updated",
        payload: {
          previous: logRow({ workout: "Day 1", workoutId: "new" }),
          updated: logRow({ workout: "Day 2" }),
        },
      });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("refreshes for a deleted set of the note only", () => {
      makeChild({ noteWorkout });
      for (const workoutId of ["old", "new"]) {
        bus.emit({
          type: "log:deleted",
          payload: {
            entry: logRow({ workout: "Day 1", workoutId }),
            context: { exercise: "Bench Press", workout: "Day 1" },
          },
        });
      }
      expect(renderFn).toHaveBeenCalledTimes(1);
    });
  });

  // ---- muscle-tags:changed ----

  describe("muscle-tags:changed", () => {
    it("should refresh if muscleTagsAware=true", () => {
      makeChild({ muscleTagsAware: true });
      bus.emit({ type: "muscle-tags:changed", payload: {} });
      expect(renderFn).toHaveBeenCalledTimes(1);
    });

    it("should NOT refresh if muscleTagsAware=false or undefined", () => {
      makeChild({ muscleTagsAware: false });
      bus.emit({ type: "muscle-tags:changed", payload: {} });
      expect(renderFn).not.toHaveBeenCalled();
    });
  });
});

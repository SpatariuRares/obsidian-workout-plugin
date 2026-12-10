/** @jest-environment jsdom */

import { WorkoutLogData } from "@app/types/WorkoutLogData";
import { logRow } from "@app/types/__tests__/logRow";

// Mock obsidian
jest.mock("obsidian", () => ({
  Keymap: {
    isModEvent: jest.fn(
      (evt?: MouseEvent | KeyboardEvent | null): "tab" | boolean =>
        evt && (evt.metaKey || evt.ctrlKey) ? "tab" : false,
    ),
  },
  Modal: class {},
  MarkdownView: class {},
  MarkdownRenderChild: class {
    containerEl: HTMLElement;
    constructor(containerEl: HTMLElement) {
      this.containerEl = containerEl;
    }
    load() {
      (this as any).onload?.();
    }
    unload() {
      (this as any).onunload?.();
    }
  },
}));

// Mock BaseView
jest.mock("@app/features/common/views/BaseView", () => ({
  BaseView: class {
    plugin: any;
    constructor(plugin: any) {
      this.plugin = plugin;
    }
    handleError(container: HTMLElement, error: unknown) {
      container.textContent = error instanceof Error ? error.message : String(error);
    }
    handleEmptyData(_container: HTMLElement, logData: any[]) {
      return logData.length === 0;
    }
    filterData(data: any[], _params: any) {
      return {
        filteredData: data,
        filterMethodUsed: "test",
        titlePrefix: "Workout Log",
      };
    }
    showLoadingIndicator(container: HTMLElement) {
      const div = document.createElement("div");
      div.className = "loading";
      container.appendChild(div);
      return div;
    }
    handleNoFilteredData() {}
  },
}));

// Mock tables modules

jest.mock("@app/features/tables/components/TableRenderer", () => ({
  TableRenderer: {
    createTableContainer: jest.fn((parent: HTMLElement) => {
      const div = document.createElement("div");
      div.className = "workout-table-container";
      parent.appendChild(div);
      return div;
    }),
    renderTable: jest.fn().mockReturnValue(true),
    renderFallbackMessage: jest.fn(),
  },
}));
jest.mock("@app/features/tables/business/TableDataProcessor", () => ({
  TableDataProcessor: {
    processTableData: jest
      .fn()
      .mockImplementation(async (data, params) => ({
        headers: ["Date", "Reps", "Weight", "Volume", "Actions"],
        rows: [
          {
            displayRow: ["10:00", "8", "80", "640", ""],
            originalDate: "2024-01-15T10:00:00",
            dateKey: "2024-01-15",
            originalLog: {
              date: "2024-01-15T10:00:00",
              exercise: "Bench Press",
              reps: 8,
              weight: 80,
              volume: 640,
            },
          },
        ],
        totalRows: 1,
        // The rows it was given, like the real processor (which only sorts and limits)
        filterResult: {
          filteredData: data,
          filterMethodUsed: "test",
          titlePrefix: "Workout Log",
        },
        params: params || {},
      })),
  },
}));
jest.mock("@app/features/tables/ui/ExerciseActionSelect", () => ({
  ExerciseActionSelect: { render: jest.fn() },
}));
jest.mock("@app/features/tables/ui/TargetHeader", () => ({
  TargetHeader: { render: jest.fn() },
}));
jest.mock("@app/features/tables/ui/AchievementBadge", () => ({
  AchievementBadge: { render: jest.fn() },
}));

// Mock LogCallouts
jest.mock("@app/features/modals/log/LogCallouts", () => ({
  LogCallouts: {
    renderAddLogButton: jest.fn(),
    renderNoMatchMessage: jest.fn(),
  },
}));

// Mock Button
jest.mock("@app/components", () => ({
  Button: {
    createContainer: jest.fn((parent: HTMLElement) => {
      const div = document.createElement("div");
      div.className = "button-container";
      parent.appendChild(div);
      return div;
    }),
  },
}));

// Mock VIEW_TYPES
jest.mock("@app/types/ViewTypes", () => ({
  VIEW_TYPES: { TABLE: "table" },
}));

// Mock CodeBlockEditorService
jest.mock("@app/services/editor/CodeBlockEditorService", () => ({
  CodeBlockEditorService: {
    patchCodeBlock: jest.fn().mockResolvedValue(true),
  },
}));

import { EmbeddedTableView } from "@app/features/tables/views/EmbeddedTableView";
import { TableRenderer } from "@app/features/tables/components/TableRenderer";
import { TableDataProcessor } from "@app/features/tables/business/TableDataProcessor";
import { tableBlock } from "@app/features/tables/tableBlock";
import { ExerciseActionSelect } from "@app/features/tables/ui/ExerciseActionSelect";
import { TargetHeader } from "@app/features/tables/ui/TargetHeader";
import { AchievementBadge } from "@app/features/tables/ui/AchievementBadge";
import { LogCallouts } from "@app/features/modals/log/LogCallouts";

const createLog = (overrides: Partial<WorkoutLogData> = {}) =>
  logRow({ date: "2024-01-15T10:00:00", ...overrides });

const createMockPlugin = () => ({
  app: {
    workspace: {
      getActiveViewOfType: jest.fn().mockReturnValue(null),
    },
  },
  settings: {
    achievedTargets: {},
    weightIncrement: 2.5,
  },
  getWorkoutLogData: jest.fn().mockResolvedValue([createLog()]),
  clearLogDataCache: jest.fn(),
  saveSettings: jest.fn().mockResolvedValue(undefined),
});

describe("EmbeddedTableView", () => {
  let view: EmbeddedTableView;
  let plugin: any;

  beforeEach(() => {
    jest.clearAllMocks();
    plugin = createMockPlugin();
    view = new EmbeddedTableView(plugin);

    // Mock Obsidian-specific DOM methods
    HTMLElement.prototype.empty = function () {
      while (this.firstChild) {
        this.removeChild(this.firstChild);
      }
    };
    HTMLElement.prototype.addClass = function (className: string) {
      this.classList.add(className);
      return this;
    };
    HTMLElement.prototype.removeClass = function (className: string) {
      this.classList.remove(className);
      return this;
    };
    // Obsidian createEl / createDiv helpers used by production code
    (HTMLElement.prototype as any).createEl = function (
      tag: string,
      options?: { cls?: string | string[]; text?: string; attr?: Record<string, string> },
    ): HTMLElement {
      const el = document.createElement(tag);
      if (options?.cls) {
        const classes = Array.isArray(options.cls)
          ? options.cls
          : options.cls.split(/\s+/);
        classes.filter(Boolean).forEach((c) => el.classList.add(c));
      }
      if (options?.text !== undefined) el.textContent = options.text;
      if (options?.attr) {
        Object.entries(options.attr).forEach(([k, v]) =>
          el.setAttribute(k, v),
        );
      }
      this.appendChild(el);
      return el;
    };
    (HTMLElement.prototype as any).createDiv = function (
      options?: { cls?: string | string[]; text?: string },
    ): HTMLElement {
      return (this as any).createEl("div", options);
    };
  });

  describe("createTable", () => {
    it("renders a table with data", async () => {
      const container = document.createElement("div");
      const logData = [createLog()];

      await view.createTable(container, logData, {});

      expect(TableDataProcessor.processTableData).toHaveBeenCalledWith(
        logData,
        expect.any(Object),
        plugin,
      );
      expect(TableRenderer.renderTable).toHaveBeenCalled();
    });

    it("handles empty data", async () => {
      const origHandleEmpty = (view as any).handleEmptyData;
      (view as any).handleEmptyData = jest.fn().mockReturnValue(true);

      const container = document.createElement("div");

      await view.createTable(container, [], {});

      expect(TableRenderer.renderTable).not.toHaveBeenCalled();

      (view as any).handleEmptyData = origHandleEmpty;
    });

    it("handles empty filtered data", async () => {
      const origFilter = (view as any).filterData;
      (view as any).filterData = jest.fn().mockReturnValue({
        filteredData: [],
        filterMethodUsed: "test",
        titlePrefix: "Workout Log",
      });

      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});

      expect(TableRenderer.renderTable).not.toHaveBeenCalled();

      (view as any).filterData = origFilter;
    });

    it("offers the first log, prefilled from the whole history, when no set matches the block", async () => {
      const origFilter = (view as any).filterData;
      (view as any).filterData = jest.fn().mockReturnValue({
        filteredData: [],
        filterMethodUsed: "test",
        titlePrefix: "Bench Press",
      });
      const older = createLog({ date: "2024-01-10T10:00:00", weight: 75 });
      const latest = createLog({ date: "2024-01-15T10:00:00", weight: 80 });
      const container = document.createElement("div");

      await view.createTable(container, [older, latest], {
        exercise: "Bench Press",
        workout: "Push Day",
      });

      expect(TableRenderer.renderTable).not.toHaveBeenCalled();
      expect(LogCallouts.renderNoMatchMessage).not.toHaveBeenCalled();
      const call = (LogCallouts.renderAddLogButton as jest.Mock).mock.calls[0];
      expect(call[1]).toBe("Bench Press");
      expect(call[5]).toMatchObject({ weight: 80 });
      expect(call[6]).toBe(true);

      (view as any).filterData = origFilter;
    });

    it("keeps Add log and the no-match message when only the date range hides the sets", async () => {
      const origFilter = (view as any).filterData;
      const log = createLog({ date: "2024-01-15T10:00:00" });
      (view as any).filterData = jest.fn(
        (_data: unknown, params: { dateRange?: number }) => ({
          filteredData: params.dateRange ? [] : [log],
          filterMethodUsed: "test",
          titlePrefix: "Bench Press",
        }),
      );
      const container = document.createElement("div");

      await view.createTable(container, [log], {
        exercise: "Bench Press",
        dateRange: 1,
      });

      expect(LogCallouts.renderNoMatchMessage).toHaveBeenCalled();
      const call = (LogCallouts.renderAddLogButton as jest.Mock).mock.calls[0];
      expect(call[6]).toBe(false);

      (view as any).filterData = origFilter;
    });

    it("keeps the no-match message when the add button is hidden", async () => {
      const origFilter = (view as any).filterData;
      (view as any).filterData = jest.fn().mockReturnValue({
        filteredData: [],
        filterMethodUsed: "test",
        titlePrefix: "Bench Press",
      });
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        showAddButton: false,
      });

      expect(LogCallouts.renderAddLogButton).not.toHaveBeenCalled();
      expect(LogCallouts.renderNoMatchMessage).toHaveBeenCalled();

      (view as any).filterData = origFilter;
    });

    it("renders action buttons when showAddButton is not false", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        showAddButton: true,
      });

      expect(LogCallouts.renderAddLogButton).toHaveBeenCalled();
    });

    it("does not render action buttons when showAddButton is false", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        showAddButton: false,
      });

      expect(LogCallouts.renderAddLogButton).not.toHaveBeenCalled();
    });

    it("renders target header", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        targetWeight: 100,
        targetReps: 10,
      });

      expect(TargetHeader.render).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          targetWeight: 100,
          targetReps: 10,
        }),
      );
    });

    it("renders achievement badge when exercise and targets set", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        targetWeight: 80,
        targetReps: 10,
      });

      expect(AchievementBadge.render).toHaveBeenCalled();
    });

    it("does not render achievement badge when no exercise", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        targetWeight: 80,
        targetReps: 10,
      });

      expect(AchievementBadge.render).not.toHaveBeenCalled();
    });

    it("does not render achievement badge when targetWeight is missing", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        targetReps: 10,
      });

      expect(AchievementBadge.render).not.toHaveBeenCalled();
    });

    it("renders exercise action select when exercise is set", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
      });

      expect(ExerciseActionSelect.render).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          exerciseName: "Bench Press",
        }),
        expect.any(AbortSignal),
      );
    });

    it("keeps the ⋮ menu, with edit only, when the block names no exercise", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});

      expect(ExerciseActionSelect.render).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({ exerciseName: "" }),
        expect.any(AbortSignal),
      );
    });

    it("is a block card: title and ⋮, Add log, then the table", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], { exercise: "Bench Press" });

      const card = container.querySelector(".workout-block-card.workout-log")!;
      const header = card.querySelector(".workout-block-header")!;
      expect(header.querySelector(".workout-block-title")?.textContent).toBe("Bench Press");
      expect(
        header.querySelector(".workout-block-title a.internal-link.workout-block-title-link")
          ?.textContent,
      ).toBe("Bench Press");
      expect((ExerciseActionSelect.render as jest.Mock).mock.calls[0][0]).toBe(header);
      expect(Array.from(card.children).map((child) => child.className)).toEqual([
        "workout-block-header",
        "button-container workout-log-actions",
        "workout-table-container",
      ]);
      expect((LogCallouts.renderAddLogButton as jest.Mock).mock.calls[0][0]).toBe(
        card.children[1],
      );
    });

    it("keeps a workout-only table title as plain text without a link", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], { workout: "Push Day" });

      const title = container.querySelector(".workout-block-title")!;
      expect(title.textContent).toBe("Push Day");
      expect(title.querySelector("a")).toBeNull();
    });

    it("renders fallback message when table rendering fails", async () => {
      (TableRenderer.renderTable as jest.Mock).mockReturnValueOnce(
        false,
      );
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});

      expect(TableRenderer.renderFallbackMessage).toHaveBeenCalled();
    });

    it("handles errors during rendering", async () => {
      (
        TableDataProcessor.processTableData as jest.Mock
      ).mockRejectedValueOnce(new Error("Process failed"));
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});

      // Should have called handleError
      expect(container.textContent).toContain("Process failed");
    });

    it("handles non-Error exceptions", async () => {
      (
        TableDataProcessor.processTableData as jest.Mock
      ).mockRejectedValueOnce("string error");
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});

      expect(container.textContent).toContain("string error");
    });

    it("uses exercise name from params for add log button", async () => {
      const container = document.createElement("div");
      const squat = createLog({ exercise: "Squat" });

      await view.createTable(container, [squat], {
        exercise: "Squat",
      });

      expect(LogCallouts.renderAddLogButton).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        "Squat",
        expect.any(String),
        plugin,
        expect.any(AbortSignal),
        squat,
        false,
      );
    });

    it("prefills add log with the exercise's latest set, none without an exercise", async () => {
      const older = createLog({ date: "2024-01-10T10:00:00", weight: 75 });
      const latest = createLog({ date: "2024-01-15T10:00:00", weight: 80 });
      const addLogCall = () =>
        (LogCallouts.renderAddLogButton as jest.Mock).mock.calls.at(-1);

      await view.createTable(document.createElement("div"), [older, latest], {
        exercise: "Bench Press",
      });
      // The 6th argument is latestEntry
      expect(addLogCall()[5]).toBe(latest);

      await view.createTable(document.createElement("div"), [older, latest], {});
      expect(addLogCall()[5]).toBeUndefined();
    });

    it("unloads previous render child before rendering into the same container", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});
      const firstSignal = (TableRenderer.renderTable as jest.Mock).mock
        .calls[0][6] as AbortSignal;

      await view.createTable(container, [createLog()], {});
      const secondSignal = (TableRenderer.renderTable as jest.Mock).mock
        .calls[1][6] as AbortSignal;

      expect(firstSignal.aborted).toBe(true);
      expect(secondSignal.aborted).toBe(false);
    });
  });

  describe("refreshTable", () => {
    it("reloads the log and renders the table again", async () => {
      const container = document.createElement("div");

      await view.refreshTable(container, { exercise: "Bench" });

      expect(plugin.getWorkoutLogData).toHaveBeenCalled();
      expect(LogCallouts.renderAddLogButton).toHaveBeenCalled();
    });

    it("shows the error in the table when the log can't be read", async () => {
      const container = document.createElement("div");
      plugin.getWorkoutLogData.mockRejectedValueOnce(new Error("disk gone"));

      await view.refreshTable(container, {});

      expect(container.textContent).toContain("disk gone");
    });
  });

  describe("cleanup", () => {
    it("unloads all render children", async () => {
      const container = document.createElement("div");

      // Create table to add render children
      await view.createTable(container, [createLog()], {});

      // Should not throw
      view.cleanup();
    });

    it("handles errors during cleanup silently", () => {
      // Should not throw even with no children
      view.cleanup();
    });
  });

  describe("achievement badge callbacks", () => {
    it("wires onDismiss callback to save settings", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        targetWeight: 80,
        targetReps: 10,
      });

      // Get the callbacks passed to AchievementBadge.render
      const renderCall = (AchievementBadge.render as jest.Mock).mock
        .calls[0];
      const callbacks = renderCall[2]; // Third argument is callbacks

      // Call onDismiss
      await callbacks.onDismiss();

      expect(plugin.settings.achievedTargets["Bench Press"]).toBe(80);
      expect(plugin.saveSettings).toHaveBeenCalled();
    });

    it("wires onUpdateTarget callback", async () => {
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        targetWeight: 80,
        targetReps: 10,
      });

      const renderCall = (AchievementBadge.render as jest.Mock).mock
        .calls[0];
      const callbacks = renderCall[2];

      // Call onUpdateTarget
      await callbacks.onUpdateTarget(82.5);

      const {
        CodeBlockEditorService,
      } = require("@app/services/editor/CodeBlockEditorService");
      // No id in this block, so it is found by exercise
      expect(CodeBlockEditorService.patchCodeBlock).toHaveBeenCalledWith(
        plugin.app,
        tableBlock,
        "",
        { exercise: "Bench Press" },
        { targetWeight: 82.5 },
      );
    });

    it("passes isDismissedForWeight correctly", async () => {
      plugin.settings.achievedTargets["Bench Press"] = 80;
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        targetWeight: 80,
        targetReps: 10,
      });

      const renderCall = (AchievementBadge.render as jest.Mock).mock
        .calls[0];
      const props = renderCall[1]; // Second argument is props
      expect(props.isDismissedForWeight).toBe(true);
    });

    it("passes weightIncrement from settings", async () => {
      plugin.settings.weightIncrement = 5;
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {
        exercise: "Bench Press",
        targetWeight: 80,
        targetReps: 10,
      });

      const renderCall = (AchievementBadge.render as jest.Mock).mock
        .calls[0];
      const props = renderCall[1];
      expect(props.weightIncrement).toBe(5);
    });
  });

  describe("defaults", () => {
    it("applies table defaults when loading and processing data", async () => {
      const filterSpy = jest.spyOn(view as any, "filterData");

      await view.createTable(document.createElement("div"), [createLog()], {
        exercise: "Bench",
      });

      expect(filterSpy).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ exactMatch: false }),
        "",
      );
      expect(TableDataProcessor.processTableData).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ sortBy: "date", sortOrder: "desc" }),
        plugin,
      );
    });

    it("puts the block's edit action in its ⋮ menu", async () => {
      const editAction = { label: "Edit", icon: "pencil", edits: true, run: jest.fn() };

      await view.createTable(
        document.createElement("div"),
        [createLog()],
        { id: "t1", exercise: "Bench" },
        "Workouts/Stats.md",
        editAction,
      );

      const props = (ExerciseActionSelect.render as jest.Mock).mock.calls[0][1];
      expect(props.edit).toBe(editAction);
    });
  });

  describe("source note link", () => {
    it("uses the code block's source note, not the active view", async () => {
      plugin.app.workspace.getActiveViewOfType.mockReturnValue({
        file: { path: "Other Note.md", basename: "Other Note" },
      });
      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {}, "Workouts/Leg Day.md");

      // 3rd argument: the note the set is logged from
      expect(
        (LogCallouts.renderAddLogButton as jest.Mock).mock.calls[0][2],
      ).toBe("Workouts/Leg Day.md");
    });

    it("keeps the source note link on refresh", async () => {
      const container = document.createElement("div");

      await view.refreshTable(container, {}, "Workouts/Leg Day.md");

      const call = (LogCallouts.renderAddLogButton as jest.Mock).mock
        .calls[0];
      expect(call[2]).toBe("Workouts/Leg Day.md");
    });
  });

  describe("active view integration", () => {
    it("links the active note when the block's note is unknown", async () => {
      plugin.app.workspace.getActiveViewOfType.mockReturnValue({
        file: { path: "My Workout.md", basename: "My Workout" },
      });

      const container = document.createElement("div");

      await view.createTable(container, [createLog()], {});

      // 3rd argument: the note the set is logged from
      expect(
        (LogCallouts.renderAddLogButton as jest.Mock).mock.calls[0][2],
      ).toBe("My Workout.md");
    });
  });
});

import type { App, Command, MarkdownPostProcessorContext } from "obsidian";
import type {
  LogEntryInput,
  TimedLogEntryInput,
  WorkoutChartsSettings,
  WorkoutLogData,
} from "@app/types/WorkoutLogData";
import type { ExerciseDefinitionService } from "@app/services/exercise/ExerciseDefinitionService";
import type { MuscleTagService } from "@app/services/exercise/MuscleTagService";
import type { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import type { LogBulkChangedPayload } from "@app/services/events/WorkoutEventTypes";
import type { TemplateGeneratorService } from "@app/services/templates/TemplateGeneratorService";
import type { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import type { WorkoutPlannerAPI } from "@app/api/WorkoutPlannerAPI";
import type { WeightUnit } from "@app/utils/WeightUnitUtils";
import type { WorkoutIdAssignment } from "@app/services/data/WorkoutLogFile";
import type { TimerDeviceEffects } from "@app/features/timer/business/TimerDeviceEffects";

export interface AppPort {
  app: App;
}

export interface SettingsPort {
  settings: WorkoutChartsSettings;
  saveSettings(): Promise<void>;
}

export interface WorkoutDataPort {
  getWorkoutLogData(): Promise<WorkoutLogData[]>;
  clearLogDataCache(): void;
  createCSVLogFile(): Promise<void>;
  /** `timestamp` puts back a set just deleted, in its place (undo) */
  addWorkoutLogEntry(entry: LogEntryInput, options?: { timestamp?: number }): Promise<void>;
  updateWorkoutLogEntry(
    originalLog: WorkoutLogData,
    updatedEntry: LogEntryInput,
  ): Promise<void>;
  deleteWorkoutLogEntry(logToDelete: WorkoutLogData): Promise<void>;
  /** Add sets recorded elsewhere in one write; returns how many */
  importWorkoutLogEntries(entries: TimedLogEntryInput[]): Promise<number>;
  batchOperation(
    operation: LogBulkChangedPayload["operation"],
    fn: () => Promise<void>,
  ): Promise<void>;
  renameExercise(oldName: string, newName: string): Promise<number>;
  stampMissingWeightUnits(unit: WeightUnit): Promise<number>;
  /** Give sets with no workout note id the id of their workout; backs up the log first */
  assignWorkoutIds(assignments: WorkoutIdAssignment[]): Promise<number>;
  findLastEntryForExercise(
    exerciseName: string,
  ): Promise<WorkoutLogData | undefined>;
}

export interface ExerciseDefinitionPort {
  getExerciseDefinitionService(): ExerciseDefinitionService;
}

export interface ExerciseLibraryPort {
  getExerciseLibrary(): ExerciseLibrary;
}

export interface MuscleTagPort {
  getMuscleTagService(): MuscleTagService;
  triggerMuscleTagRefresh(): void;
}

export interface LogModalPort {
  createLogModalHandler: { openModal(): void };
}

export interface QuickLogRibbonPort {
  updateQuickLogRibbon(): void;
}

export interface EventBusPort {
  eventBus: WorkoutEventBus;
}

export interface WorkoutAPIPort {
  getWorkoutPlannerAPI(): WorkoutPlannerAPI;
}

export interface TemplateGeneratorPort {
  templateGeneratorService: TemplateGeneratorService;
}

export interface CommandRegistryPort {
  addCommand(command: Command): Command;
}

export interface MarkdownCodeBlockProcessorPort {
  registerMarkdownCodeBlockProcessor(
    language: string,
    processor: (
      source: string,
      el: HTMLElement,
      ctx: MarkdownPostProcessorContext,
    ) => void | Promise<void>,
  ): void;
}

export type WorkoutPluginContext = AppPort &
  SettingsPort &
  WorkoutDataPort &
  ExerciseDefinitionPort &
  ExerciseLibraryPort &
  MuscleTagPort &
  EventBusPort &
  LogModalPort & { timerDeviceEffects: TimerDeviceEffects };

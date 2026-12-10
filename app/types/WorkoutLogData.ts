// Types for workout log data. Reading and writing the CSV is WorkoutLogFile's job.
import { TFile } from "obsidian";
import { TimerPresetConfig } from "@app/types/WorkoutConfigTypes";
import type { WeightUnit } from "@app/utils/WeightUnitUtils";
import type { ParameterDefinition } from "@app/types/ExerciseTypes";

/**
 * Workout protocol enum for specialized training techniques.
 * Used to track different training methods applied to sets.
 */
export enum WorkoutProtocol {
  STANDARD = "standard",
  WARMUP = "warmup",
  DROP_SET = "drop_set",
  MYO_REPS = "myo_reps",
  REST_PAUSE = "rest_pause",
  SUPERSET = "superset",
  TWENTYONE = "twentyone",
}

/**
 * A protocol id as logged: a built-in WorkoutProtocol or the id of a custom
 * protocol from the settings. Resolve names and colors with ProtocolCatalog.
 */
export type ProtocolId = WorkoutProtocol | (string & {});

/**
 * Configuration for a custom workout protocol.
 * Allows users to define their own training techniques beyond built-in protocols.
 */
export interface CustomProtocolConfig {
  /** Unique identifier for the protocol (lowercase, no spaces) */
  id: string;
  /** Display name for the protocol */
  name: string;
  /** Short abbreviation for badge display (max 3 characters) */
  abbreviation: string;
  /** CSS color for badge background (hex format, e.g., #FF5733) */
  color: string;
}

/**
 * Represents a single workout log entry.
 */
export interface WorkoutLogData {
  date: string;
  exercise: string;
  reps: number;
  weight: number;
  volume: number;
  file?: TFile;
  origine?: string;
  workout?: string;
  notes?: string;
  timestamp?: number;
  protocol?: ProtocolId;
  /** Custom fields for dynamic exercise type parameters */
  customFields?: Record<string, string | number | boolean>;
  /**
   * Weight as typed by the user, in `enteredUnit`. `weight`/`volume` are
   * converted to the settings unit when the CSV is read.
   */
  enteredWeight?: number;
  enteredUnit?: WeightUnit;
  /** Id of the `workout-sets` block the set was logged from (see CSVWorkoutLogEntry) */
  block?: string;
  /** Id of the workout note the set was logged from (see CSVWorkoutLogEntry) */
  workoutId?: string;
}

/**
 * CSV-based workout log entry (without file reference)
 */
export interface CSVWorkoutLogEntry {
  date: string;
  exercise: string;
  reps: number;
  weight: number;
  volume: number;
  origine?: string;
  workout?: string;
  notes?: string;
  timestamp: number; // For sorting and unique identification
  protocol?: ProtocolId;
  /** Custom fields for dynamic exercise type parameters */
  customFields?: Record<string, string | number | boolean>;
  /** Unit of `weight`/`volume` in this row; undefined for legacy rows (settings unit) */
  weightUnit?: WeightUnit;
  /**
   * Id of the `workout-sets` block the set was logged from (`blockId`
   * column); undefined for sets logged elsewhere or before it existed
   */
  block?: string;
  /**
   * `id` of the workout note the set was logged from (`workoutId` column,
   * the "Workout note id"); undefined for sets logged before it existed or
   * not from a workout note
   */
  workoutId?: string;
}

/**
 * A set as callers hand it to WorkoutLogFile to add or update: the file
 * generates the timestamp and computes volume as reps × weight.
 */
export type LogEntryInput = Omit<CSVWorkoutLogEntry, "timestamp" | "volume">;

/**
 * A set recorded elsewhere (an import): it keeps the time it was done
 * instead of getting the time it is written.
 */
export type TimedLogEntryInput = LogEntryInput & { timestamp: number };

/**
 * Plugin settings interface.
 */
export interface WorkoutChartsSettings {
  csvLogFilePath: string;
  exerciseFolderPath: string;
  /** Folder path for template files (exercise-page.md, Muscle Tags Reference.md) */
  templateFolderPath: string;
  defaultExactMatch: boolean;
  timerPresets: Record<string, TimerPresetConfig>;
  defaultTimerPreset: string | null;
  /** The built-in presets were added to `timerPresets` (once, so deleted ones stay deleted) */
  timerPresetDefaultsAdded: boolean;
  /** Best-effort foreground screen protection while any timer runs */
  keepScreenAwake: boolean;
  /** Optional tactile cue at actual timer completion, independent of sound */
  vibrateOnCompletion: boolean;
  weightIncrement: number;
  achievedTargets: Record<string, number>;
  customProtocols: CustomProtocolConfig[];
  /** The built-in protocols were added to `customProtocols` (once, so deleted ones stay deleted) */
  protocolDefaultsAdded: boolean;
  /** Default duration per set in seconds for workout duration estimation */
  setDuration: number;
  /** Duration per repetition in seconds. Used when reps are detected. */
  repDuration: number;
  /** Default number of reps per set. Used when reps are not detected but rep-based calculation is preferred. */
  defaultRepsPerSet: number;
  /** Recent exercises for create/edit log chips (max 10 items, most recent first) */
  recentExercises: string[];
  /** Weight increment for +/- buttons in create/edit log forms */
  quickWeightIncrement: number;
  /** Weight unit for the application (kg or lb) */
  weightUnit: WeightUnit;
  /** Show the dumbbell ribbon icon that opens the create log modal */
  showRibbonIcon: boolean;
  /** Training days a week counts towards the streak (1 = any session) */
  weeklyGoal: number;
  /** Show a note's `week` property as "Week N" on its sets and session cards */
  showProgramWeek: boolean;
  /** The welcome modal was shown (set the first time, whatever the user picks) */
  welcomeShown: boolean;
  /** Plugin version whose release notes were shown ("" = none recorded yet) */
  lastSeenVersion: string;
  /** Beta features the user turned on, by id (see BetaFeatures.ts); missing = off */
  betaFeatures: Record<string, boolean>;
  /** Exercise types the user made (Settings → Exercise types); see ExerciseTypeCatalog */
  exerciseTypes: CustomExerciseType[];
  /** Folder of the program being trained ("" = not set): "Start new program" archives its notes */
  currentProgramFolder: string;
  /** Folder the archived programs go in ("" = the vault root) */
  programArchiveFolder: string;
  /** Name of a new archive folder; `{date}` is the local date, YYYY-MM-DD */
  programArchiveNamePattern: string;
  /** The note listing the current program's workout notes ("" = no index) */
  programIndexNote: string;
  /** "Start new program" writes the index notes (the preview can change it) */
  writeProgramIndex: boolean;
}

/**
 * An exercise type the user made: the fields its exercises log. Pages name
 * it by `exercise_type: <id>`.
 */
export interface CustomExerciseType {
  /** Written in exercise pages; fixed once made */
  id: string;
  name: string;
  parameters: ParameterDefinition[];
  /**
   * Deleted: no longer offered for new exercises, still read for the pages
   * that name it, so their fields and logged sets stay as they are
   */
  retired?: boolean;
}

/**
 * Default plugin settings.
 * Re-exported from defaults.constants.ts for backward compatibility.
 */
export { DEFAULT_SETTINGS } from "@app/constants/defaults.constants";

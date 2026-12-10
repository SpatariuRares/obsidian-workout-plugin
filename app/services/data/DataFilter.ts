import {
  ExerciseMatchUtils,
  ExerciseFilterStrategy,
  MatchResult,
} from "@app/utils/exercise/ExerciseMatchUtils";
import {
  WorkoutLogData,
} from "@app/types/WorkoutLogData";
import { CHART_TYPE } from "@app/types/WorkoutConfigTypes";
import { FilterResult } from "@app/types/CommonTypes";
import {
  isSameWorkout,
  workoutMatches,
  type WorkoutRef,
} from "@app/services/history/TrainingHistory";
import { normalizeExercise } from "@app/services/events/WorkoutEventTypes";
import { DateUtils } from "@app/utils/DateUtils";
import { t } from "@app/i18n";
import { protocolId } from "@app/services/protocols/ProtocolCatalog";
import type { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";

/**
 * The exercise pages a filter resolves names with: a name or alias of a page
 * stands for the page's name (`ExerciseLibrary.canonicalName`)
 */
export type ExerciseNames = Pick<ExerciseLibrary, "canonicalName">;

/**
 * Common filter parameters used by DataFilter.
 * Extends the union of chart/table params with filter-specific fields
 * that may not exist on all param types.
 */
export interface DataFilterParams {
  exercise?: string;
  workout?: string;
  exactMatch?: boolean;
  dateRange?: number;
  chartType?: CHART_TYPE;
  protocol?: string | string[];
  /**
   * The workout of the note a `thisWorkout` block is written in: its sets
   * (by workout note id) plus older sets of its name. An explicit `workout`
   * wins over it.
   */
  noteWorkout?: WorkoutRef;
}

/**
 * Handles filtering of workout log data based on various criteria.
 * Provides methods for filtering by exercise name, workout name, protocol, and other parameters.
 * Supports both exact and fuzzy matching with intelligent search strategies.
 * Now supports AND logic when multiple filters are provided.
 *
 */
export class DataFilter {
  /**
   * Filters workout log data based on the provided parameters.
   * @param logData - Array of workout log data to filter
   * @param params - Filter parameters (exercise, workout, protocol, etc.)
   * @param exercises - The exercise pages: when given, the block's exercise
   *   and each set's are compared by their page's name, so a block naming an
   *   alias shows the page's sets and the other way round
   * @returns Filtered data with information about the filtering method used
   */
  static filterData(
    logData: WorkoutLogData[],
    params: DataFilterParams,
    exercises?: ExerciseNames,
  ): FilterResult {
    if (!logData || logData.length === 0) {
      return {
        filteredData: [],
        filterMethodUsed: "none",
        titlePrefix: t("general.workoutData"),
      };
    }

    // When chartType is ALL, skip filtering and return all data
    const chartParams = params;
    if (chartParams.chartType === CHART_TYPE.ALL) {
      return {
        filteredData: logData,
        filterMethodUsed: "all data (no filter)",
        titlePrefix: t("general.workoutData"),
      };
    }

    let filteredData = logData;
    let filterMethodUsed = "none";
    let titlePrefix: string = t("general.workoutData");

    const hasExercise = params.exercise && params.exercise.trim();
    const hasWorkout = params.workout || params.noteWorkout;
    const hasProtocol = this.hasProtocolFilter(params);
    const hasDateRange = this.hasDateRangeFilter(params);

    if (hasExercise && hasWorkout) {
      // For combined filtering, filter by workout first (usually more restrictive)
      const workoutResult = this.filterByWorkout(logData, params);
      if (workoutResult.filteredData.length === 0) {
        return {
          filteredData: [],
          filterMethodUsed: "No data found for workout",
          titlePrefix: `${params.exercise} + ${workoutResult.titlePrefix}`,
        };
      }

      // Then filter the workout results by exercise
      const exerciseResult = this.filterByExercise(
        workoutResult.filteredData,
        params,
        exercises,
      );

      filteredData = exerciseResult.filteredData;
      filterMethodUsed = `${workoutResult.filterMethodUsed} + ${exerciseResult.filterMethodUsed}`;
      titlePrefix = `${exerciseResult.titlePrefix} + ${workoutResult.titlePrefix}`;
    } else if (hasExercise) {
      const result = this.filterByExercise(logData, params, exercises);
      filteredData = result.filteredData;
      filterMethodUsed = result.filterMethodUsed;
      titlePrefix = result.titlePrefix;
    } else if (hasWorkout) {
      const result = this.filterByWorkout(logData, params);
      filteredData = result.filteredData;
      filterMethodUsed = result.filterMethodUsed;
      titlePrefix = result.titlePrefix;
    }

    // Apply protocol filter (AND logic with existing filters)
    if (hasProtocol) {
      const protocolResult = this.filterByProtocol(
        filteredData,
        params,
      );
      filteredData = protocolResult.filteredData;
      if (filterMethodUsed === "none") {
        filterMethodUsed = protocolResult.filterMethodUsed;
      } else {
        filterMethodUsed = `${filterMethodUsed} + ${protocolResult.filterMethodUsed}`;
      }
    }

    // Apply date range filter (AND logic with existing filters)
    if (hasDateRange) {
      const dateRangeResult = this.filterByDateRange(
        filteredData,
        params,
      );
      filteredData = dateRangeResult.filteredData;
      if (filterMethodUsed === "none") {
        filterMethodUsed = dateRangeResult.filterMethodUsed;
      } else {
        filterMethodUsed = `${filterMethodUsed} + ${dateRangeResult.filterMethodUsed}`;
      }
    }

    return { filteredData, filterMethodUsed, titlePrefix };
  }

  /**
   * Filters rows without UI metadata. Use this for API/non-UI flows.
   */
  static filterRows(
    logData: WorkoutLogData[],
    params: DataFilterParams,
    exercises?: ExerciseNames,
  ): WorkoutLogData[] {
    return this.filterData(logData, params, exercises).filteredData;
  }

  /**
   * Checks if the params contain a protocol filter
   */
  private static hasProtocolFilter(
    params: DataFilterParams,
  ): boolean {
    const tableParams = params;
    if (!tableParams.protocol) return false;
    if (Array.isArray(tableParams.protocol)) {
      return tableParams.protocol.length > 0;
    }
    return (
      typeof tableParams.protocol === "string" &&
      tableParams.protocol.trim() !== ""
    );
  }

  private static hasDateRangeFilter(
    params: DataFilterParams,
  ): boolean {
    return (
      typeof params.dateRange === "number" &&
      Number.isFinite(params.dateRange) &&
      params.dateRange > 0
    );
  }

  /**
   * Optimized workout filtering with early termination
   */
  private static filterByWorkout(
    logData: WorkoutLogData[],
    params: DataFilterParams,
  ): FilterResult {
    let filteredData = logData;
    let filterMethodUsed = "none";
    let titlePrefix: string = t("general.workoutData");

    if (params.workout) {
      const workoutName = params.workout;
      if (workoutName) {
        titlePrefix = workoutName;

        filteredData = logData.filter((log) =>
          workoutMatches(workoutName, log.workout || log.origine),
        );

        filterMethodUsed = `campo Origine:: "${workoutName}"`;
      }
    } else if (params.noteWorkout) {
      // The note's own workout: TrainingHistory's same-workout rule
      const noteWorkout = params.noteWorkout;
      titlePrefix = noteWorkout.workout ?? titlePrefix;
      filteredData = logData.filter((log) => isSameWorkout(log, noteWorkout));
      filterMethodUsed = "this workout";
    }

    return { filteredData, filterMethodUsed, titlePrefix };
  }

  /**
   * Filters data by protocol type
   * Supports single protocol string or array of protocols (OR logic within protocol filter)
   * @param logData - Array of workout log data to filter
   * @param params - Filter parameters containing protocol field
   * @returns Filtered data with information about the filtering method used
   */
  private static filterByProtocol(
    logData: WorkoutLogData[],
    params: DataFilterParams,
  ): FilterResult {
    const tableParams = params;
    const protocolParam = tableParams.protocol!;

    // Protocol param is guaranteed to exist here due to hasProtocolFilter check
    // Normalize protocol values to lowercase array
    const protocols: string[] = Array.isArray(protocolParam)
      ? protocolParam.map((p) => protocolId(p))
      : [protocolId(protocolParam)];

    // Filter data by matching protocol (OR logic within protocols array)
    const filteredData = logData.filter((log) => {
      return protocols.includes(protocolId(log.protocol));
    });

    const protocolDisplay = protocols.join(", ");
    const filterMethodUsed = `protocol: [${protocolDisplay}]`;

    return {
      filteredData,
      filterMethodUsed,
      titlePrefix: t("general.workoutData"),
    };
  }

  private static filterByDateRange(
    logData: WorkoutLogData[],
    params: DataFilterParams,
  ): FilterResult {
    const dateRange = params.dateRange || 0;
    return {
      filteredData: DateUtils.lastDays(logData, dateRange),
      filterMethodUsed: `dateRange: last ${dateRange} days`,
      titlePrefix: t("general.workoutData"),
    };
  }

  /**
   * Exercise filtering, exact or fuzzy. With the exercise pages, every name
   * (the block's and each set's) is first replaced by its page's name; the
   * rows kept are the original ones.
   */
  private static filterByExercise(
    logData: WorkoutLogData[],
    params: DataFilterParams,
    exercises?: ExerciseNames,
  ): FilterResult {
    const typed = params.exercise?.trim();
    if (!exercises || !typed) return this.filterByExerciseName(logData, params);
    const pageName = memoized((name: string) => exercises.canonicalName(name));
    const named = logData.map((log) => ({ ...log, exercise: pageName(log.exercise) }));
    const result = this.filterByExerciseName(named, {
      ...params,
      exercise: pageName(typed),
    });
    const kept = new Set(result.filteredData);
    return {
      ...result,
      filteredData: logData.filter((_, i) => kept.has(named[i])),
      titlePrefix: typed,
    };
  }

  private static filterByExerciseName(
    logData: WorkoutLogData[],
    params: DataFilterParams,
  ): FilterResult {
    let filteredData = logData;
    let filterMethodUsed = "none";
    let titlePrefix: string = t("general.workoutData");

    if (params.exercise && params.exercise.trim()) {
      const exerciseName = params.exercise.trim();
      titlePrefix = exerciseName;

      if (params.exactMatch) {
        const wanted = normalizeExercise(exerciseName);
        filteredData = logData.filter(
          (log) => normalizeExercise(log.exercise) === wanted,
        );
        filterMethodUsed = `exact match on exercise field: "${exerciseName}"`;
      } else {
        const matchesResult = ExerciseMatchUtils.findExerciseMatches(
          logData,
          exerciseName,
        );

        const { bestStrategy, bestPathKey } =
          ExerciseMatchUtils.determineExerciseFilterStrategy(
            matchesResult.allExercisePathsAndScores,
          );

        filteredData = ExerciseMatchUtils.filterLogDataByExercise(
          logData,
          bestStrategy,
          bestPathKey,
        );

        filterMethodUsed = this.getFilterMethodDescription(
          bestStrategy,
          bestPathKey,
          matchesResult,
        );
      }
    }

    return { filteredData, filterMethodUsed, titlePrefix };
  }

  /**
   * Generates a human-readable description of the filtering method used.
   * @param bestStrategy - The strategy used for filtering
   * @param bestPathKey - The key used for filtering
   * @param matchesResult - Results from the matching process
   * @returns Human-readable description of the filtering method
   */
  private static getFilterMethodDescription(
    bestStrategy: ExerciseFilterStrategy,
    bestPathKey: string,
    matchesResult: MatchResult,
  ): string {
    if (bestStrategy === "exercise_field") {
      const bestPathScore =
        matchesResult.allExercisePathsAndScores.get(bestPathKey) || 0;
      return `Exercise field:: "${bestPathKey}" (score: ${bestPathScore})`;
    }
    return "No match found";
  }

}

/** `fn` computed once per distinct argument */
function memoized(fn: (name: string) => string): (name: string) => string {
  const cache = new Map<string, string>();
  return (name) => {
    let value = cache.get(name);
    if (value === undefined) {
      value = fn(name);
      cache.set(name, value);
    }
    return value;
  };
}

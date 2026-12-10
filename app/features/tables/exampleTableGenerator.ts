import { tableBlock } from "@app/features/tables/tableBlock";
import { setsBlock, type EmbeddedSetsParams } from "@app/features/tables/setsBlock";
import { generateCodeBlockId } from "@app/utils/IdUtils";

export function generateExerciseOnlyLogBlock(
  exercise: string,
  limit: number,
): string {
  return tableBlock.serialize({ id: generateCodeBlockId(), exercise, limit });
}

export function generateWorkoutLogBlock(
  workout: string,
  limit: number,
): string {
  return tableBlock.serialize({ id: generateCodeBlockId(), workout, limit });
}

/** A `workout-log` with only the sets of the note it is written in */
export function generateThisWorkoutLogBlock(
  exercise: string,
  limit: number,
): string {
  return tableBlock.serialize({
    id: generateCodeBlockId(),
    exercise,
    thisWorkout: true,
    limit,
  });
}

export function generateCombinedLogBlock(
  exercise: string,
  workout: string,
  limit: number,
): string {
  return tableBlock.serialize({
    id: generateCodeBlockId(),
    exercise,
    workout,
    limit,
    exactMatch: true,
  });
}

/** A `workout-sets` block: the table made for logging on the phone */
export function generateSetsBlock(
  exercise: string,
  opts: Pick<EmbeddedSetsParams, "workout" | "sets" | "targetReps" | "targetWeight" | "rest"> = {},
): string {
  return setsBlock.serialize({ id: generateCodeBlockId(), exercise, ...opts });
}

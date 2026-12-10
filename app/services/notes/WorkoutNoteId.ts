// The "Workout note id": the `id` in a workout note's frontmatter, carried by
// every set logged from the note (`workoutId` in the log). It is written once
// and never changes, so the note keeps it when it is renamed or moved.
import { TFile, type App } from "obsidian";
import { generateCodeBlockId } from "@app/utils/IdUtils";
import { PathUtils } from "@app/utils/PathUtils";
import {
  sameWorkout,
  type WorkoutRef,
} from "@app/services/history/TrainingHistory";

const ID_KEY = "id";

/**
 * The id of the note at `notePath` for a set logged from it under `workout`,
 * written into the note's frontmatter first when it has none. Undefined when
 * there is no such note, or when the set goes under another workout than the
 * note's (a block naming another `workout:`): the id is the note's workout.
 */
export async function workoutNoteId(
  app: App,
  notePath: string | undefined,
  workout: string | undefined,
): Promise<string | undefined> {
  if (!notePath || !sameWorkout(workout, PathUtils.noteName(notePath))) {
    return undefined;
  }
  const file = app.vault.getAbstractFileByPath(notePath);
  if (!(file instanceof TFile)) return undefined;

  const existing = idOf(app.metadataCache.getFileCache(file)?.frontmatter);
  if (existing) return existing;

  let id = "";
  await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
    // The cache can lag behind a write: the file itself has the last word
    id = idOf(frontmatter) ?? generateCodeBlockId();
    frontmatter[ID_KEY] = id;
  });
  return id;
}

/**
 * The workout a block written in `notePath` shows (sets block, session,
 * timer): with an explicit `workout:` only that name (the name rule); else
 * the note's name and, once it has one, its id. Reads only: the id is
 * written when a set is logged (`workoutNoteId`).
 */
export function blockWorkout(
  app: App,
  notePath: string,
  explicit: string | undefined,
): WorkoutRef {
  if (explicit) return { workout: explicit };
  const workout = PathUtils.noteName(notePath);
  const file = app.vault.getAbstractFileByPath(notePath);
  const id =
    file instanceof TFile
      ? idOf(app.metadataCache.getFileCache(file)?.frontmatter)
      : undefined;
  return id ? { workout, workoutId: id } : { workout };
}

/**
 * The workout a `workout-log` or `workout-chart` block with `thisWorkout`
 * keeps its sets to: its note's (`blockWorkout`). Undefined without
 * `thisWorkout`, with an explicit `workout:` (which wins) or with no note.
 */
export function noteWorkoutFilter(
  app: App,
  notePath: string | undefined,
  params: { workout?: string; thisWorkout?: boolean },
): WorkoutRef | undefined {
  if (!params.thisWorkout || params.workout || !notePath) return undefined;
  return blockWorkout(app, notePath, undefined);
}

/** A note's id as its frontmatter holds it, undefined when it has none */
export function idOf(frontmatter: Record<string, unknown> | undefined): string | undefined {
  const value = frontmatter?.[ID_KEY];
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

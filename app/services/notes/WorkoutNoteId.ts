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

// Ids this session wrote, by note: the metadata cache reads a note's new
// frontmatter a moment after it is written, and a block redrawn on the set
// that wrote the id must already show that set (a note without an id shows
// only sets without one, `isSetOf`). Weak, so a note no longer around drops it.
const written = new WeakMap<TFile, string>();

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
  written.set(file, id);
  return id;
}

/**
 * A workout note as TrainingHistory asks for it (`isSetOf`): its name and,
 * when it has one, its id. The one place a note's WorkoutRef is built.
 */
export function noteWorkout(name: string, id: string | undefined): WorkoutRef {
  return id ? { workout: name, workoutId: id } : { workout: name };
}

/**
 * The workout a block written in `notePath` shows (sets block, session,
 * timer): with an explicit `workout:` that name (a string: the name rule);
 * else the note (`noteWorkout`): its name and, once it has one, its id. Reads
 * only: the id is written when a set is logged (`workoutNoteId`).
 */
export function blockWorkout(
  app: App,
  notePath: string,
  explicit: string | undefined,
): string | WorkoutRef {
  return explicit || workoutOfNote(app, notePath);
}

/**
 * The workout a `workout-log` or `workout-chart` block with `thisWorkout`
 * keeps its sets to: its note (`noteWorkout`). Undefined without
 * `thisWorkout`, with an explicit `workout:` (which wins) or with no note.
 */
export function noteWorkoutFilter(
  app: App,
  notePath: string | undefined,
  params: { workout?: string; thisWorkout?: boolean },
): WorkoutRef | undefined {
  if (!params.thisWorkout || params.workout || !notePath) return undefined;
  return workoutOfNote(app, notePath);
}

/** The note at `notePath` as a workout (`noteWorkout`), with the id it has */
export function workoutOfNote(app: App, notePath: string): WorkoutRef {
  const file = app.vault.getAbstractFileByPath(notePath);
  const id =
    file instanceof TFile
      ? (idOf(app.metadataCache.getFileCache(file)?.frontmatter) ?? written.get(file))
      : undefined;
  return noteWorkout(PathUtils.noteName(notePath), id);
}

/** A note's id as its frontmatter holds it, undefined when it has none */
export function idOf(frontmatter: Record<string, unknown> | undefined): string | undefined {
  const value = frontmatter?.[ID_KEY];
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

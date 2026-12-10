// The index notes "Start new program" writes (spec #146, #151): what an
// archived program held, and what the current program holds now.
import type { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { readWorkoutNote } from "@app/services/notes/WorkoutNote";
import { tableBlock } from "@app/features/tables/tableBlock";
import { blockExercises, canonicalExercises, setsBlock } from "@app/features/tables/setsBlock";
import { chartBlock } from "@app/features/charts/chartBlock";
import { PathUtils } from "@app/utils/PathUtils";
import { StringUtils } from "@app/utils/StringUtils";
import { t } from "@app/i18n";

/** A workout note as an index lists it */
export interface IndexedNote {
  /** Where the note is (after the move, for the archive index) */
  path: string;
  name: string;
}

/**
 * The exercises a workout note links, in note order, each once: from its
 * `workout-log`, `workout-sets` and `workout-chart` blocks, under their
 * exercise pages' names when `pages` is given (an alias is its page)
 */
export function noteExercises(
  content: string,
  pages?: Pick<ExerciseLibrary, "canonicalName">,
): string[] {
  const named = readWorkoutNote(content).blocks.flatMap((block): string[] => {
    const params = blockParams(block.type, block.body);
    if (!params) return [];
    const resolved = pages ? canonicalExercises(params, pages) : params;
    return blockExercises(resolved);
  });
  const seen = new Set<string>();
  return named.filter((name) => {
    const key = StringUtils.normalize(name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The blocks that name exercises, as BlockIdMigration finds a block's schema */
const EXERCISE_BLOCKS = [setsBlock, tableBlock, chartBlock];

/** The exercise fields of a block, read with its schema; null for other or invalid blocks */
function blockParams(
  type: string,
  body: string,
): { exercise?: string; exercises?: string[] } | null {
  const schema = EXERCISE_BLOCKS.find((s) => s.type === type);
  if (!schema) return null;
  const { params, errors } = schema.parse(body);
  return errors.length > 0 ? null : params;
}

/** The archive folder's index: one section per archived note with the exercises it links */
export function archiveIndexText(
  archiveName: string,
  notes: Array<IndexedNote & { exercises: string[] }>,
): string {
  return notesWithExercises(archiveName, notes);
}

/**
 * The current index note: the workout notes now in the current-program
 * folder (the new plan's days), each with the exercises it links, as the
 * archive index lists the archived notes
 */
export function currentIndexText(notes: Array<IndexedNote & { exercises: string[] }>): string {
  const title = t("programs.index.currentTitle");
  if (notes.length === 0) {
    return `${[heading(1, title), "", t("programs.index.noNotes")].join("\n")}\n`;
  }
  return notesWithExercises(title, notes);
}

/** A title, then one section per note with the exercises it links */
function notesWithExercises(
  title: string,
  notes: Array<IndexedNote & { exercises: string[] }>,
): string {
  const lines = [heading(1, title)];
  for (const note of notes) {
    lines.push("", heading(2, noteLink(note)), "");
    if (note.exercises.length === 0) lines.push(t("programs.index.noExercises"));
    for (const exercise of note.exercises) lines.push(listItem(PathUtils.toWikiLink(exercise)));
  }
  return `${lines.join("\n")}\n`;
}

/** A link to the note by its full path, so a same-named note elsewhere can't take it */
function noteLink(note: IndexedNote): string {
  return `[[${PathUtils.linkTarget(note.path)}|${note.name}]]`;
}

function heading(level: number, text: string): string {
  return `${"#".repeat(level)} ${text}`;
}

function listItem(text: string): string {
  return `- ${text}`;
}

// "Start new program": the workout notes of the current-program folder move
// into a new archive folder (spec #146).
import { TFile, TFolder, type App } from "obsidian";
import type { WorkoutChartsSettings, WorkoutLogData } from "@app/types/WorkoutLogData";
import type { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { readWorkoutNote } from "@app/services/notes/WorkoutNote";
import { idOf, noteWorkout, workoutNoteId } from "@app/services/notes/WorkoutNoteId";
import { isLegacySetOf, localDay, TrainingHistory } from "@app/services/history/TrainingHistory";
import type { WorkoutIdAssignment } from "@app/services/data/WorkoutLogFile";
import {
  archiveIndexText,
  currentIndexText,
  noteExercises,
} from "@app/services/programs/ProgramIndex";
import {
  checkDays,
  dayExercises,
  dayNoteText,
  daysHaveErrors,
  type BlockContext,
  type PlanDay,
  type PlannedDay,
} from "@app/services/programs/ProgramDays";
import { timerPresets } from "@app/features/timer/business/timerPresets";
import { generateCodeBlockId } from "@app/utils/IdUtils";
import { PathUtils } from "@app/utils/PathUtils";
import { StringUtils } from "@app/utils/StringUtils";
import { ErrorUtils } from "@app/utils/ErrorUtils";
import { t } from "@app/i18n";

export type ProgramSettings = Pick<
  WorkoutChartsSettings,
  | "currentProgramFolder"
  | "programArchiveFolder"
  | "programArchiveNamePattern"
  | "programIndexNote"
  | "writeProgramIndex"
  | "csvLogFilePath"
  | "timerPresets"
>;

/** What the archive reads: the vault, the settings, the log and the exercise pages */
export interface ProgramArchiveDeps {
  app: Pick<App, "vault" | "fileManager" | "metadataCache">;
  settings: ProgramSettings;
  readLog(): Promise<WorkoutLogData[]>;
  /** Backs up the log and gives sets with no workout id their note's (`WorkoutLogFile.assignWorkoutIds`) */
  assignWorkoutIds(assignments: WorkoutIdAssignment[]): Promise<number>;
  /**
   * Exercise names count once per page (an alias is its page), the new days'
   * blocks name pages and are checked against them; without it, as written
   */
  exercises?: Pick<ExerciseLibrary, "canonicalName" | "find" | "conflictFor">;
  /** New ids for the notes `apply` creates; the code block id generator when unset */
  newId?: () => string;
}

/** A workout note that moves to the archive folder */
export interface ArchivedNote {
  path: string;
  /** The note's name, also its workout name */
  name: string;
  /** Its "Workout note id"; undefined when `apply` assigns one */
  id?: string;
  /** Where it goes */
  destination: string;
  /** Sessions logged under its workout */
  sessions: number;
  /** Distinct exercises its plan names */
  exercises: number;
}

export type SkipReason = "noBlocks" | "subfolder" | "notMarkdown";

/** Something in the current-program folder that stays where it is */
export interface SkippedEntry {
  path: string;
  reason: SkipReason;
}

/** An index note the plan writes, with its whole text */
export interface IndexNote {
  /** "archive": new, in the archive folder; "current": the current index note, rewritten */
  kind: "archive" | "current";
  path: string;
  text: string;
}

/**
 * Why there is nothing to archive at all. A missing current-program folder
 * is one only without days: with days, `apply` creates it for them
 */
export type ArchiveProblem = "noCurrentFolder" | "currentFolderMissing";

/**
 * Everything "Start new program" will do, as plain data: what the preview
 * shows and what an agent confirms. `token` is derived from the rest, so a
 * plan made before the folder changed is refused by `apply`.
 */
export interface ArchivePlan {
  problem?: ArchiveProblem;
  /** The current-program folder */
  sourceFolder: string;
  /** The archive name asked for (the pattern's when none was typed) */
  archiveName: string;
  /** The folder the notes go to: archive folder + name, with " (2)" … when taken */
  archiveFolder: string;
  notes: ArchivedNote[];
  skipped: SkippedEntry[];
  /** Whether the index notes are written (the setting, or the preview's choice) */
  writeIndex: boolean;
  /** The index notes `apply` writes; none when `writeIndex` is off */
  indexNotes: IndexNote[];
  /** Sets logged with no workout note id under the notes' workouts: they receive their note's id */
  legacySets: number;
  /** The new plan's day notes, created in the current-program folder after the moves */
  days: PlannedDay[];
  token: string;
}

export interface PlanOptions {
  /** The archive folder's name in place of the pattern's ("Hypertrophy block A") */
  archiveName?: string;
  /** Write the index notes or not, in place of the setting */
  writeIndex?: boolean;
  /** The new plan's days, in order; none = only archive */
  days?: PlanDay[];
}

/** What `apply` did */
export type ArchiveResult =
  | { status: "stale"; plan: ArchivePlan }
  | { status: "nothing"; plan: ArchivePlan }
  /** A day has an error (`ArchivePlan.days`): nothing was written */
  | { status: "invalid"; plan: ArchivePlan }
  | { status: "done"; archiveFolder: string; moved: string[]; created: string[] }
  | {
      status: "failed";
      archiveFolder: string;
      /** Notes already in the archive folder, by their old path */
      moved: string[];
      /** Day notes already created, by path */
      created: string[];
      /** The note (or folder) the failing step was about */
      failedAt: string;
      error: string;
    };

export const DEFAULT_ARCHIVE_NAME_PATTERN = "{date}";

/**
 * The one module that archives a program: `plan` reads, `apply` writes.
 * Later steps (backfill of old sets, index notes) join the same plan.
 */
export class ProgramArchive {
  constructor(private readonly deps: ProgramArchiveDeps) {}

  /** What archiving would do today; changes nothing */
  async plan(today: Date, options: PlanOptions = {}): Promise<ArchivePlan> {
    const { app, settings } = this.deps;
    const sourceFolder = PathUtils.vaultPath(settings.currentProgramFolder);
    const archiveName = archiveNameFor(settings.programArchiveNamePattern, today, options.archiveName);
    const writeIndex = options.writeIndex ?? settings.writeProgramIndex;
    const base = {
      sourceFolder,
      archiveName,
      archiveFolder: "",
      notes: [],
      skipped: [],
      writeIndex,
      indexNotes: [],
      legacySets: 0,
      days: [],
    };

    if (!sourceFolder) return withToken({ ...base, problem: "noCurrentFolder" });
    const found = app.vault.getAbstractFileByPath(sourceFolder);
    const folder = found instanceof TFolder ? found : null;
    // A first program: the folder is created with the new plan's days
    if (!folder && !options.days?.length) {
      return withToken({ ...base, problem: "currentFolderMissing" });
    }

    const archiveFolder = this.freeFolder(
      PathUtils.join(PathUtils.vaultPath(settings.programArchiveFolder), archiveName),
    );
    const log = await this.deps.readLog();
    const history = new TrainingHistory(log);
    const notes: ArchivedNote[] = [];
    const skipped: SkippedEntry[] = [];
    const exercisesOf = new Map<string, string[]>();

    for (const child of [...(folder?.children ?? [])].sort(byPath)) {
      if (child instanceof TFolder) {
        skipped.push({ path: child.path, reason: "subfolder" });
      } else if (!(child instanceof TFile) || child.extension !== "md") {
        skipped.push({ path: child.path, reason: "notMarkdown" });
      } else {
        const content = await app.vault.cachedRead(child);
        if (readWorkoutNote(content).blocks.length === 0) {
          skipped.push({ path: child.path, reason: "noBlocks" });
          continue;
        }
        const name = PathUtils.noteName(child.path);
        const id = idOf(app.metadataCache.getFileCache(child)?.frontmatter);
        const exercises = noteExercises(content, this.deps.exercises);
        exercisesOf.set(child.path, exercises);
        notes.push({
          path: child.path,
          name,
          id,
          destination: PathUtils.join(archiveFolder, child.name),
          sessions: history.sessions({ workout: noteWorkout(name, id) }).length,
          exercises: exercises.length,
        });
      }
    }

    const currentIndex = writeIndex ? noteSetting(settings.programIndexNote) : "";
    const days = checkDays(
      options.days ?? [],
      sourceFolder,
      stayingPaths(skipped, currentIndex),
      this.blockContext(),
    );
    const indexNotes = writeIndex
      ? this.indexNotes(archiveName, archiveFolder, notes, exercisesOf, days)
      : [];
    const legacySets = log.filter((set) =>
      notes.some((note) => isLegacySetOf(set, note.name)),
    ).length;
    return withToken({ ...base, archiveFolder, notes, skipped, indexNotes, legacySets, days });
  }

  /**
   * Archives as `plan` said: refuses a plan that no longer matches the vault
   * (nothing changes), otherwise gives each note an id, gives the sets with
   * no id of each note's workout that id (backup of the log first, one
   * rewrite), creates the archive folder and moves the notes with the file
   * manager, so links keep working.
   * Stops at the first failing step and says which notes already moved.
   */
  async apply(plan: ArchivePlan, today: Date = new Date()): Promise<ArchiveResult> {
    const current = await this.plan(today, {
      archiveName: plan.archiveName,
      writeIndex: plan.writeIndex,
      days: plan.days.map(({ name, blocks }) => ({ name, blocks })),
    });
    if (current.token !== plan.token) return { status: "stale", plan: current };
    if (daysHaveErrors(current.days)) return { status: "invalid", plan: current };
    if (current.problem || (current.notes.length === 0 && current.days.length === 0)) {
      return { status: "nothing", plan: current };
    }

    const { app } = this.deps;
    const { archiveFolder } = current;
    const moved: string[] = [];
    const created: string[] = [];
    const failed = (failedAt: string, error: unknown): ArchiveResult => ({
      status: "failed",
      archiveFolder,
      moved,
      created,
      failedAt,
      error: ErrorUtils.getErrorMessage(error),
    });

    const assignments: WorkoutIdAssignment[] = [];
    for (const note of current.notes) {
      try {
        const workoutId = note.id ?? (await workoutNoteId(app as App, note.path, note.name));
        if (workoutId) assignments.push({ workout: note.name, workoutId });
      } catch (error) {
        return failed(note.path, error);
      }
    }

    if (current.legacySets > 0) {
      try {
        await this.deps.assignWorkoutIds(assignments);
      } catch (error) {
        return failed(this.deps.settings.csvLogFilePath, error);
      }
    }

    if (current.notes.length > 0) {
      try {
        await PathUtils.ensureFolder(app, archiveFolder);
      } catch (error) {
        return failed(archiveFolder, error);
      }
    }

    for (const note of current.notes) {
      try {
        const file = app.vault.getAbstractFileByPath(note.path);
        if (!(file instanceof TFile)) throw new Error(t("programs.messages.noteMissing", { path: note.path }));
        await app.fileManager.renameFile(file, note.destination);
      } catch (error) {
        return failed(note.path, error);
      }
      moved.push(note.path);
    }

    if (current.days.length > 0) {
      try {
        await PathUtils.ensureFolder(app, current.sourceFolder);
      } catch (error) {
        return failed(current.sourceFolder, error);
      }
    }

    const newId = this.deps.newId ?? (() => generateCodeBlockId());
    for (const day of current.days) {
      try {
        // vault.create never replaces a note: a file already at the path fails
        await app.vault.create(day.path, dayNoteText(day, newId));
      } catch (error) {
        return failed(day.path, error);
      }
      created.push(day.path);
    }

    for (const index of current.indexNotes) {
      try {
        await writeIndexNote(app, index);
      } catch (error) {
        return failed(index.path, error);
      }
    }

    return { status: "done", archiveFolder, moved, created };
  }

  /**
   * The new plan's days checked against what an archive plan leaves in the
   * current-program folder, as `plan` checks them (names, blocks, warnings):
   * for a form that checks days as they are edited, before asking for a new plan
   */
  checkDays(
    plan: Pick<ArchivePlan, "sourceFolder" | "skipped" | "indexNotes">,
    days: PlanDay[],
  ): PlannedDay[] {
    const currentIndex = plan.indexNotes.find((index) => index.kind === "current")?.path;
    return checkDays(
      days,
      plan.sourceFolder,
      stayingPaths(plan.skipped, currentIndex),
      this.blockContext(),
    );
  }

  /** What the days' blocks are checked against: the exercise pages and the timer presets */
  private blockContext(): BlockContext {
    return {
      exercises: this.deps.exercises,
      presets: timerPresets(this.deps.settings),
    };
  }

  /** `path`, or `path (2)`, `path (3)` … : the first that nothing holds */
  private freeFolder(path: string): string {
    const taken = (p: string) => this.deps.app.vault.getAbstractFileByPath(p) !== null;
    if (!taken(path)) return path;
    let n = 2;
    while (taken(`${path} (${n})`)) n++;
    return `${path} (${n})`;
  }

  /**
   * The archive folder's index (named after the folder, beside no archived
   * note's name; none when no note moves) and the current index note, when
   * one is set. The current index lists the workout notes in the
   * current-program folder afterwards: the new plan's days, since every
   * archived note moves.
   */
  private indexNotes(
    archiveName: string,
    archiveFolder: string,
    notes: ArchivedNote[],
    exercisesOf: Map<string, string[]>,
    days: PlannedDay[],
  ): IndexNote[] {
    const index: IndexNote[] = [];
    if (notes.length > 0) {
      index.push(this.archiveIndex(archiveName, archiveFolder, notes, exercisesOf));
    }
    const currentPath = noteSetting(this.deps.settings.programIndexNote);
    if (currentPath) {
      const listed = days.map((day) => ({
        path: day.path,
        name: day.name,
        exercises: dayExercises(day.blocks),
      }));
      index.push({ kind: "current", path: currentPath, text: currentIndexText(listed) });
    }
    return index;
  }

  private archiveIndex(
    archiveName: string,
    archiveFolder: string,
    notes: ArchivedNote[],
    exercisesOf: Map<string, string[]>,
  ): IndexNote {
    const taken = new Set(notes.map((note) => StringUtils.normalize(note.destination)));
    const folderName = PathUtils.noteName(archiveFolder);
    let path = PathUtils.join(archiveFolder, `${folderName}.md`);
    for (let n = 2; taken.has(StringUtils.normalize(path)); n++) {
      path = PathUtils.join(archiveFolder, `${folderName} (${n}).md`);
    }
    const archived = notes.map((note) => ({
      path: note.destination,
      name: note.name,
      exercises: exercisesOf.get(note.path) ?? [],
    }));
    return { kind: "archive", path, text: archiveIndexText(archiveName, archived) };
  }
}

/**
 * The archive folder's name: the one typed in the preview, else the
 * pattern's for today (`{date}` is the local date, YYYY-MM-DD), as one
 * folder name (`PathUtils.fileName`: a "/" never nests folders); the date
 * when nothing is left.
 */
export function archiveNameFor(
  pattern: string | undefined,
  today: Date,
  typed?: string,
): string {
  const patterned = (pattern?.trim() || DEFAULT_ARCHIVE_NAME_PATTERN)
    .split("{date}")
    .join(localDay(today));
  return (
    PathUtils.fileName(typed ?? "") || PathUtils.fileName(patterned) || localDay(today)
  );
}

/** What is still in the folder when the day notes are created: notes left in place, the current index */
function stayingPaths(skipped: SkippedEntry[], currentIndex: string | undefined): string[] {
  const paths = skipped.map((entry) => entry.path);
  if (currentIndex) paths.push(currentIndex);
  return paths;
}

/** A note setting as a vault path ending in `.md` ("" = none) */
export function noteSetting(value: string | undefined): string {
  const path = PathUtils.vaultPath(value);
  if (!path) return "";
  return /\.md$/i.test(path) ? path : `${path}.md`;
}

/**
 * Writes an index note: a new one in the archive folder never replaces a
 * note there (create fails instead); the current index note is rewritten,
 * or created with its folders
 */
async function writeIndexNote(app: Pick<App, "vault">, index: IndexNote): Promise<void> {
  const existing = app.vault.getAbstractFileByPath(index.path);
  if (index.kind === "current" && existing instanceof TFile) {
    await app.vault.process(existing, () => index.text);
    return;
  }
  await PathUtils.ensureParentFolder(app, index.path);
  await app.vault.create(index.path, index.text);
}

function byPath(a: { path: string }, b: { path: string }): number {
  return a.path.localeCompare(b.path);
}

function withToken(plan: Omit<ArchivePlan, "token">): ArchivePlan {
  return { ...plan, token: tokenOf(plan) };
}

/** A short fingerprint of the plan (FNV-1a over its JSON): equal plans, equal tokens */
function tokenOf(plan: Omit<ArchivePlan, "token">): string {
  const text = JSON.stringify(plan);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, "0");
}

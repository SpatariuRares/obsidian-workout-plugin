// "Start new program": the workout notes of the current-program folder move
// into a new archive folder (spec #146).
import { normalizePath, TFile, TFolder, type App } from "obsidian";
import type { WorkoutChartsSettings, WorkoutLogData } from "@app/types/WorkoutLogData";
import type { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { readWorkoutNote } from "@app/services/notes/WorkoutNote";
import { idOf, workoutNoteId } from "@app/services/notes/WorkoutNoteId";
import { isLegacySetOf, localDay, TrainingHistory } from "@app/services/history/TrainingHistory";
import type { WorkoutIdAssignment } from "@app/services/data/WorkoutLogFile";
import {
  archiveIndexText,
  currentIndexText,
  noteExercises,
} from "@app/services/programs/ProgramIndex";
import { PathUtils } from "@app/utils/PathUtils";
import { StringUtils } from "@app/utils/StringUtils";
import { ErrorUtils } from "@app/utils/ErrorUtils";

export type ProgramSettings = Pick<
  WorkoutChartsSettings,
  | "currentProgramFolder"
  | "programArchiveFolder"
  | "programArchiveNamePattern"
  | "programIndexNote"
  | "writeProgramIndex"
  | "csvLogFilePath"
>;

/** What the archive reads: the vault, the settings, the log and the exercise pages */
export interface ProgramArchiveDeps {
  app: Pick<App, "vault" | "fileManager" | "metadataCache">;
  settings: ProgramSettings;
  readLog(): Promise<WorkoutLogData[]>;
  /** Backs up the log and gives sets with no workout id their note's (`WorkoutLogFile.assignWorkoutIds`) */
  assignWorkoutIds(assignments: WorkoutIdAssignment[]): Promise<number>;
  /** Exercise names count once per page (an alias is its page); without it, as written */
  exercises?: Pick<ExerciseLibrary, "canonicalName">;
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

/** Why there is nothing to archive at all */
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
  token: string;
}

export interface PlanOptions {
  /** The archive folder's name in place of the pattern's ("Hypertrophy block A") */
  archiveName?: string;
  /** Write the index notes or not, in place of the setting */
  writeIndex?: boolean;
}

/** What `apply` did */
export type ArchiveResult =
  | { status: "stale"; plan: ArchivePlan }
  | { status: "nothing"; plan: ArchivePlan }
  | { status: "done"; archiveFolder: string; moved: string[] }
  | {
      status: "failed";
      archiveFolder: string;
      /** Notes already in the archive folder, by their old path */
      moved: string[];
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
    const sourceFolder = folderSetting(settings.currentProgramFolder);
    const archiveName =
      options.archiveName?.trim() || archiveNameFor(settings.programArchiveNamePattern, today);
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
    };

    if (!sourceFolder) return withToken({ ...base, problem: "noCurrentFolder" });
    const folder = app.vault.getAbstractFileByPath(sourceFolder);
    if (!(folder instanceof TFolder)) {
      return withToken({ ...base, problem: "currentFolderMissing" });
    }

    const archiveFolder = this.freeFolder(
      joinPath(folderSetting(settings.programArchiveFolder), archiveName),
    );
    const log = await this.deps.readLog();
    const history = new TrainingHistory(log);
    const notes: ArchivedNote[] = [];
    const skipped: SkippedEntry[] = [];
    const exercisesOf = new Map<string, string[]>();

    for (const child of [...folder.children].sort(byPath)) {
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
          destination: joinPath(archiveFolder, child.name),
          sessions: history.sessions({ workout: id ? { workout: name, workoutId: id } : name })
            .length,
          exercises: exercises.length,
        });
      }
    }

    const indexNotes = writeIndex
      ? this.indexNotes(archiveName, archiveFolder, notes, exercisesOf)
      : [];
    const legacySets = log.filter((set) =>
      notes.some((note) => isLegacySetOf(set, note.name)),
    ).length;
    return withToken({ ...base, archiveFolder, notes, skipped, indexNotes, legacySets });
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
    });
    if (current.token !== plan.token) return { status: "stale", plan: current };
    if (current.problem || current.notes.length === 0) {
      return { status: "nothing", plan: current };
    }

    const { app } = this.deps;
    const { archiveFolder } = current;
    const moved: string[] = [];
    const failed = (failedAt: string, error: unknown): ArchiveResult => ({
      status: "failed",
      archiveFolder,
      moved,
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

    try {
      await createFolders(app, archiveFolder);
    } catch (error) {
      return failed(archiveFolder, error);
    }

    for (const note of current.notes) {
      try {
        const file = app.vault.getAbstractFileByPath(note.path);
        if (!(file instanceof TFile)) throw new Error(`No note at ${note.path}`);
        await app.fileManager.renameFile(file, note.destination);
      } catch (error) {
        return failed(note.path, error);
      }
      moved.push(note.path);
    }

    for (const index of current.indexNotes) {
      try {
        await writeIndexNote(app, index);
      } catch (error) {
        return failed(index.path, error);
      }
    }

    return { status: "done", archiveFolder, moved };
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
   * note's name) and the current index note, when one is set. The current
   * index lists the workout notes left in the current-program folder: none,
   * since they all move.
   */
  private indexNotes(
    archiveName: string,
    archiveFolder: string,
    notes: ArchivedNote[],
    exercisesOf: Map<string, string[]>,
  ): IndexNote[] {
    const taken = new Set(notes.map((note) => StringUtils.normalize(note.destination)));
    const folderName = PathUtils.noteName(archiveFolder);
    let path = joinPath(archiveFolder, `${folderName}.md`);
    for (let n = 2; taken.has(StringUtils.normalize(path)); n++) {
      path = joinPath(archiveFolder, `${folderName} (${n}).md`);
    }
    const archived = notes.map((note) => ({
      path: note.destination,
      name: note.name,
      exercises: exercisesOf.get(note.path) ?? [],
    }));
    const index: IndexNote[] = [
      { kind: "archive", path, text: archiveIndexText(archiveName, archived) },
    ];
    const currentPath = noteSetting(this.deps.settings.programIndexNote);
    if (currentPath) {
      index.push({ kind: "current", path: currentPath, text: currentIndexText([]) });
    }
    return index;
  }
}

/** The pattern's name for today: `{date}` is the local date, YYYY-MM-DD */
export function archiveNameFor(pattern: string | undefined, today: Date): string {
  const name = (pattern?.trim() || DEFAULT_ARCHIVE_NAME_PATTERN)
    .split("{date}")
    .join(localDay(today))
    .trim();
  return name || localDay(today);
}

/** A folder setting as a vault path: trimmed, normalized, no slash at either end ("" = none) */
export function folderSetting(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  return normalizePath(trimmed).replace(/^\/+|\/+$/g, "");
}

/** A note setting as a vault path ending in `.md` ("" = none) */
export function noteSetting(value: string | undefined): string {
  const path = folderSetting(value);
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
  const folder = PathUtils.getFolderPath(index.path);
  if (folder) await createFolders(app, folder);
  await app.vault.create(index.path, index.text);
}

function joinPath(folder: string, name: string): string {
  return normalizePath(folder ? `${folder}/${name}` : name);
}

function byPath(a: { path: string }, b: { path: string }): number {
  return a.path.localeCompare(b.path);
}

/** Creates the folder and the folders above it that don't exist yet */
async function createFolders(app: Pick<App, "vault">, path: string): Promise<void> {
  const parts = path.split("/");
  for (let i = 1; i <= parts.length; i++) {
    await PathUtils.ensureFolder(app as App, parts.slice(0, i).join("/"));
  }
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

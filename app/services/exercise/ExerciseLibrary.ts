import { normalizePath, TFile, TFolder } from "obsidian";
import type { App, EventRef } from "obsidian";
import type { WorkoutChartsSettings } from "@app/types/WorkoutLogData";
import { StringUtils } from "@app/utils/StringUtils";
import { ParameterUtils } from "@app/utils/parameter/ParameterUtils";
import type { ParameterDefinition } from "@app/types/ExerciseTypes";

/** Frontmatter keys that name an exercise page, besides its file name */
const NAME_KEYS = ["exercise_name", "nome_esercizio"] as const;

/** An exercise page and what its frontmatter says. See CONTEXT.md. */
export interface ExercisePage {
  file: TFile;
  /** File name first, then `exercise_name` / `nome_esercizio` when set, then `aliases` */
  names: string[];
  /** Type id as written (`exercise_type`, then `type`); undefined if absent */
  type?: string;
  /** Tags without "#", from a YAML list or a comma separated string */
  tags: string[];
  /** Valid `parameters` the page declares beyond its type's */
  parameters: ParameterDefinition[];
}

/** A name two or more pages claim, none of them by file name. See CONTEXT.md. */
export interface NameConflict {
  /** The name as the first page writes it */
  name: string;
  /** The pages claiming it, by path */
  pages: ExercisePage[];
}

type LibraryApp = {
  vault: Pick<App["vault"], "getFolderByPath" | "on">;
  metadataCache: Pick<App["metadataCache"], "getFileCache" | "on">;
};

interface Index {
  folder: string;
  pages: ExercisePage[];
  /** Normalized name → pages answering to it, best match first */
  byName: Map<string, ExercisePage[]>;
}

/**
 * The exercise pages in the exercise folder (and its subfolders), found by
 * exercise name: file name, `exercise_name`, `nome_esercizio` or one of its
 * `aliases`, ignoring case and spacing, never partially. Reads frontmatter from Obsidian's
 * metadata cache and stays current once `watch` is called.
 */
export class ExerciseLibrary {
  private index: Index | null = null;

  constructor(
    private readonly app: LibraryApp,
    private readonly settings: Pick<WorkoutChartsSettings, "exerciseFolderPath">,
  ) {}

  /** Keeps the library current; pass each ref to `plugin.registerEvent` */
  watch(register: (ref: EventRef) => void): void {
    const stale = () => {
      this.index = null;
    };
    register(this.app.vault.on("create", stale));
    register(this.app.vault.on("delete", stale));
    register(this.app.vault.on("rename", stale));
    register(this.app.metadataCache.on("changed", stale));
  }

  /** Every exercise page, by path */
  pages(): ExercisePage[] {
    return this.current().pages;
  }

  /**
   * The page for an exercise name; on a tie the file name wins, then the
   * first path. A name two pages claim without either's file name settling
   * it (see `conflicts`) finds no page.
   */
  find(name: string): ExercisePage | undefined {
    const key = StringUtils.normalize(name);
    const pages = this.current().byName.get(key);
    return pages && !isConflict(key, pages) ? pages[0] : undefined;
  }

  /**
   * Names (file name aside) that two or more pages claim with no page's file
   * name settling them, by name; such a name finds no page
   */
  conflicts(): NameConflict[] {
    const conflicts: NameConflict[] = [];
    for (const [key, pages] of this.current().byName) {
      const conflict = conflictOf(key, pages);
      if (conflict) conflicts.push(conflict);
    }
    return conflicts.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * The conflict a name is part of (see `conflicts`), ignoring case and
   * spacing; undefined when one page (or none) answers to it
   */
  conflictFor(name: string): NameConflict | undefined {
    const key = StringUtils.normalize(name);
    const pages = this.current().byName.get(key);
    return pages && conflictOf(key, pages);
  }

  /**
   * The name to log a set under: the page's file name when the name (or an
   * alias) finds a page, otherwise the name as typed
   */
  canonicalName(name: string): string {
    return this.find(name)?.file.basename ?? name;
  }

  /** Other pages that answer to one of this page's names */
  pagesSharingAName(page: ExercisePage): ExercisePage[] {
    const { byName } = this.current();
    const others = new Set<ExercisePage>();
    for (const name of page.names) {
      for (const other of byName.get(StringUtils.normalize(name)) ?? []) {
        if (other !== page) others.add(other);
      }
    }
    return Array.from(others).sort(byPath);
  }

  private current(): Index {
    const folder = normalizeFolder(this.settings.exerciseFolderPath);
    if (!this.index || this.index.folder !== folder) {
      this.index = this.build(folder);
    }
    return this.index;
  }

  private build(folder: string): Index {
    const root = folder ? this.app.vault.getFolderByPath(folder) : null;
    const pages = (root ? notesIn(root) : [])
      .map((file) => this.readPage(file))
      .sort(byPath);

    const byName = new Map<string, { page: ExercisePage; byFileName: boolean }[]>();
    for (const page of pages) {
      page.names.forEach((name, i) => {
        const key = StringUtils.normalize(name);
        const entries = byName.get(key) ?? [];
        if (!entries.some((e) => e.page === page)) {
          entries.push({ page, byFileName: i === 0 });
        }
        byName.set(key, entries);
      });
    }

    const ranked = new Map<string, ExercisePage[]>();
    for (const [key, entries] of byName) {
      // Pages are already by path; a stable sort keeps that order on ties
      entries.sort((a, b) => Number(b.byFileName) - Number(a.byFileName));
      ranked.set(key, entries.map((e) => e.page));
    }
    return { folder, pages, byName: ranked };
  }

  private readPage(file: TFile): ExercisePage {
    const frontmatter: Record<string, unknown> =
      this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const names = [file.basename];
    const candidates = [
      ...NAME_KEYS.map((key) => text(frontmatter[key])),
      ...aliasList(frontmatter.aliases),
    ];
    for (const value of candidates) {
      const known = names.map((n) => StringUtils.normalize(n));
      if (value && !known.includes(StringUtils.normalize(value))) {
        names.push(value);
      }
    }
    return {
      file,
      names,
      type: text(frontmatter.exercise_type) ?? text(frontmatter.type),
      tags: tagList(frontmatter.tags),
      parameters: parseParameters(frontmatter.parameters),
    };
  }
}

/**
 * Parameters from a `parameters:` YAML list. Entries without a valid key
 * (missing, reserved, malformed) are skipped.
 *
 * @example
 * ```yaml
 * parameters:
 *   - key: incline
 *     label: Incline
 *     type: number
 *     unit: "%"
 * ```
 */
function parseParameters(raw: unknown): ParameterDefinition[] {
  if (!Array.isArray(raw)) return [];
  const parameters: ParameterDefinition[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const key = text(entry.key);
    if (!key) continue;

    const parameter: ParameterDefinition = {
      key,
      label: text(entry.label) ?? key,
      type:
        entry.type === "string" || entry.type === "boolean"
          ? entry.type
          : "number",
      required: entry.required === true,
    };
    if (!ParameterUtils.validateParam(parameter).isValid) continue;

    const unit = text(entry.unit);
    if (unit) parameter.unit = unit;
    if (entry.default !== undefined) {
      parameter.default = entry.default as number | string | boolean;
    }
    if (typeof entry.min === "number") parameter.min = entry.min;
    if (typeof entry.max === "number") parameter.max = entry.max;
    parameters.push(parameter);
  }
  return parameters;
}

/**
 * A frontmatter `tags` value as a list: a YAML list, one tag, or a comma or
 * space separated string ("chest, back", "[chest, back]"); "#" is dropped.
 */
function tagList(raw: unknown): string[] {
  const items: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.replace(/^\[|\]$/g, "").split(/[,\s]+/)
      : [];
  return items
    .map((tag) => String(tag).trim().replace(/^#/, ""))
    .filter((tag) => tag.length > 0);
}

/**
 * Obsidian's `aliases` frontmatter as a list: a YAML list or one string.
 * Empty and non-string entries are skipped.
 */
export function aliasList(raw: unknown): string[] {
  const items: unknown[] = Array.isArray(raw) ? raw : [raw];
  return items
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Markdown notes in a folder and its subfolders, without listing the rest of the vault */
function notesIn(folder: TFolder): TFile[] {
  const notes: TFile[] = [];
  for (const child of folder.children) {
    if (child instanceof TFolder) notes.push(...notesIn(child));
    else if (child instanceof TFile && child.extension === "md") notes.push(child);
  }
  return notes;
}

function normalizeFolder(folder: string | undefined): string {
  const trimmed = (folder ?? "").trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? normalizePath(trimmed) : "";
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const s = String(value).trim();
  return s || undefined;
}

/**
 * Whether the pages answering to a name (best match first) clash: more than
 * one, and the best does not answer to it by its file name
 */
function isConflict(key: string, pages: ExercisePage[]): boolean {
  return (
    pages.length > 1 && StringUtils.normalize(pages[0].file.basename) !== key
  );
}

/** The conflict over a name, named as the first page writes it */
function conflictOf(key: string, pages: ExercisePage[]): NameConflict | undefined {
  if (!isConflict(key, pages)) return undefined;
  const name = pages[0].names.find((n) => StringUtils.normalize(n) === key) ?? key;
  return { name, pages };
}

function byPath(a: ExercisePage, b: ExercisePage): number {
  return a.file.path.localeCompare(b.file.path);
}

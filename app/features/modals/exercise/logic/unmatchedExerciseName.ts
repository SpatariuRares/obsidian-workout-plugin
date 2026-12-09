import type { App, TFile } from "obsidian";
import type {
  ExerciseLibrary,
  ExercisePage,
  NameConflict,
} from "@app/services/exercise/ExerciseLibrary";
import { StringUtils } from "@app/utils/StringUtils";

/** How many similar pages the unmatched-name prompt suggests */
const SUGGESTIONS = 5;

/** What the unmatched-name rules ask of the exercise pages */
export type NameLookup = Pick<ExerciseLibrary, "find" | "conflictFor">;

/**
 * Whether a typed exercise name finds no page: none of the exercise pages
 * answers to it by file name, frontmatter name or alias. An empty name is
 * never unmatched (the form asks for a name first), nor is a name two pages
 * claim (a conflict, see `ExerciseLibrary.conflicts`).
 */
export function isUnmatchedName(library: NameLookup, name: string): boolean {
  return (
    name.trim() !== "" &&
    library.find(name) === undefined &&
    library.conflictFor(name) === undefined
  );
}

/** A name sets are logged under that finds no exercise page */
export interface OrphanLogName {
  /** The name as first written in the log */
  name: string;
  /** How many sets are logged under it (ignoring case and spacing) */
  sets: number;
}

/**
 * The exercise names in the log that no page answers to (by file name,
 * frontmatter name or alias), each once with its number of sets, by name
 */
export function orphanLogNames(
  library: NameLookup,
  logNames: string[],
): OrphanLogName[] {
  const byKey = new Map<string, OrphanLogName>();
  for (const raw of logNames) {
    const key = StringUtils.normalize(raw);
    const known = byKey.get(key);
    if (known) {
      known.sets++;
    } else if (isUnmatchedName(library, raw)) {
      byKey.set(key, { name: raw.trim(), sets: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The exercise pages with a name close to the typed one (a few edits away,
 * more for a longer name), closest first, each page once
 */
export function similarPages(
  library: Pick<ExerciseLibrary, "pages">,
  name: string,
  max: number = SUGGESTIONS,
): ExercisePage[] {
  const needle = name.trim();
  const distance = Math.max(2, Math.ceil(needle.length * 0.4));
  return library
    .pages()
    .map((page) => {
      const [closest] = StringUtils.findSimilar(needle, page.names, { max: distance });
      return { page, closest };
    })
    .filter(({ closest }) => closest !== undefined)
    .sort(
      (a, b) =>
        a.closest.distance - b.closest.distance ||
        a.page.file.basename.localeCompare(b.page.file.basename),
    )
    .slice(0, max)
    .map(({ page }) => page);
}

/** What the user picked for a name that finds no page */
export type UnmatchedChoice =
  | { action: "alias"; page: ExercisePage }
  | { action: "create" }
  | { action: "keep" };

export interface ResolveTypedExerciseOptions {
  app: Pick<App, "fileManager">;
  library: NameLookup;
  /** The beta is on: otherwise the name is always logged as typed */
  enabled: boolean;
  /** The name the form opened with (a block's exercise): never asked about */
  openedWith?: string;
  /** Asks what to do with the name; null when the user cancels */
  ask: (name: string) => Promise<UnmatchedChoice | null>;
  /** Opens the new exercise page form with the name filled in */
  createPage: (name: string) => void;
  /** Tells the user the name is claimed by two or more pages (always, beta or not) */
  onConflict: (conflict: NameConflict) => void;
}

/**
 * The name to log a set under when the user typed `name`. A name two pages
 * claim is reported (`onConflict`) and logged as typed. A name that finds
 * a page, or the one the form opened with, is logged as is; otherwise the
 * user picks: add it as an alias of a page (logged under that page's name),
 * create a page for it, or keep it as typed. Null when the user cancels, so
 * nothing is saved.
 */
export async function resolveTypedExercise(
  name: string,
  options: ResolveTypedExerciseOptions,
): Promise<string | null> {
  const { library, openedWith } = options;
  const conflict = library.conflictFor(name);
  if (conflict) {
    options.onConflict(conflict);
    return name;
  }
  if (!options.enabled || !isUnmatchedName(library, name)) return name;
  if (
    openedWith !== undefined &&
    StringUtils.normalize(openedWith) === StringUtils.normalize(name)
  ) {
    return name;
  }

  const choice = await options.ask(name);
  if (!choice) return null;
  switch (choice.action) {
    case "alias":
      await addAliasToPage(options.app, choice.page.file, name);
      return choice.page.file.basename;
    case "create":
      options.createPage(name);
      return name;
    case "keep":
      return name;
  }
}

/**
 * Adds `alias` to the page's `aliases` frontmatter, keeping the aliases it
 * has (a single string becomes a list). Nothing changes when the page
 * already has that alias, ignoring case and spacing.
 */
export async function addAliasToPage(
  app: Pick<App, "fileManager">,
  file: TFile,
  alias: string,
): Promise<void> {
  const name = alias.trim();
  await app.fileManager.processFrontMatter(
    file,
    (frontmatter: Record<string, unknown>) => {
      const raw: unknown = frontmatter.aliases;
      const current: unknown[] =
        raw === undefined || raw === null ? [] : Array.isArray(raw) ? raw : [raw];
      const known = current
        .filter((item): item is string => typeof item === "string")
        .map((item) => StringUtils.normalize(item));
      if (known.includes(StringUtils.normalize(name))) return;
      frontmatter.aliases = [...current, name];
    },
  );
}

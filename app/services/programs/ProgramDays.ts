// The days of the new plan "Start new program" creates (spec #153): their
// names checked against the current-program folder, their blocks checked
// against their schemas and the exercise pages, and each day note's text.
import { stringifyYaml } from "obsidian";
import type { CodeBlockSchema } from "@app/services/codeblocks/CodeBlockSchema";
import type { ExerciseLibrary } from "@app/services/exercise/ExerciseLibrary";
import { isUnmatchedName } from "@app/features/modals/exercise/logic/unmatchedExerciseName";
import { sessionBlock } from "@app/features/session/sessionBlock";
import {
  blockExercises,
  canonicalExercises,
  setsBlock,
  type EmbeddedSetsParams,
} from "@app/features/tables/setsBlock";
import { chartBlock } from "@app/features/charts/chartBlock";
import type { EmbeddedChartParams } from "@app/features/charts/types";
import { timerBlock } from "@app/features/timer/timerBlock";
import type { EmbeddedTimerParams } from "@app/features/timer/types";
import { PathUtils } from "@app/utils/PathUtils";

/** A block of a new day, in note order. Parameters never carry an `id` */
export type DayBlock =
  | { type: "workout-sets"; params: EmbeddedSetsParams }
  | { type: "workout-chart"; params: EmbeddedChartParams }
  | { type: "workout-timer"; params: EmbeddedTimerParams }
  | { type: "workout-session" };

/** A day of the new plan as the wizard (or an agent) gives it */
export interface PlanDay {
  /** The note's name, exactly as typed (never given a suffix) */
  name: string;
  blocks: DayBlock[];
}

/**
 * Why a day's note cannot be created: no name, a name no file can hold, the
 * name of an earlier day (whatever the case) or of a note that stays in the
 * current-program folder
 */
export type DayError = "emptyName" | "invalidName" | "duplicateName" | "nameTaken";

/**
 * Something to check in a block that never stops the plan: an exercise no
 * page answers to, a name two pages claim, a timer preset that no longer exists
 */
export type BlockWarning =
  | { kind: "noPage"; exercise: string }
  | { kind: "nameConflict"; exercise: string }
  | { kind: "missingPreset"; preset: string };

/** A block's problems: `errors` (its schema's messages) stop the plan, warnings don't */
export interface BlockProblems {
  errors: string[];
  warnings: BlockWarning[];
}

/** A day the plan creates, with its problems */
export interface PlannedDay extends PlanDay {
  /** The note `apply` creates, in the current-program folder */
  path: string;
  /** Any error and `apply` refuses the whole plan */
  errors: DayError[];
  /** One per block, in block order */
  problems: BlockProblems[];
}

/** What the blocks are checked against */
export interface BlockContext {
  /** Exercise names are written as their pages' names, and checked; unset = as given, unchecked */
  exercises?: Pick<ExerciseLibrary, "canonicalName" | "find" | "conflictFor">;
  /** The timer presets a block can name (`timerPresets(settings)`); unset = unchecked */
  presets?: Record<string, unknown>;
}

/**
 * The days checked against the folder: `staying` are the paths (any case)
 * that are still there when the day notes are created (notes left in place,
 * the current index note). Each block loses any `id` and names its
 * exercises by their pages' names.
 */
export function checkDays(
  days: PlanDay[],
  folder: string,
  staying: string[],
  context: BlockContext = {},
): PlannedDay[] {
  const taken = new Set(staying.map(pathKey));
  const seen = new Set<string>();
  return days.map((day) => {
    const name = day.name.trim();
    const path = PathUtils.join(folder, `${name}.md`);
    const errors: DayError[] = [];
    if (!name) errors.push("emptyName");
    else if (PathUtils.fileName(name) !== name) errors.push("invalidName");
    else {
      const key = pathKey(path);
      if (seen.has(key)) errors.push("duplicateName");
      else if (taken.has(key)) errors.push("nameTaken");
      seen.add(key);
    }
    const blocks = day.blocks.map((block) => normalizeBlock(block, context));
    const problems = blocks.map((block) => blockProblems(block, context));
    return { name, path, blocks, errors, problems };
  });
}

/** Whether any day (or any of its blocks) stops the plan */
export function daysHaveErrors(days: PlannedDay[]): boolean {
  return days.some(
    (day) => day.errors.length > 0 || day.problems.some((block) => block.errors.length > 0),
  );
}

/** The exercises a block names: every exercise of a sets block (superset included), a chart's */
export function dayBlockExercises(block: DayBlock): string[] {
  switch (block.type) {
    case "workout-sets":
      return blockExercises(block.params);
    case "workout-chart":
      return block.params.exercise ? [block.params.exercise] : [];
    default:
      return [];
  }
}

/** The section a sets block opens: its exercise, or "A + B" for a superset */
export function sectionName(params: EmbeddedSetsParams): string {
  return blockExercises(params).join(" + ");
}

/**
 * A day note's text: frontmatter with a new note `id`, then the day's
 * blocks in order, each written with its schema (with a new `id` when the
 * schema has one). A sets block opens a level-2 section named after its
 * exercise; other blocks stay in the section they fall in, or before the
 * first one.
 */
export function dayNoteText(day: PlanDay, newId: () => string): string {
  const yaml = stringifyYaml({ id: newId() });
  const parts: string[] = [];
  for (const block of day.blocks) {
    if (block.type === "workout-sets") {
      const heading = sectionName(block.params);
      if (heading) parts.push(`## ${heading}`);
    }
    parts.push(blockText(block, newId));
  }
  return `---\n${yaml}${yaml.endsWith("\n") ? "" : "\n"}---\n\n${parts.join("\n\n")}\n`;
}

function blockText(block: DayBlock, newId: () => string): string {
  switch (block.type) {
    case "workout-sets":
      return setsBlock.serialize({ ...block.params, id: newId() });
    case "workout-chart":
      return chartBlock.serialize({ ...block.params, id: newId() });
    case "workout-timer":
      return timerBlock.serialize({ ...block.params, id: newId() });
    case "workout-session":
      return sessionBlock.serialize({});
  }
}

/** The block without an `id`, its exercises under their pages' names */
function normalizeBlock(block: DayBlock, { exercises }: BlockContext): DayBlock {
  const pages = <P extends { exercise?: string; exercises?: string[] }>(params: P): P =>
    exercises ? canonicalExercises(params, exercises) : params;
  switch (block.type) {
    case "workout-sets":
      return { type: block.type, params: withoutId(pages(block.params)) };
    case "workout-chart":
      return { type: block.type, params: withoutId(pages(block.params)) };
    case "workout-timer":
      return { type: block.type, params: withoutId(block.params) };
    case "workout-session":
      return { type: block.type };
  }
}

function withoutId<P extends object>(params: P): P {
  const { id: _id, ...rest } = params as P & { id?: string };
  return rest as P;
}

function blockProblems(block: DayBlock, { exercises, presets }: BlockContext): BlockProblems {
  const warnings: BlockWarning[] = [];
  if (exercises) {
    for (const exercise of dayBlockExercises(block)) {
      if (exercises.conflictFor(exercise)) warnings.push({ kind: "nameConflict", exercise });
      else if (isUnmatchedName(exercises, exercise)) warnings.push({ kind: "noPage", exercise });
    }
  }
  if (block.type === "workout-timer" && presets) {
    const preset = block.params.preset;
    if (preset && !Object.prototype.hasOwnProperty.call(presets, preset)) {
      warnings.push({ kind: "missingPreset", preset });
    }
  }
  return { errors: paramErrors(block), warnings };
}

/** The messages of the block's schema for its parameters, as a note would read them */
function paramErrors(block: DayBlock): string[] {
  switch (block.type) {
    case "workout-sets":
      return schemaErrors(setsBlock, block.params);
    case "workout-chart":
      return schemaErrors(chartBlock, block.params);
    case "workout-timer":
      return schemaErrors(timerBlock, block.params);
    case "workout-session":
      return [];
  }
}

function schemaErrors<P>(schema: CodeBlockSchema<P, unknown>, params: P): string[] {
  const lines = schema.serialize(params).split("\n");
  return schema.parse(lines.slice(1, -1).join("\n")).errors;
}

/** Vault paths compare without case, as on macOS and Windows */
function pathKey(path: string): string {
  return path.toLowerCase();
}

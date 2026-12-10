// The days of the new plan "Start new program" creates (spec #153): their
// names checked against the current-program folder, and each day note's text.
import { stringifyYaml } from "obsidian";
import { sessionBlock } from "@app/features/session/sessionBlock";
import { PathUtils } from "@app/utils/PathUtils";

/** A block of a new day, in note order. Parameters never carry an `id` */
export type DayBlock = { type: "workout-session" };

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

/** A day the plan creates, with its problems */
export interface PlannedDay extends PlanDay {
  /** The note `apply` creates, in the current-program folder */
  path: string;
  /** Any error and `apply` refuses the whole plan */
  errors: DayError[];
}

/**
 * The days checked against the folder: `staying` are the paths (any case)
 * that are still there when the day notes are created (notes left in place,
 * the current index note)
 */
export function checkDays(
  days: PlanDay[],
  folder: string,
  staying: string[],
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
    return { name, path, blocks: day.blocks, errors };
  });
}

/** Whether any day stops the plan */
export function daysHaveErrors(days: PlannedDay[]): boolean {
  return days.some((day) => day.errors.length > 0);
}

/**
 * A day note's text: frontmatter with a new note `id`, then the day's
 * blocks in order, each written with its schema
 */
export function dayNoteText(day: PlanDay, newId: () => string): string {
  const yaml = stringifyYaml({ id: newId() });
  const blocks = day.blocks.map((block) => blockText(block));
  return `---\n${yaml}${yaml.endsWith("\n") ? "" : "\n"}---\n\n${blocks.join("\n\n")}\n`;
}

function blockText(block: DayBlock): string {
  switch (block.type) {
    case "workout-session":
      return sessionBlock.serialize({});
  }
}

/** Vault paths compare without case, as on macOS and Windows */
function pathKey(path: string): string {
  return path.toLowerCase();
}

import type { App } from "obsidian";
import { betaEnabled } from "@app/services/features/BetaFeatures";
import type { WorkoutChartsSettings } from "@app/types/WorkoutLogData";

/**
 * The program week a workout note says it is in: its `week` frontmatter
 * property, a whole number of 1 or more. Anything else is no week. The user
 * changes it by hand; nothing is computed or stored (see "Week" in CONTEXT.md).
 */
export function noteWeek(
  frontmatter: Record<string, unknown> | undefined,
): number | undefined {
  const raw = frontmatter?.week;
  const value =
    typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return typeof value === "number" && Number.isInteger(value) && value >= 1
    ? value
    : undefined;
}

/** The week to show on the blocks of the note at `path` (beta `weekLabel`) */
export function weekOfNote(
  app: { metadataCache: Pick<App["metadataCache"], "getCache"> },
  settings: Pick<WorkoutChartsSettings, "betaFeatures">,
  path: string,
): number | undefined {
  if (!betaEnabled(settings, "weekLabel")) return undefined;
  return noteWeek(app.metadataCache.getCache(path)?.frontmatter);
}

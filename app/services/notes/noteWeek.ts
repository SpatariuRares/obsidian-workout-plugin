import type { App, Component } from "obsidian";
import { t } from "@app/i18n";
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
    typeof raw === "string" && /^\s*\d+\s*$/.test(raw) ? Number(raw) : raw;
  return typeof value === "number" && Number.isInteger(value) && value >= 1
    ? value
    : undefined;
}

interface WeekContext {
  app: { metadataCache: Pick<App["metadataCache"], "getCache" | "on"> };
  settings?: Partial<Pick<WorkoutChartsSettings, "showProgramWeek">>;
}

/**
 * The week to show on the blocks of the note at `path`, unless the user
 * turned the setting `showProgramWeek` off (on by default)
 */
export function weekOfNote(
  {
    app,
    settings,
  }: {
    app: { metadataCache: Pick<App["metadataCache"], "getCache"> };
    settings?: WeekContext["settings"];
  },
  path: string,
): number | undefined {
  if (settings?.showProgramWeek === false) return undefined;
  return noteWeek(app.metadataCache.getCache(path)?.frontmatter);
}

/**
 * The "Week N" badge of one block's card: `badge()` when drawing the card,
 * `watch()` once to draw it again when the note's week changes.
 */
export class NoteWeekLabel {
  private drawn: number | undefined;

  constructor(
    private context: WeekContext,
    private path: string,
  ) {}

  /** The badge text for the card about to be drawn, or none */
  badge(): string | undefined {
    this.drawn = weekOfNote(this.context, this.path);
    return this.drawn === undefined
      ? undefined
      : t("common.programWeek", { week: this.drawn });
  }

  /** Calls `redraw` when the note's week is no longer the one drawn */
  watch(child: Component, redraw: () => void): void {
    child.registerEvent(
      this.context.app.metadataCache.on("changed", (file) => {
        if (file.path !== this.path) return;
        if (weekOfNote(this.context, this.path) === this.drawn) return;
        redraw();
      }),
    );
  }
}

import { sectionName, type DayBlock, type BlockWarning } from "@app/services/programs/ProgramDays";
import { isSupersetBlock } from "@app/features/tables/setsBlock";
import { TIMER_TYPE } from "@app/types/WorkoutConfigTypes";
import { FormatUtils } from "@app/utils/FormatUtils";
import { t } from "@app/i18n";

/** How a day block reads in the wizard: its kind, what it names, a short summary */
export interface BlockSummary {
  kind: string;
  /** The exercise ("A + B" for a superset), a chart's exercise, a timer's preset or type */
  title: string;
  /** e.g. "4 × 8 · 2m", "superset · 3 × 10" */
  detail: string;
}

const SEPARATOR = " · ";

export function blockSummary(block: DayBlock): BlockSummary {
  const kind = t(`programs.blocks.kinds.${block.type}`);
  switch (block.type) {
    case "workout-sets": {
      const { params } = block;
      const parts: string[] = [];
      if (isSupersetBlock(params)) parts.push(t("programs.blocks.superset"));
      if (params.sets !== undefined && params.targetReps !== undefined) {
        parts.push(t("programs.blocks.times", { count: params.sets, value: params.targetReps }));
      } else if (params.sets !== undefined) {
        parts.push(t("programs.blocks.sets", { count: params.sets }));
      }
      if (params.rest !== undefined) parts.push(FormatUtils.formatDuration(params.rest));
      return { kind, title: sectionName(params), detail: parts.join(SEPARATOR) };
    }
    case "workout-chart": {
      const { params } = block;
      const parts: string[] = [];
      if (params.type) parts.push(t(`charts.types.${params.type}`));
      if (params.dateRange !== undefined) {
        parts.push(t("programs.blocks.lastDays", { count: params.dateRange }));
      }
      return {
        kind,
        title: params.exercise ?? params.workout ?? "",
        detail: parts.join(SEPARATOR),
      };
    }
    case "workout-timer": {
      const { params } = block;
      const type = params.type ?? TIMER_TYPE.COUNTDOWN;
      const seconds = params.work ?? params.duration;
      let detail = "";
      if (type === TIMER_TYPE.INTERVAL && seconds !== undefined) {
        const value = FormatUtils.formatDuration(seconds);
        detail = t("programs.blocks.times", { count: params.rounds ?? 1, value });
      } else if (type === TIMER_TYPE.COUNTDOWN && seconds !== undefined) {
        detail = FormatUtils.formatDuration(seconds);
      }
      return { kind, title: params.preset ?? t(`timer.${type}`), detail };
    }
    case "workout-session":
    case "workout-duration":
      return { kind, title: "", detail: "" };
  }
}

/** A warning as the wizard says it */
export function warningText(warning: BlockWarning): string {
  switch (warning.kind) {
    case "noPage":
    case "nameConflict":
      return t(`programs.blocks.warnings.${warning.kind}`, { exercise: warning.exercise });
    case "missingPreset":
      return t("programs.blocks.warnings.missingPreset", { preset: warning.preset });
  }
}

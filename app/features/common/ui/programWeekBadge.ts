import { t } from "@app/i18n";
import type { TrainingHistory, WorkoutRef } from "@app/services/history/TrainingHistory";
import type { WorkoutChartsSettings } from "@app/types/WorkoutLogData";

/**
 * The "Week N" badge of a workout's sets and session cards, from the log
 * (TrainingHistory.programWeek); none once the user turned the setting
 * `showProgramWeek` off.
 */
export function programWeekBadge(
  settings: Partial<Pick<WorkoutChartsSettings, "showProgramWeek">>,
  history: TrainingHistory,
  workout: string | WorkoutRef,
  today: Date = new Date(),
): string | undefined {
  if (settings.showProgramWeek === false) return undefined;
  return t("common.programWeek", { week: history.programWeek(workout, today) });
}

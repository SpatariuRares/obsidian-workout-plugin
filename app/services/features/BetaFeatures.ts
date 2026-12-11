import type { WorkoutChartsSettings } from "@app/types/WorkoutLogData";

/**
 * Features still in beta. Each one is on, after a new install and after an
 * update alike, until the user turns it off in Settings → Beta features
 * (saved as `false`). See "Beta features" in CONTEXT.md.
 *
 * To add one: an id here, its `settings.beta.<id>` name and description in
 * en.json, and a `betaEnabled(settings, id)` check where it shows up (its
 * block, its command). To release it: remove the id and the checks.
 */
/**
 * The log form asks what to do with a typed name that finds no exercise page
 * (add it as an alias, create a page, keep it)
 */
export const UNMATCHED_EXERCISE_NAMES = "unmatchedExerciseNames";

/**
 * The "Start new program" command: archives the workout notes of the
 * current-program folder after a preview
 */
export const START_NEW_PROGRAM = "startNewProgram";

export const BETA_FEATURES = [UNMATCHED_EXERCISE_NAMES, START_NEW_PROGRAM] as const;

/** A listed beta id: a check can only name one of `BETA_FEATURES` */
export type BetaFeature = (typeof BETA_FEATURES)[number];

/** Whether the beta feature is on: always, unless the user turned it off */
export function betaEnabled(
  settings: Pick<WorkoutChartsSettings, "betaFeatures">,
  feature: BetaFeature,
): boolean {
  return settings.betaFeatures?.[feature] !== false;
}

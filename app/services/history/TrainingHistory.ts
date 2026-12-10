import {
  WorkoutProtocol,
  type WorkoutLogData,
} from "@app/types/WorkoutLogData";
import { protocolId } from "@app/services/protocols/ProtocolCatalog";
import { StringUtils } from "@app/utils/StringUtils";

/** Epley estimate in the row's normalized weight unit; only eligible 1–12 rep sets. */
export function estimatedOneRepMax(
  set: WorkoutLogData,
): number | undefined {
  if (
    !countsForRecord(set) ||
    !Number.isInteger(set.reps) ||
    set.reps < 1 ||
    set.reps > 12
  )
    return undefined;
  const estimate = set.weight * (1 + set.reps / 30);
  return Number.isFinite(estimate) ? estimate : undefined;
}

/** Session durations outside this window are logging gaps, not training. */
const MIN_SESSION_SECONDS = 5 * 60;
const MAX_SESSION_SECONDS = 5 * 60 * 60;

/**
 * The training day of a set: its calendar day in local time (YYYY-MM-DD).
 * A date-only value ("2024-01-15") stays on that day.
 */
export function trainingDay(date: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return date.split("T")[0];
  return localDay(d);
}

/** The local YYYY-MM-DD of a date */
export function localDay(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/** Monday (local YYYY-MM-DD) of the calendar week containing `d`. */
export function weekStart(d: Date): string {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localDay(monday);
}

function previousWeek(monday: string): string {
  return shiftWeek(monday, -1);
}

function nextWeek(monday: string): string {
  return shiftWeek(monday, 1);
}

function shiftWeek(monday: string, weeks: number): string {
  const [y, m, d] = monday.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + weeks * 7));
}

/** All sets of one workout on one training day. See "Session" in CONTEXT.md. */
export interface Session {
  day: string;
  /** Workout name as the first set wrote it; undefined for sets without one */
  workout?: string;
  /** The workout note id of its sets; undefined when none carries one */
  workoutId?: string;
  /** In the order they were logged */
  sets: WorkoutLogData[];
  /** First and last set timestamps (ms); undefined when no set has one */
  start?: number;
  end?: number;
  /** Seconds from first to last set, only when plausible (≥2 sets, 5 min–5 h) */
  duration?: number;
}

/** A series' direction from its regression line. See "Trend" in CONTEXT.md. */
export interface Trend {
  direction: "up" | "down" | "stable";
  /** Fitted line value at the first and last point */
  start: number;
  end: number;
  /** Change from start to end in % of start; undefined when start is 0 */
  percentChange?: number;
  slope: number;
  intercept: number;
}

/**
 * Trend of a series, read from its linear regression line: stable while the
 * line moves less than 5% of the mean. Undefined with fewer than two values.
 * Callers decide what "up" means for them (for pace, lower is better).
 */
export function trendOf(values: number[]): Trend | undefined {
  const n = values.length;
  if (n < 2) return undefined;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumX2 += i * i;
  }
  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;

  const start = intercept;
  const end = intercept + slope * (n - 1);
  const threshold = 0.05 * Math.abs(sumY / n) || Number.EPSILON;
  const change = end - start;
  const direction =
    change > threshold
      ? "up"
      : change < -threshold
        ? "down"
        : "stable";

  return {
    direction,
    start,
    end,
    percentChange:
      start !== 0 ? (change / Math.abs(start)) * 100 : undefined,
    slope,
    intercept,
  };
}

/** An exercise's heaviest set. See "Personal record" in CONTEXT.md. */
export interface PersonalRecord {
  weight: number;
  reps: number;
  day: string;
  set: WorkoutLogData;
}

/**
 * Reads logged sets back as training: training days, sessions, PRs, streak,
 * volume and the daily series trends are read from.
 * Pure: give it the rows (already filtered if needed), ask it questions.
 */
export class TrainingHistory {
  constructor(private readonly logs: WorkoutLogData[]) {}

  /**
   * Sessions in set order (training day, then first set), optionally only one
   * workout's: sets of one training day that are the same workout
   * (`isSameWorkout`). A set without a workout note id joins the session of
   * its name's only id that day; with several ids it stays on its own.
   * `workout` is a name (the name rule) or a note (`isSetOf`).
   */
  sessions(filter: { workout?: string | WorkoutRef } = {}): Session[] {
    const wanted = filter.workout;
    // Day + name first: sets with different names are never the same workout
    const byName = new Map<string, WorkoutLogData[]>();
    for (const log of this.logs) {
      if (wanted !== undefined && !isSetOf(log, wanted)) continue;
      // The unnamed key is "", which no real workout name normalizes to
      const nameKey = `${trainingDay(log.date)}\u0000${workoutKey(log.workout)}`;
      const group = byName.get(nameKey);
      if (group) group.push(log);
      else byName.set(nameKey, [log]);
    }

    return Array.from(byName.values())
      .flatMap(splitByWorkoutId)
      .map(toSession)
      .sort(sessionOrder);
  }

  /**
   * The `n` most recent sessions, most recent first, in set order: a session
   * whose date was edited in the CSV counts on its new day, whatever its
   * timestamps. `keep` picks the sessions to count (default: every one).
   */
  latestSessions(
    n: number,
    keep: (session: Session) => boolean = () => true,
  ): Session[] {
    return this.sessions().filter(keep).reverse().slice(0, Math.max(0, n));
  }

  /**
   * The exercise's heaviest set; on a tie the one with most reps, then the
   * earliest. Undefined when the exercise was never logged with weight.
   */
  personalRecord(exercise: string): PersonalRecord | undefined {
    const wanted = StringUtils.normalize(exercise);
    let best: WorkoutLogData | undefined;
    for (const log of this.chronological()) {
      if (!countsForRecord(log)) continue;
      if (StringUtils.normalize(log.exercise) !== wanted) continue;
      if (
        !best ||
        log.weight > best.weight ||
        (log.weight === best.weight && log.reps > best.reps)
      ) {
        best = log;
      }
    }
    return best
      ? {
          weight: best.weight,
          reps: best.reps,
          day: trainingDay(best.date),
          set: best,
        }
      : undefined;
  }

  /** Best eligible estimate; ties retain the earliest set. */
  bestEstimatedOneRepMax(
    exercise: string,
  ): { value: number; day: string; set: WorkoutLogData } | undefined {
    const wanted = StringUtils.normalize(exercise);
    let best:
      | { value: number; day: string; set: WorkoutLogData }
      | undefined;
    for (const set of this.chronological()) {
      if (StringUtils.normalize(set.exercise) !== wanted) continue;
      const value = estimatedOneRepMax(set);
      if (value !== undefined && (!best || value > best.value)) {
        best = { value, day: trainingDay(set.date), set };
      }
    }
    return best;
  }

  /** Daily maximum estimate, oldest first; days without eligible sets are omitted.
   * Omitting exercise reads all supplied rows (callers own filtering).
   */
  estimatedOneRepMaxPerDay(exercise?: string): Map<string, number> {
    const wanted =
      exercise === undefined
        ? undefined
        : StringUtils.normalize(exercise);
    const byDay = new Map<string, number>();
    for (const set of this.logs) {
      if (
        wanted !== undefined &&
        StringUtils.normalize(set.exercise) !== wanted
      )
        continue;
      const value = estimatedOneRepMax(set);
      if (value === undefined) continue;
      const day = trainingDay(set.date);
      byDay.set(day, Math.max(byDay.get(day) ?? 0, value));
    }
    return new Map([...byDay].sort(([a], [b]) => a.localeCompare(b)));
  }

  /**
   * Sets that set a new PR: strictly heavier than every earlier weighted set
   * of the same exercise. An exercise's first weighted set has nothing to beat.
   */
  newRecordSets(): WorkoutLogData[] {
    const best = new Map<string, number>();
    const records: WorkoutLogData[] = [];
    for (const log of this.chronological()) {
      if (!countsForRecord(log)) continue;
      const exercise = StringUtils.normalize(log.exercise);
      const previous = best.get(exercise);
      if (previous !== undefined && log.weight > previous)
        records.push(log);
      if (previous === undefined || log.weight > previous) {
        best.set(exercise, log.weight);
      }
    }
    return records;
  }

  /**
   * Latest exact exercise match, independent of table sorting and filters;
   * with `before` (a training day), only sets of earlier days.
   */
  lastSet(
    exercise: string,
    { before }: { before?: string } = {},
  ): WorkoutLogData | undefined {
    const wanted = StringUtils.normalize(exercise);
    return this.chronological()
      .reverse()
      .find(
        (log) =>
          StringUtils.normalize(log.exercise) === wanted &&
          (before === undefined || trainingDay(log.date) < before),
      );
  }

  /** Every set of the exercise (case and spacing ignored), in set order */
  setsOf(exercise: string): WorkoutLogData[] {
    const wanted = StringUtils.normalize(exercise);
    return this.chronological().filter(
      (log) => StringUtils.normalize(log.exercise) === wanted,
    );
  }

  /**
   * The exercise's sets of one training day, in set order; with `workout`,
   * only that workout's (case, spacing and quotes ignored); with `block`,
   * only the sets of that `workout-sets` block (see fromBlock).
   */
  setsOn(
    exercise: string,
    day: string,
    { workout, block }: { workout?: string | WorkoutRef; block?: string } = {},
  ): WorkoutLogData[] {
    return this.setsOf(exercise).filter(
      (log) =>
        trainingDay(log.date) === day &&
        (workout === undefined || isSetOf(log, workout)) &&
        fromBlock(log, block),
    );
  }

  /**
   * The last training day before `before` on which the exercise was done
   * (in any workout), with that day's sets in set order. With `block`, the
   * last day that `workout-sets` block was logged, with only its sets.
   */
  previousDay(
    exercise: string,
    before: string,
    { block }: { block?: string } = {},
  ): { day: string; sets: WorkoutLogData[] } | undefined {
    // A block's last time is the last day sets were logged from it, with
    // only its sets; before its first set, the exercise's last day
    if (block !== undefined) {
      const own = this.setsOf(exercise)
        .reverse()
        .find((log) => log.block === block && trainingDay(log.date) < before);
      if (own) {
        const day = trainingDay(own.date);
        const sets = this.setsOn(exercise, day).filter((log) => log.block === block);
        return { day, sets };
      }
    }
    const last = this.lastSet(exercise, { before });
    if (!last) return undefined;
    const day = trainingDay(last.date);
    return { day, sets: this.setsOn(exercise, day) };
  }

  /** Increase over the prior PR; the first weighted set is not a new record. */
  recordIncrease(set: WorkoutLogData): number | undefined {
    if (!countsForRecord(set)) return undefined;
    const previous = new TrainingHistory(
      this.logs.filter((log) => setOrder(log, set) <= 0),
    ).personalRecord(set.exercise);
    return previous && set.weight > previous.weight
      ? set.weight - previous.weight
      : undefined;
  }

  /**
   * The program week a workout is in: the calendar weeks (Monday to Sunday)
   * it was trained before this one, plus this one. Weeks skipped don't count,
   * so after a break it goes on where it was left. Given a workout note id,
   * only the weeks of that note (and of sets of its name without an id). See
   * "Program week" in CONTEXT.md.
   */
  programWeek(workout: string | WorkoutRef, today: Date = new Date()): number {
    const current = weekStart(today);
    const weeks = new Set<string>();
    for (const { day } of this.sessions({ workout })) {
      const [y, m, d] = day.split("-").map(Number);
      const week = weekStart(new Date(y, m - 1, d));
      if (week < current) weeks.add(week);
    }
    return weeks.size + 1;
  }

  /**
   * Consecutive calendar weeks (Monday to Sunday) with at least
   * `weeklyGoal` training days, counting back from `today`'s week; that
   * week only breaks the streak once over.
   */
  streak(today: Date = new Date(), weeklyGoal = 1): number {
    const weeks = this.weeksMeeting(weeklyGoal);
    let week = weekStart(today);
    if (!weeks.has(week)) week = previousWeek(week);
    let count = 0;
    while (weeks.has(week)) {
      count++;
      week = previousWeek(week);
    }
    return count;
  }

  /** The longest run of consecutive weeks with at least `weeklyGoal` training days */
  bestStreak(weeklyGoal = 1): number {
    const weeks = this.weeksMeeting(weeklyGoal);
    let best = 0;
    for (const week of weeks) {
      // Count each run once, back from its last week
      if (weeks.has(nextWeek(week))) continue;
      let length = 0;
      for (let w = week; weeks.has(w); w = previousWeek(w)) length++;
      best = Math.max(best, length);
    }
    return best;
  }

  /** Training days so far in `today`'s week, and whether they meet the goal */
  weekProgress(
    today: Date = new Date(),
    weeklyGoal = 1,
  ): { days: number; goal: number; met: boolean } {
    const week = weekStart(today);
    const upTo = localDay(today);
    const days = new Set(
      this.logs
        .map((log) => trainingDay(log.date))
        .filter((day) => {
          const [y, m, d] = day.split("-").map(Number);
          return (
            day <= upTo && weekStart(new Date(y, m - 1, d)) === week
          );
        }),
    ).size;
    const goal = weeklyGoalOf(weeklyGoal);
    return { days, goal, met: days >= goal };
  }

  /** Training days in each calendar week, by the week's Monday */
  private trainingDaysPerWeek(): Map<string, number> {
    const days = new Set(
      this.logs.map((log) => trainingDay(log.date)),
    );
    const perWeek = new Map<string, number>();
    for (const day of days) {
      const [y, m, d] = day.split("-").map(Number);
      const week = weekStart(new Date(y, m - 1, d));
      perWeek.set(week, (perWeek.get(week) ?? 0) + 1);
    }
    return perWeek;
  }

  private weeksMeeting(weeklyGoal: number): Set<string> {
    const goal = weeklyGoalOf(weeklyGoal);
    return new Set(
      [...this.trainingDaysPerWeek()]
        .filter(([, days]) => days >= goal)
        .map(([week]) => week),
    );
  }

  totalVolume(): number {
    return this.logs.reduce((sum, log) => sum + (log.volume || 0), 0);
  }

  /**
   * `aggregate` of each training day's sets, keyed by day (YYYY-MM-DD).
   * Days keep the order they first appear in the rows; sets keep row order.
   */
  perDay<T>(aggregate: (sets: WorkoutLogData[]) => T): Map<string, T> {
    const byDay = new Map<string, WorkoutLogData[]>();
    for (const log of this.logs) {
      const day = trainingDay(log.date);
      const sets = byDay.get(day);
      if (sets) sets.push(log);
      else byDay.set(day, [log]);
    }
    return new Map(
      [...byDay].map(([day, sets]) => [day, aggregate(sets)]),
    );
  }

  /** Total volume of each training day */
  volumeByDay(): Map<string, number> {
    const byDay = new Map<string, number>();
    for (const log of this.logs) {
      const day = trainingDay(log.date);
      byDay.set(day, (byDay.get(day) ?? 0) + (log.volume || 0));
    }
    return byDay;
  }

  /**
   * The `n` exercises with most volume, names matched ignoring case and
   * spacing and shown as first logged.
   */
  topExercisesByVolume(n: number): [string, number][] {
    const byExercise = new Map<string, [string, number]>();
    for (const log of this.chronological()) {
      const key = StringUtils.normalize(log.exercise);
      const entry = byExercise.get(key) ?? [log.exercise.trim(), 0];
      entry[1] += log.volume || 0;
      byExercise.set(key, entry);
    }
    return Array.from(byExercise.values())
      .sort((a, b) => b[1] - a[1])
      .slice(0, n);
  }

  /** The heaviest set of each training day for the exercise, oldest first. */
  heaviestPerDay(exercise: string): number[] {
    const wanted = StringUtils.normalize(exercise);
    const byDay = new Map<string, number>();
    for (const log of this.logs) {
      if (StringUtils.normalize(log.exercise) !== wanted) continue;
      const day = trainingDay(log.date);
      byDay.set(
        day,
        Math.max(byDay.get(day) ?? -Infinity, log.weight),
      );
    }
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, weight]) => weight);
  }

  private chronological(): WorkoutLogData[] {
    return [...this.logs].sort(setOrder);
  }
}

/** A week needs at least one training day */
function weeklyGoalOf(weeklyGoal: number): number {
  return Math.max(1, Math.floor(weeklyGoal) || 1);
}

/**
 * Whether a set belongs to a `workout-sets` block: with no block asked,
 * every set; else the sets logged from it and the ones logged from no
 * block (elsewhere, or before sets carried their block), so the sets of
 * two blocks of the same exercise in one workout stay apart.
 */
export function fromBlock(set: WorkoutLogData, block: string | undefined): boolean {
  return block === undefined || set.block === undefined || set.block === block;
}

/**
 * Whether two workout names are the same workout (wiki-link brackets, case,
 * spacing and quotes ignored). The rule for a session, a timer or anything
 * else that asks "is this set from this workout?".
 */
export function sameWorkout(
  a: string | undefined,
  b: string | undefined,
): boolean {
  return workoutKey(a) === workoutKey(b);
}

/**
 * A workout as a set or a note names it: its name and, when it has one, its
 * workout note id. Where a workout is asked for as `string | WorkoutRef`
 * (sessions, setsOn, programWeek), a string is a name and a WorkoutRef is a
 * workout note (`isSetOf`). See "Workout note id" in CONTEXT.md.
 */
export interface WorkoutRef {
  workout?: string;
  workoutId?: string;
}

/**
 * Whether two sets (or a set and a note) are the same workout: when both
 * have a workout note id, the ids are equal; when either has none, the names
 * are (`sameWorkout`). The only place workout ids are compared.
 */
export function isSameWorkout(a: WorkoutRef, b: string | WorkoutRef): boolean {
  const other = workoutRef(b);
  if (a.workoutId && other.workoutId) return a.workoutId === other.workoutId;
  return sameWorkout(a.workout, other.workout);
}

/**
 * Whether a set belongs to a workout asked for by name (a string: the name
 * rule, `isSameWorkout`) or to a workout note (a WorkoutRef). A note with an
 * id has the sets of its id plus the sets of its name with no id; a note
 * without an id has only the sets of its name with no id, so a new note with
 * an archived note's name never shows the archived note's sets or weeks.
 */
export function isSetOf(set: WorkoutRef, workout: string | WorkoutRef): boolean {
  if (typeof workout === "string") return isSameWorkout(set, workout);
  if (!workout.workoutId) return !set.workoutId && sameWorkout(set.workout, workout.workout);
  return isSameWorkout(set, workout);
}

/**
 * Whether a set was logged before workout note ids existed (it has no
 * `workoutId`) under this workout: the sets an archived note's id is given
 * to (`WorkoutLogFile.assignWorkoutIds`).
 */
export function isLegacySetOf(set: WorkoutRef, workout: string): boolean {
  return !set.workoutId && isSameWorkout(set, { workout });
}

function workoutRef(workout: string | WorkoutRef): WorkoutRef {
  return typeof workout === "string" ? { workout } : workout;
}

/**
 * One day's sets of one workout name as sessions: one per workout note id.
 * Sets without an id join the only id's session, or form their own when
 * there are several ids (they could be either note's).
 */
function splitByWorkoutId(sets: WorkoutLogData[]): WorkoutLogData[][] {
  const byId = new Map<string, WorkoutLogData[]>();
  const legacy: WorkoutLogData[] = [];
  for (const set of sets) {
    if (!set.workoutId) {
      legacy.push(set);
      continue;
    }
    const group = byId.get(set.workoutId);
    if (group) group.push(set);
    else byId.set(set.workoutId, [set]);
  }
  const groups = Array.from(byId.values());
  if (groups.length === 1) return [[...legacy, ...groups[0]]];
  return legacy.length > 0 ? [...groups, legacy] : groups;
}

/**
 * Whether a set's workout falls under a block's `workout:` filter: its key
 * contains the filter's key ("Push" shows "Push Day A"). An empty filter
 * matches every set; a set without a workout never matches a named filter.
 */
export function workoutMatches(
  filter: string | undefined,
  workout: string | undefined,
): boolean {
  const wanted = workoutKey(filter);
  if (!wanted) return true;
  return workoutKey(workout).includes(wanted);
}

/**
 * A workout name as compared everywhere: `[[ ]]`, surrounding quotes,
 * case and extra spacing removed. "" for no workout.
 */
export function workoutKey(workout: string | undefined): string {
  return (workout ?? "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/\[\[|\]\]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function toSession(sets: WorkoutLogData[]): Session {
  const ordered = [...sets].sort((a, b) => setTime(a) - setTime(b));
  const stamps = ordered
    .map((s) => s.timestamp ?? 0)
    .filter((t) => t > 0);
  const start = stamps.length > 0 ? Math.min(...stamps) : undefined;
  const end = stamps.length > 0 ? Math.max(...stamps) : undefined;
  const seconds =
    start !== undefined && end !== undefined && stamps.length >= 2
      ? Math.round((end - start) / 1000)
      : undefined;
  const plausible =
    seconds !== undefined &&
    seconds >= MIN_SESSION_SECONDS &&
    seconds <= MAX_SESSION_SECONDS;

  const named = ordered.find((s) => workoutKey(s.workout) !== "");
  const identified = ordered.find((s) => s.workoutId);
  return {
    day: trainingDay(ordered[0].date),
    workout: named?.workout,
    ...(identified ? { workoutId: identified.workoutId } : {}),
    sets: ordered,
    start,
    end,
    duration: plausible ? seconds : undefined,
  };
}

/**
 * The order sets were done in: by training day, then by timestamp within the
 * day. The day wins because a set moved to another day in the CSV may keep
 * its old timestamp.
 */
function setOrder(a: WorkoutLogData, b: WorkoutLogData): number {
  const dayA = trainingDay(a.date);
  const dayB = trainingDay(b.date);
  if (dayA !== dayB) return dayA < dayB ? -1 : 1;
  return setTime(a) - setTime(b);
}

function setTime(log: WorkoutLogData): number {
  if (log.timestamp && log.timestamp > 0) return log.timestamp;
  const parsed = Date.parse(log.date);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Set order for sessions: the training day, then the first set's time */
function sessionOrder(a: Session, b: Session): number {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return sortTime(a) - sortTime(b);
}

function sortTime(session: Session): number {
  return session.start ?? setTime(session.sets[0]);
}

/** A working set: a weight, and not a warm-up or a drop set (the PR rule) */
export function countsForRecord(log: WorkoutLogData): boolean {
  const protocol = protocolId(log.protocol);
  return (
    Number.isFinite(log.weight) &&
    log.weight > 0 &&
    protocol !== protocolId(WorkoutProtocol.WARMUP) &&
    protocol !== protocolId(WorkoutProtocol.DROP_SET)
  );
}

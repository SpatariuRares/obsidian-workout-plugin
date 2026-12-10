import { MarkdownRenderChild } from "obsidian";
import type { WorkoutEventBus } from "@app/services/events/WorkoutEventBus";
import {
  normalizeExercise,
  type LogAddedPayload,
  type LogUpdatedPayload,
  type LogDeletedPayload,
  type LogBulkChangedPayload,
  type MuscleTagsChangedPayload,
  type SettingsChangedPayload,
} from "@app/services/events/WorkoutEventTypes";
import {
  isSameWorkout,
  workoutMatches,
  type WorkoutRef,
} from "@app/services/history/TrainingHistory";

export interface ViewFilter {
  exercise?: string;
  exercises?: string[];
  workout?: string;
  exactMatch?: boolean;
  /**
   * The workout of the note a `thisWorkout` block is written in, read at each
   * event (the note gets its id when its first set is logged); with no
   * `workout`, only that workout's sets redraw the block (`isSameWorkout`)
   */
  noteWorkout?: () => WorkoutRef | undefined;
  /** Se true, questa view deve aggiornarsi anche su muscle-tags:changed */
  muscleTagsAware?: boolean;
}

/**
 * RenderChild che ascolta eventi dal WorkoutEventBus e aggiorna la view
 * in modo selettivo e type-safe.
 *
 * Sostituisce DataAwareRenderChild con:
 * - Filtraggio normalizzato (toLowerCase + trim + collapse spaces)
 * - Supporto per log:updated con confronto su ENTRAMBI i nomi (vecchio e nuovo)
 * - Supporto esplicito per muscle-tags:changed
 * - No accoppiamento con workspace.on/trigger
 */
export class EventAwareRenderChild extends MarkdownRenderChild {
  constructor(
    containerEl: HTMLElement,
    private eventBus: WorkoutEventBus,
    private filter: ViewFilter,
    private renderFn: () => Promise<void>,
  ) {
    super(containerEl);
  }

  onload(): void {
    // log:added — confronta exercise nel nuovo entry
    this.register(
      this.eventBus.on("log:added", (payload: LogAddedPayload) => {
        if (
          this.matchesContext(
            payload.context.exercise,
            payload.context.workout,
            payload.entry.workoutId,
          )
        ) {
          void this.renderFn();
        }
      }),
    );

    // log:updated — confronta ENTRAMBI old e new exercise
    // Necessario per il caso rename: view su "Squat" deve aggiornarsi
    // quando "Squat" diventa "Leg Press"
    this.register(
      this.eventBus.on(
        "log:updated",
        (payload: LogUpdatedPayload) => {
          const matchesPrevious = this.matchesContext(
            payload.previous.exercise,
            payload.previous.workout,
            payload.previous.workoutId,
          );
          const matchesUpdated = this.matchesContext(
            payload.updated.exercise,
            payload.updated.workout,
            payload.updated.workoutId,
          );
          if (matchesPrevious || matchesUpdated) {
            void this.renderFn();
          }
        },
      ),
    );

    // log:deleted — confronta exercise nell'entry eliminata
    this.register(
      this.eventBus.on(
        "log:deleted",
        (payload: LogDeletedPayload) => {
          if (
            this.matchesContext(
              payload.context.exercise,
              payload.context.workout,
              payload.entry.workoutId,
            )
          ) {
            void this.renderFn();
          }
        },
      ),
    );

    // log:bulk-changed — sempre refresh (rename, import, ecc.)
    this.register(
      this.eventBus.on(
        "log:bulk-changed",
        (_payload: LogBulkChangedPayload) => {
          void this.renderFn();
        },
      ),
    );

    // settings:changed — display settings (e.g. weight unit) affect every view
    this.register(
      this.eventBus.on(
        "settings:changed",
        (_payload: SettingsChangedPayload) => {
          void this.renderFn();
        },
      ),
    );

    // muscle-tags:changed — solo per view muscleTagsAware (es. dashboard)
    if (this.filter.muscleTagsAware) {
      this.register(
        this.eventBus.on(
          "muscle-tags:changed",
          (_payload: MuscleTagsChangedPayload) => {
            void this.renderFn();
          },
        ),
      );
    }
  }

  /**
   * Verifica se questa view deve aggiornarsi per un dato esercizio/workout.
   *
   * Logica:
   * - Nessun filtro sulla view → sempre refresh
   * - Filtro exercise presente:
   *   - exactMatch=true → confronto esatto normalizzato
   *   - exactMatch=false → confronto parziale normalizzato (substring)
   * - Filtro workout presente → workoutMatches (la regola di DataFilter)
   */
  private matchesContext(
    exercise: string,
    workout?: string,
    workoutId?: string,
  ): boolean {
    const exercises = this.filter.exercises?.filter((e) => e.trim().length > 0);
    const hasExercises = Boolean(exercises && exercises.length > 0);
    const noteWorkout = this.filter.workout ? undefined : this.filter.noteWorkout?.();
    const hasFilter =
      hasExercises || Boolean(this.filter.exercise || this.filter.workout || noteWorkout);

    // Nessun filtro → view mostra tutto → aggiorna sempre
    if (!hasFilter) return true;

    const evtNorm = normalizeExercise(exercise);
    if (hasExercises) {
      if (!exercises!.some((ex) => normalizeExercise(ex) === evtNorm)) {
        return false;
      }
    } else if (this.filter.exercise) {
      const filterNorm = normalizeExercise(this.filter.exercise);

      if (this.filter.exactMatch) {
        if (evtNorm !== filterNorm) return false;
      } else {
        // Partial match: event include filter O filter include event
        if (
          !evtNorm.includes(filterNorm) &&
          !filterNorm.includes(evtNorm)
        ) {
          return false;
        }
      }
    }

    // Match workout se specificato (same rule as DataFilter)
    if (this.filter.workout && workout) {
      if (!workoutMatches(this.filter.workout, workout)) return false;
    }

    // The note's own workout (thisWorkout): TrainingHistory's same-workout rule
    if (noteWorkout && !isSameWorkout({ workout, workoutId }, noteWorkout)) {
      return false;
    }

    return true;
  }
}

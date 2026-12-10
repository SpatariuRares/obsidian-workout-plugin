// CreateLogModal - extends BaseLogModal for creating new workout logs

import { App } from "obsidian";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { BaseLogModal } from "@app/features/modals/base/BaseLogModal";
import { LogFormData } from "@app/types/ModalTypes";
import { toEntry } from "@app/features/modals/base/logic/LogEntryDraft";
import { normalizeExercise } from "@app/services/events/WorkoutEventTypes";
import { workoutNoteId } from "@app/services/notes/WorkoutNoteId";
import { PathUtils } from "@app/utils/PathUtils";
import { t } from "@app/i18n";

export class CreateLogModal extends BaseLogModal {
  private initialValues?: Partial<LogFormData>;
  private currentWorkoutDoesntExist: boolean;
  /** Vault path of the workout note the set is logged from */
  private readonly notePath?: string;

  /**
   * @param notePath - The workout note the set is logged from (the note the
   *   block is written in): its name is the workout, its link the origin,
   *   its `id` the set's workout note id
   */
  constructor(
    app: App,
    plugin: WorkoutPluginContext,
    exerciseName?: string,
    notePath?: string,
    initialValues?: Partial<LogFormData>,
    currentWorkoutDoesntExist = false,
  ) {
    super(app, plugin, exerciseName, notePath ? PathUtils.toWikiLink(notePath) : undefined);
    this.notePath = notePath || undefined;
    this.initialValues = initialValues;
    this.currentWorkoutDoesntExist = currentWorkoutDoesntExist;
  }

  protected getModalTitle(): string {
    return t("modal.titles.createLog");
  }

  protected getButtonText(): string {
    return t("modal.buttons.create");
  }

  protected getSuccessMessage(): string {
    return t("modal.notices.logCreated");
  }

  protected getInitialWorkoutToggleState(): boolean {
    return !this.currentWorkoutDoesntExist;
  }

  protected shouldShowWorkoutToggle(): boolean {
    return !this.currentWorkoutDoesntExist;
  }

  protected shouldPreFillForm(): boolean {
    return !!this.initialValues; // Pre-fill if initialValues provided
  }

  public shouldAutoFillFromLastEntry(): boolean {
    // Enable auto-fill from last entry when no explicit initialValues provided
    return !this.initialValues;
  }

  protected getPreFillData(): Partial<LogFormData> | null {
    return this.initialValues || null;
  }

  /** The workout is the note the set is logged from, not the active one (an embed) */
  protected getCurrentFileName(): string {
    return this.notePath ? PathUtils.noteName(this.notePath) : super.getCurrentFileName();
  }

  protected async handleSubmit(data: LogFormData): Promise<void> {
    const workoutId = await workoutNoteId(this.app, this.notePath, data.workout);
    await this.plugin.addWorkoutLogEntry(
      toEntry(
        { ...data, block: this.blockOf(data) },
        {
          now: new Date(),
          pageLink: this.currentPageLink,
          exercises: this.plugin.getExerciseLibrary(),
          workoutId,
        },
      ),
    );
  }

  /**
   * The `workout-sets` block the form was opened for (a session step), while
   * the set is still that block's exercise
   */
  private blockOf(data: LogFormData): string | undefined {
    const initial = this.initialValues;
    if (!initial?.block || initial.exercise === undefined) return undefined;
    return normalizeExercise(initial.exercise) === normalizeExercise(data.exercise)
      ? initial.block
      : undefined;
  }
}

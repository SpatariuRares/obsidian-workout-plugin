// Refactored InsertTimerModal extending BaseInsertModal

import { App } from "obsidian";
import { WizardModal, type WizardStep } from "@app/features/modals/base/WizardModal";
import {
  TimerConfigurationSection,
  TimerConfigurationElements,
  TimerConfigurationHandlers,
} from "@app/features/timer/modals/components/TimerConfigurationSection";
import {
  TIMER_TYPE,
  type EmbeddedTimerParams,
} from "@app/features/timer/types";
import { timerBlock } from "@app/features/timer/timerBlock";
import {
  savedDefaultTimerPreset,
  timerPresets,
} from "@app/features/timer/business/timerPresets";
import {
  ChipGroup,
  type ChipOptionalGroupResult,
} from "@app/components/molecules/ChipGroup";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { generateCodeBlockId } from "@app/utils/IdUtils";
import { t } from "@app/i18n";

export class InsertTimerModal extends WizardModal {
  protected timerElements?: TimerConfigurationElements;
  protected timerHandlers?: TimerConfigurationHandlers;
  /** The presets of the picked type; none picked = no preset */
  protected presetChoice?: ChipOptionalGroupResult;

  /** @param initialParams - A block's parameters to open the form filled in with */
  constructor(
    app: App,
    plugin: WorkoutPluginContext,
    protected readonly initialParams?: EmbeddedTimerParams,
  ) {
    super(app, plugin);
  }

  /**
   * The form in pick mode (optionally filled in with `params`): confirming
   * resolves the block's parameters (no `id`), Cancel resolves null, and
   * nothing is written to the editor
   */
  static pick(
    app: App,
    plugin: WorkoutPluginContext,
    params?: EmbeddedTimerParams,
  ): Promise<EmbeddedTimerParams | null> {
    const modal = new InsertTimerModal(app, plugin, params);
    return modal.openToPick(() => modal.collectParams());
  }

  protected createConfigurationSections(container: HTMLElement): void {
    super.createConfigurationSections(container);
    if (!this.initialParams) return;
    this.prefillFields(this.initialParams);
    // The prefill sets values without events: unlock the stepper for them
    this.refreshHeader();
  }

  protected getModalTitle(): string {
    return t("modal.titles.insertTimer");
  }

  protected getButtonText(): string {
    return t("modal.buttons.insertTimer");
  }

  protected getSuccessMessage(): string {
    return t("modal.notices.timerInserted");
  }

  protected getSteps(): WizardStep[] {
    return [
      {
        id: "timing",
        label: t("wizard.timerSteps.timing"),
        render: (el) => this.renderFields(el),
        validate: () => this.validateTiming(),
        isComplete: () => this.invalidTiming() === null,
      },
      {
        id: "options",
        label: t("wizard.timerSteps.options"),
        // Built with the timing step, which owns the fields of both
        render: (el) => this.optionsPanel(el),
      },
    ];
  }

  private optionsHost?: HTMLElement;

  /** The first step builds every field; the second step's panel receives the options half */
  private renderFields(timing: HTMLElement): void {
    this.optionsHost = timing.createDiv();
    this.buildFields(timing, this.optionsHost);
  }

  private optionsPanel(panel: HTMLElement): void {
    if (this.optionsHost) panel.appendChild(this.optionsHost);
  }

  private invalidTiming() {
    return this.timerElements ? TimerConfigurationSection.invalidTiming(this.timerElements) : null;
  }

  private validateTiming(): boolean {
    const problem = this.invalidTiming();
    const message = problem ? problem.message : null;
    // eslint-disable-next-line i18next/no-literal-string -- step id, not UI text
    this.setStepError("timing", message, problem?.field);
    return problem === null;
  }

  private buildFields(container: HTMLElement, optionsContainer: HTMLElement): void {
    if (!this.plugin) {
      throw new Error("Plugin is required for InsertTimerModal");
    }

    const { elements: timerElements, handlers: timerHandlers } =
      TimerConfigurationSection.create(
        this,
        container,
        this.plugin,
        (type) => this.showPresetsFor(type),
        optionsContainer,
      );
    this.timerElements = timerElements;
    this.timerHandlers = timerHandlers;

    // Preset chips under the timer type: the Saved presets list (Tabata and
    // EMOM are in it unless the user deleted them), only those of the type
    this.presetChoice = ChipGroup.createOptional(timerElements.presetGroup, {
      label: t("modal.sections.preset"),
      none: t("settings.options.none"),
      options: [],
      onPick: (name) => {
        if (name) this.applyPresetValues(name);
      },
    });
    // The default preset is picked and applied (its type first)
    const picked = savedDefaultTimerPreset(this.plugin.settings);
    if (picked) this.applyPresetValues(picked);
    this.showPresetsFor(timerElements.timerType.value(), picked);
  }

  /**
   * The presets the chips can offer, of any type: the Saved presets list, and
   * the preset the block names when it is no longer saved, so confirming keeps it
   */
  protected offeredPresets(): string[] {
    const saved = this.plugin ? Object.keys(this.plugin.settings.timerPresets) : [];
    const named = this.initialParams?.preset;
    return named && !saved.includes(named) ? [...saved, named] : saved;
  }

  /**
   * Pre-fill all form fields with the current timer params
   */
  private prefillFields(params: EmbeddedTimerParams): void {

    if (!this.timerElements || !this.timerHandlers) return;

    // Apply preset values as base first, then override with explicit params.
    // This ensures preset-only timers (e.g. `preset: rest90` with no explicit
    // duration/type) show the correct preset values instead of form defaults.
    if (params.preset) {
      this.applyPresetValues(params.preset);
    }

    // Override with explicit params from the code block
    if (params.type) {
      this.timerHandlers.setTimerType(params.type);
    }
    this.showPresetsFor(this.timerElements.timerType.value(), params.preset);
    // For intervals the duration field shows the work phase
    const duration = params.work ?? params.duration;
    if (duration !== undefined) {
      this.timerElements.durationInput.value = duration.toString();
    }
    if (params.rest !== undefined) {
      this.timerElements.restInput.value = params.rest.toString();
    }
    if (params.rounds !== undefined) {
      this.timerElements.roundsInput.value = params.rounds.toString();
    }
    if (params.exercise) {
      this.timerElements.exerciseInput.value = params.exercise;
    }
    if (params.showControls !== undefined) {
      this.timerElements.showControlsToggle.checked =
        params.showControls;
    }
    if (params.sound !== undefined) {
      this.timerElements.soundToggle.checked = params.sound;
    }
  }


  /**
   * Offers only the presets of this type (the group hides when there are
   * none); a picked preset of another type is dropped
   */
  protected showPresetsFor(type: TIMER_TYPE, picked?: string): void {
    if (!this.timerElements || !this.plugin || !this.presetChoice) return;
    const presets = timerPresets(this.plugin.settings);
    const names = this.offeredPresets().filter(
      // A preset with no config left has no type to filter by
      (name) => !presets[name] || presets[name].type === type,
    );
    this.presetChoice.setOptions(
      names.map((name) => ({ id: name, label: name })),
      picked,
    );
    this.timerElements.presetGroup.classList.toggle(
      "workout-display-none",
      names.length === 0,
    );
  }

  protected applyPresetValues(presetName: string): void {
    if (!this.timerElements || !this.timerHandlers || !this.plugin)
      return;

    const preset = timerPresets(this.plugin.settings)[presetName];
    if (!preset) return;

    // Set timer type via handler (updates chips + visibility)
    this.timerHandlers.setTimerType(preset.type);

    this.timerElements.durationInput.value =
      preset.duration.toString();

    if (preset.rounds) {
      this.timerElements.roundsInput.value = preset.rounds.toString();
    }
    this.timerElements.restInput.value = String(preset.rest ?? 0);
    this.timerElements.showControlsToggle.checked =
      preset.showControls;
    this.timerElements.soundToggle.checked = preset.sound;
  }

  protected generateCode(): string {
    return timerBlock.serialize({ id: generateCodeBlockId(), ...this.collectParams() });
  }

  /**
   * The block parameters the form sets. Controls and sound are always
   * written, since a preset may set them the other way.
   */
  protected collectParams(): EmbeddedTimerParams {
    if (!this.timerElements) {
      throw new Error(t("modal.notices.timerElementsNotInitialized"));
    }

    const values = TimerConfigurationSection.getValues(this.timerElements);
    const type = values.type as TIMER_TYPE;

    const params: EmbeddedTimerParams = {
      preset: this.presetChoice?.value(),
      type,
      duration: values.duration || undefined,
      work: values.work,
      rest: values.rest,
      rounds:
        type === TIMER_TYPE.INTERVAL && values.rounds
          ? values.rounds
          : undefined,
      exercise: values.exercise || undefined,
      showControls: values.showControls,
      sound: values.sound,
    };
    // An interval block written with `duration` (before `work` existed) keeps
    // that line, so editing the work never leaves two conflicting values
    if (
      params.work !== undefined &&
      this.initialParams?.work === undefined &&
      this.initialParams?.duration !== undefined
    ) {
      return { ...params, duration: params.work, work: undefined };
    }
    return params;
  }
}

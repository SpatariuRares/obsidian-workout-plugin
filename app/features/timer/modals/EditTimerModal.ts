import { App } from "obsidian";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { InsertTimerModal } from "@app/features/timer/modals/InsertTimerModal";
import { EmbeddedTimerParams } from "@app/features/timer/types";
import { timerBlock } from "@app/features/timer/timerBlock";
import {
  applyBlockEdit,
  changesSince,
  type EditTarget,
} from "@app/features/modals/base/components/createEditButtons";
import { t } from "@app/i18n";

/**
 * EditTimerModal - Modal for editing existing timer code block parameters.
 *
 * Extends InsertTimerModal to reuse form creation, then pre-fills fields
 * with current params and patches the parameters the user changed into the
 * code block on submit (matched by ID).
 */
export class EditTimerModal extends InsertTimerModal {
  declare protected readonly initialParams: EmbeddedTimerParams;
  private formAtOpen?: EmbeddedTimerParams;

  /** @param where - The note the block is written in, and how to find it without an id */
  constructor(
    app: App,
    plugin: WorkoutPluginContext,
    params: EmbeddedTimerParams,
    protected readonly where: EditTarget,
  ) {
    super(app, plugin, params);
    this.quickSubmit = true;
  }

  protected getModalTitle(): string {
    return t("modal.titles.editTimer");
  }

  protected getButtonText(): string {
    return t("modal.buttons.updateTimer");
  }

  protected getSuccessMessage(): string {
    return t("modal.notices.timerUpdated");
  }

  protected createConfigurationSections(
    container: HTMLElement,
  ): void {
    super.createConfigurationSections(container);
    // Snapshot after the prefill so only what the user changes is patched
    this.formAtOpen = this.collectParams();
  }

  protected submit(): void {
    const formNow = this.collectParams();
    const changes = changesSince(this.formAtOpen ?? formNow, formNow, this.where);
    applyBlockEdit(
      this,
      {
        schema: timerBlock,
        target: this.where,
        id: this.initialParams.id,
        successMessage: this.getSuccessMessage(),
        failureMessage: t("modal.notices.timerUpdateFailed"),
      },
      changes,
    );
  }
}

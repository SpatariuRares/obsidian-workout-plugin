import { App } from "obsidian";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { InsertSetsModal } from "@app/features/tables/modals/InsertSetsModal";
import { setsBlock, type EmbeddedSetsParams } from "@app/features/tables/setsBlock";
import {
  applyBlockEdit,
  changesSince,
  type EditTarget,
} from "@app/features/modals/base/components/createEditButtons";
import { t } from "@app/i18n";

/**
 * Edits a `workout-sets` block: the insert wizard, filled in with the block's
 * parameters, patching only the ones the user changed.
 */
export class EditSetsModal extends InsertSetsModal {
  private formAtOpen?: EmbeddedSetsParams;

  /** @param where - The note the block is written in, and how to find it without an id */
  constructor(
    app: App,
    plugin: WorkoutPluginContext,
    protected readonly initialParams: EmbeddedSetsParams,
    private readonly where: EditTarget,
  ) {
    super(app, plugin, initialParams);
    this.quickSubmit = true;
  }

  protected getModalTitle(): string {
    return t("sets.editBlock");
  }

  protected getButtonText(): string {
    return t("modal.buttons.update");
  }

  protected getSuccessMessage(): string {
    return t("sets.blockUpdated");
  }

  protected createConfigurationSections(container: HTMLElement): void {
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
        schema: setsBlock,
        target: this.where,
        id: this.initialParams.id,
        successMessage: this.getSuccessMessage(),
        failureMessage: t("sets.blockUpdateFailed"),
      },
      changes,
    );
  }
}

import { App } from "obsidian";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { InsertChartModal } from "@app/features/charts/modals/InsertChartModal";
import { chartBlock } from "@app/features/charts/chartBlock";
import type { EmbeddedChartParams } from "@app/features/charts/types";
import {
  applyBlockEdit,
  changesSince,
  type EditTarget,
} from "@app/features/modals/base/components/createEditButtons";
import { t } from "@app/i18n";

/**
 * EditChartModal - the chart form opened on an existing block.
 * On submit it patches only the parameters the user changed into the code
 * block, found by its ID or, without one, by its body.
 */
export class EditChartModal extends InsertChartModal {
  private formAtOpen?: EmbeddedChartParams;

  /** @param where - The note the block is written in, and how to find it without an id */
  constructor(
    app: App,
    plugin: WorkoutPluginContext,
    protected readonly initialParams: EmbeddedChartParams,
    private readonly where: EditTarget,
  ) {
    super(app, plugin, initialParams);
    this.quickSubmit = true;
  }

  protected getModalTitle(): string {
    return t("modal.titles.editChart");
  }

  protected getButtonText(): string {
    return t("modal.buttons.updateChart");
  }

  protected getSuccessMessage(): string {
    return t("modal.notices.chartUpdated");
  }

  /** Snapshot once the prefill is done, so only what the user changes is patched */
  protected createConfigurationSections(container: HTMLElement): void {
    super.createConfigurationSections(container);
    this.ready = this.ready.then(() => {
      this.formAtOpen = this.collectParams();
    });
  }

  protected async submit(): Promise<void> {
    await this.ready;
    const formNow = this.collectParams();
    const changes = changesSince(this.formAtOpen ?? formNow, formNow, this.where);
    applyBlockEdit(
      this,
      {
        schema: chartBlock,
        target: this.where,
        id: this.initialParams.id,
        successMessage: this.getSuccessMessage(),
        failureMessage: t("modal.notices.chartUpdateFailed"),
      },
      changes,
    );
  }
}

import { BaseInsertModal } from "@app/features/modals/base/BaseInsertModal";
import {
  WizardShell,
  type WizardStep,
} from "@app/features/modals/base/WizardShell";
import { t } from "@app/i18n";

export type { WizardStep };

/**
 * A modal made of steps (see WizardShell): a clickable stepper with a counter
 * and a thin progress bar on top, one step at a time, and a sticky footer
 * (Back, Next/Insert, Cancel).
 *
 * A subclass gives `getSteps()` and the usual insert-modal methods
 * (`generateCode`, ...). An edit modal sets `quickSubmit` so the submit
 * button is on every step, and overrides `submit()` to patch the block.
 */
export abstract class WizardModal extends BaseInsertModal {
  /** Edit mode: the submit button (Update) shows on every step, next to Next */
  protected quickSubmit = false;

  private shell?: WizardShell;

  /** Pick mode: what submit hands back, and who is waiting for it */
  private picking?: {
    collect: () => unknown;
    resolve: (params: unknown) => void;
  };

  protected abstract getSteps(): WizardStep[];

  /**
   * Opens the form in pick mode: its whole usual flow, but confirming
   * resolves what `collect` gives (the block's parameters) instead of writing
   * a block into the editor; Cancel or closing resolves null.
   */
  protected openToPick<P>(collect: () => P | Promise<P>): Promise<P | null> {
    return new Promise((resolve) => {
      this.picking = { collect, resolve: (params) => resolve(params as P | null) };
      this.open();
    });
  }

  /**
   * Whether the form is open in pick mode: its block goes into a note that is
   * not the open one, so the form never names the open note
   */
  protected isPicking(): boolean {
    return this.picking !== undefined;
  }

  onClose(): void {
    super.onClose();
    this.settlePick(null);
  }

  private async submitPick(collect: () => unknown): Promise<void> {
    this.settlePick(await collect());
    this.close();
  }

  private settlePick(params: unknown): void {
    const picking = this.picking;
    this.picking = undefined;
    picking?.resolve(params);
  }

  /** The modal's own insert flow; an edit modal overrides it to write its change */
  protected submit(): void | Promise<void> {
    if (!this.canInsert()) return;
    if (this.picking) return this.submitPick(this.picking.collect);
    const code = this.generateCode();
    this.insertIntoEditor(code, this.getSuccessMessage());
    this.close();
  }

  protected createConfigurationSections(container: HTMLElement): void {
    this.shell = new WizardShell({
      steps: this.getSteps(),
      buttonText: () =>
        this.picking ? t("modal.buttons.addToDay") : this.getButtonText(),
      quickSubmit: () => this.quickSubmit,
      submit: () => this.submit(),
      close: () => this.close(),
    });
    this.shell.mount(container);
  }

  /** The sticky footer; an edit modal that wants its own row overrides this */
  protected createButtons(parent: HTMLElement): void {
    this.shell?.createFooter(parent);
  }

  /**
   * Shows `message` under the step's field (red, announced) and focuses it;
   * null clears it. Typing in the field clears it too.
   */
  protected setStepError(
    stepId: string,
    message: string | null,
    field?: HTMLElement,
  ): void {
    this.shell?.setStepError(stepId, message, field);
  }

  /** Moves to a step; going forward first checks every step before it */
  protected goTo(target: number): void {
    this.shell?.goTo(target);
  }

  /** Checks every step in order; the first one not filled in is shown with its problem */
  protected validateAll(): boolean {
    return this.shell?.validateAll() ?? true;
  }

  /** Redraws the stepper, counter and progress (call after filling fields programmatically) */
  protected refreshHeader(): void {
    this.shell?.refreshHeader();
  }
}

import { App, Notice } from "obsidian";
import { ModalBase } from "@app/features/modals/base/ModalBase";
import { WizardShell, type WizardStep } from "@app/features/modals/base/WizardShell";
import { Button, BUTTONVARIANT, DeleteButton } from "@app/components/atoms";
import {
  type ArchivePlan,
  type ArchiveResult,
  type PlanOptions,
  type ProgramArchive,
} from "@app/services/programs/ProgramArchive";
import type { PlanDay } from "@app/services/programs/ProgramDays";
import { ErrorUtils } from "@app/utils/ErrorUtils";
import { t } from "@app/i18n";

type StepId = "archive" | "days" | "summary";

/**
 * "Start new program": a wizard of three steps. Archive shows the archive
 * plan (destination first, the notes that move, the ones left in place, the
 * archive name and the index toggle); Days names the new plan's days; Summary
 * shows the plan recomputed with the days, and "Archive and start" applies
 * it. It only draws plans: ProgramArchive reads and writes.
 */
export class StartNewProgramModal extends ModalBase {
  private shell?: WizardShell;
  /** The plan the Archive step shows (no days): what the Days step checks names against */
  private archivePlan: ArchivePlan | null = null;
  /** The plan the Summary step shows: what "Archive and start" applies */
  private summaryPlan: ArchivePlan | null = null;
  private archiveName?: string;
  private writeIndex?: boolean;
  private days: PlanDay[] = [];
  private archiveEl: HTMLElement | null = null;
  private dayListEl: HTMLElement | null = null;
  private summaryEl: HTMLElement | null = null;
  private messageEl: HTMLElement | null = null;
  private dayIntroEl: HTMLElement | null = null;
  /** Per step, the latest plan asked for wins when the choices change while one is read */
  private requests: Record<"archive" | "summary", number> = { archive: 0, summary: 0 };
  private applying = false;

  constructor(
    app: App,
    private readonly archive: Pick<ProgramArchive, "plan" | "apply" | "checkDays">,
  ) {
    super(app);
  }

  onOpen(): void {
    void this.load();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  /** Draws the wizard, then the Archive step around the plan for today's default name */
  async load(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("workout-modal", "workout-program-archive");
    contentEl.createEl("h2", { text: t("programs.preview.title") });
    const container = this.createStyledMainContainer(contentEl);

    this.shell = new WizardShell({
      steps: this.steps(),
      buttonText: () => t("programs.preview.confirm"),
      // Destructive: moves the notes and rewrites the log
      submitVariant: BUTTONVARIANT.DANGER,
      quickSubmit: () => false,
      submit: () => this.confirm(),
      close: () => this.close(),
    });
    this.shell.mount(container);
    this.shell.createFooter(contentEl);

    // The archive name and index toggle go under the plan, in its step
    const panel = this.archiveEl?.parentElement;
    const plan = await this.readArchivePlan();
    if (!plan || !panel) return;

    const nameInput = this.createTextInput(
      panel,
      t("programs.preview.archiveName"),
      plan.archiveName,
      plan.archiveName,
    );
    const indexToggle = this.createCheckboxField(
      panel,
      t("programs.preview.writeIndex"),
      plan.writeIndex,
    );
    const replan = () => {
      this.archiveName = nameInput.value;
      this.writeIndex = indexToggle.checked;
      void this.readArchivePlan();
    };
    nameInput.addEventListener("input", replan);
    indexToggle.addEventListener("change", replan);
    this.archiveName = plan.archiveName;
    this.writeIndex = plan.writeIndex;
  }

  private steps(): WizardStep[] {
    const label = (id: StepId) => t(`programs.wizard.${id}`);
    return [
      {
        id: "archive",
        label: label("archive"),
        render: (panel) => {
          this.archiveEl = panel.createDiv({ cls: "workout-program-archive-plan" });
        },
      },
      {
        id: "days",
        label: label("days"),
        render: (panel) => this.renderDays(panel),
        isComplete: () => this.dayErrors().every((errors) => errors.length === 0),
        validate: () => this.showDayErrors(),
      },
      {
        id: "summary",
        label: label("summary"),
        render: (panel) => {
          this.summaryEl = panel.createDiv({ cls: "workout-program-archive-plan" });
          this.messageEl = panel.createDiv({ cls: "workout-program-archive-message" });
        },
        onEnter: () => void this.readSummaryPlan(),
      },
    ];
  }

  private choices(): PlanOptions {
    return { archiveName: this.archiveName, writeIndex: this.writeIndex };
  }

  // Archive step

  /** Reads the plan without days (with the step's choices) and draws it; null when it can't be read */
  private async readArchivePlan(): Promise<ArchivePlan | null> {
    const plan = await this.readPlan("archive", this.choices(), this.archiveEl);
    if (plan) {
      this.archivePlan = plan;
      this.dayIntroEl?.setText(t("programs.days.intro", { folder: plan.sourceFolder }));
      this.shell?.refreshHeader();
    }
    return plan;
  }

  private async readPlan(
    step: "archive" | "summary",
    options: PlanOptions,
    el: HTMLElement | null,
  ): Promise<ArchivePlan | null> {
    const request = ++this.requests[step];
    try {
      const plan = await this.archive.plan(new Date(), options);
      if (request !== this.requests[step]) return null;
      if (el) this.showPlan(el, plan);
      return plan;
    } catch (error) {
      el?.empty();
      el?.createEl("p", {
        text: t("programs.messages.error", { error: ErrorUtils.getErrorMessage(error) }),
      });
      return null;
    }
  }

  // Days step

  private renderDays(panel: HTMLElement): void {
    this.dayIntroEl = panel.createEl("p", { cls: "workout-program-days-intro" });
    this.dayListEl = panel.createDiv({ cls: "workout-program-days" });
    const add = Button.create(panel, {
      text: t("programs.days.add"),
      ariaLabel: t("programs.days.add"),
      variant: BUTTONVARIANT.SECONDARY,
      className: "workout-program-days-add",
    });
    Button.onClick(add, () => {
      // A new day starts with the session block, the common case
      this.days.push({ name: "", blocks: [{ type: "workout-session" }] });
      this.drawDays();
      this.dayListEl?.querySelector<HTMLInputElement>(".workout-program-day:last-child input")?.focus();
      this.shell?.refreshHeader();
    });
    this.drawDays();
  }

  private drawDays(): void {
    const list = this.dayListEl;
    if (!list) return;
    list.empty();
    if (this.days.length === 0) {
      list.createEl("p", { cls: "workout-program-days-none", text: t("programs.days.none") });
      return;
    }
    this.days.forEach((day, index) => {
      const row = list.createDiv({ cls: "workout-program-day" });
      const input = row.createEl("input", {
        cls: "workout-program-day-name",
        attr: {
          type: "text",
          value: day.name,
          placeholder: t("programs.days.placeholder"),
          "aria-label": t("programs.days.name"),
        },
      });
      input.value = day.name;
      input.addEventListener("input", () => {
        this.days[index] = { ...this.days[index], name: input.value };
        this.clearDayError(row);
      });
      DeleteButton.create(row, {
        label: t("programs.days.remove"),
        onClick: () => {
          this.days.splice(index, 1);
          this.drawDays();
          this.shell?.refreshHeader();
        },
      });
    });
  }

  /** Each day's errors against the Archive step's plan (nothing to check before it is read) */
  private dayErrors() {
    if (!this.archivePlan) return this.days.map(() => []);
    return this.archive.checkDays(this.archivePlan, this.days).map((day) => day.errors);
  }

  /** Shows each day's first error under its name and focuses the first; false when any */
  private showDayErrors(): boolean {
    const rows = Array.from(
      this.dayListEl?.querySelectorAll<HTMLElement>(".workout-program-day") ?? [],
    );
    const folder = this.archivePlan?.sourceFolder ?? "";
    const invalid: HTMLInputElement[] = [];
    const errors = this.dayErrors();
    rows.forEach((row, index) => {
      this.clearDayError(row);
      const error = errors[index]?.[0];
      const input = row.querySelector("input");
      if (!error || !input) return;
      input.setAttribute("aria-invalid", "true");
      row.createDiv({
        cls: "workout-wizard-error",
        text: t(`programs.days.errors.${error}`, { folder }),
        attr: { role: "alert" },
      });
      invalid.push(input);
    });
    invalid[0]?.focus();
    return invalid.length === 0;
  }

  private clearDayError(row: HTMLElement): void {
    row.querySelector(".workout-wizard-error")?.remove();
    row.querySelector("input")?.removeAttribute("aria-invalid");
  }

  // Summary step

  private async readSummaryPlan(): Promise<void> {
    this.summaryPlan = null;
    this.say();
    const el = this.summaryEl;
    el?.empty();
    el?.createEl("p", { text: t("programs.summary.loading") });
    const days = this.days.map((day) => ({ name: day.name, blocks: day.blocks }));
    this.summaryPlan = await this.readPlan("summary", { ...this.choices(), days }, el);
  }

  private async confirm(): Promise<void> {
    const plan = this.summaryPlan;
    if (!plan || this.applying) return;
    this.applying = true;
    let result: ArchiveResult;
    try {
      result = await this.archive.apply(plan);
    } catch (error) {
      this.say(t("programs.messages.error", { error: ErrorUtils.getErrorMessage(error) }));
      return;
    } finally {
      this.applying = false;
    }
    this.report(plan, result);
  }

  private report(plan: ArchivePlan, result: ArchiveResult): void {
    switch (result.status) {
      case "done": {
        const lines: string[] = [];
        if (result.moved.length > 0) {
          lines.push(
            t("programs.messages.done", {
              count: result.moved.length,
              folder: result.archiveFolder,
            }),
          );
        }
        if (result.created.length > 0) {
          lines.push(
            result.created.length === 1
              ? t("programs.messages.createdOne", { folder: plan.sourceFolder })
              : t("programs.messages.created", {
                  count: result.created.length,
                  folder: plan.sourceFolder,
                }),
          );
        }
        new Notice(lines.join("\n"));
        this.close();
        return;
      }
      case "stale":
        this.showSummary(result.plan);
        this.say(t("programs.messages.stale"));
        return;
      case "nothing":
        this.showSummary(result.plan);
        this.say(t("programs.messages.nothing"));
        return;
      case "invalid":
        this.showSummary(result.plan);
        this.say(t("programs.messages.invalid"));
        return;
      case "failed": {
        const lines = [
          t("programs.messages.failed", { note: result.failedAt, error: result.error }),
        ];
        if (result.moved.length > 0) {
          lines.push(t("programs.preview.moved", { notes: result.moved.join(", ") }));
        }
        if (result.created.length > 0) {
          lines.push(t("programs.summary.alreadyCreated", { notes: result.created.join(", ") }));
        }
        new Notice(lines.join("\n"));
        this.say(...lines);
        // The plan no longer matches the folder: confirming again needs a new summary
        this.summaryPlan = null;
        return;
      }
    }
  }

  private showSummary(plan: ArchivePlan): void {
    this.summaryPlan = plan;
    if (this.summaryEl) this.showPlan(this.summaryEl, plan);
  }

  // Drawing a plan

  private showPlan(el: HTMLElement, plan: ArchivePlan): void {
    el.empty();
    const destination = this.createSection(el, t("programs.preview.destination"));
    destination.createEl("code", {
      cls: "workout-program-archive-destination",
      text: plan.archiveFolder || t("programs.preview.noDestination"),
    });

    const notes = this.createSection(
      el,
      t("programs.preview.notes", { count: plan.notes.length }),
    );
    if (plan.problem === "currentFolderMissing") {
      notes.createEl("p", {
        text: t("programs.messages.folderMissing", { folder: plan.sourceFolder }),
      });
    } else if (plan.notes.length === 0) {
      notes.createEl("p", { text: t("programs.preview.noNotes", { folder: plan.sourceFolder }) });
    }
    const list = notes.createEl("ul", { cls: "workout-program-archive-list" });
    for (const note of plan.notes) {
      const item = list.createEl("li", { cls: "workout-program-archive-note" });
      this.noteHead(item, t("programs.preview.move"), note.name);
      item.createDiv({
        cls: "workout-program-archive-detail",
        text: t("programs.preview.noteDetail", {
          id: note.id ? t("programs.preview.id", { id: note.id }) : t("programs.preview.idAssigned"),
          counts: t("programs.preview.counts", {
            sessions:
              note.sessions === 1
                ? t("programs.preview.sessionOne")
                : t("programs.preview.sessions", { count: note.sessions }),
            exercises:
              note.exercises === 1
                ? t("programs.preview.exerciseOne")
                : t("programs.preview.exercises", { count: note.exercises }),
          }),
        }),
      });
    }

    if (el === this.summaryEl) this.showDays(el, plan);

    if (plan.legacySets > 0) {
      el.createEl("p", {
        cls: "workout-program-archive-legacy",
        text:
          plan.legacySets === 1
            ? t("programs.preview.legacySetOne")
            : t("programs.preview.legacySets", { count: plan.legacySets }),
      });
    }

    if (plan.indexNotes.length > 0) {
      const index = this.createSection(
        el,
        t("programs.preview.indexNotes", { count: plan.indexNotes.length }),
      );
      const indexList = index.createEl("ul", { cls: "workout-program-archive-list" });
      for (const note of plan.indexNotes) {
        this.noteHead(
          indexList.createEl("li", { cls: "workout-program-archive-note" }),
          note.kind === "archive"
            ? t("programs.preview.indexCreate")
            : t("programs.preview.indexRewrite"),
          note.path,
        );
      }
    }

    if (plan.skipped.length > 0) {
      const skipped = this.createSection(
        el,
        t("programs.preview.skipped", { count: plan.skipped.length }),
      );
      const skippedList = skipped.createEl("ul", { cls: "workout-program-archive-list" });
      for (const entry of plan.skipped) {
        const item = skippedList.createEl("li", { cls: "workout-program-archive-skipped" });
        item.createSpan({ cls: "workout-program-archive-name", text: entry.path });
        item.createDiv({
          cls: "workout-program-archive-detail",
          text: t(`programs.preview.skipReasons.${entry.reason}`),
        });
      }
    }
  }

  /** The notes the plan creates, with their errors (only after a change behind the wizard's back) */
  private showDays(el: HTMLElement, plan: ArchivePlan): void {
    const section = this.createSection(
      el,
      t("programs.summary.create", { count: plan.days.length }),
    );
    if (plan.days.length === 0) {
      section.createEl("p", { text: t("programs.summary.noDays") });
      return;
    }
    const list = section.createEl("ul", { cls: "workout-program-archive-list" });
    for (const day of plan.days) {
      const item = list.createEl("li", { cls: "workout-program-archive-note" });
      this.noteHead(item, t("programs.summary.createTag"), day.path);
      for (const error of day.errors) {
        item.createDiv({
          cls: "workout-wizard-error",
          text: t(`programs.days.errors.${error}`, { folder: plan.sourceFolder }),
        });
      }
    }
  }

  private noteHead(item: HTMLElement, tag: string, name: string): void {
    const head = item.createDiv({ cls: "workout-program-archive-note-head" });
    head.createSpan({ cls: "workout-program-archive-tag", text: tag });
    head.createSpan({ cls: "workout-program-archive-name", text: name });
  }

  private say(...lines: string[]): void {
    const el = this.messageEl;
    if (!el) return;
    el.empty();
    for (const line of lines) el.createEl("p", { text: line });
  }
}

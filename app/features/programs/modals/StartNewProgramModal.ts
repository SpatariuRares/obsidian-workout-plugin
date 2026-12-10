import { App, Notice } from "obsidian";
import { ModalBase } from "@app/features/modals/base/ModalBase";
import { Button, BUTTONVARIANT } from "@app/components/atoms";
import type {
  ArchivePlan,
  ArchiveResult,
  PlanOptions,
  ProgramArchive,
} from "@app/services/programs/ProgramArchive";
import { ErrorUtils } from "@app/utils/ErrorUtils";
import { t } from "@app/i18n";

/**
 * "Start new program": the preview of the archive plan (destination first,
 * the notes that move, the ones left in place, the archive name), then
 * "Archive and start". It only draws the plan: ProgramArchive does the rest.
 */
export class StartNewProgramModal extends ModalBase {
  private plan: ArchivePlan | null = null;
  private planEl: HTMLElement | null = null;
  private messageEl: HTMLElement | null = null;
  private confirmBtn: HTMLButtonElement | undefined;
  /** The latest plan asked for wins when the name changes while one is read */
  private request = 0;

  constructor(
    app: App,
    private readonly archive: Pick<ProgramArchive, "plan" | "apply">,
  ) {
    super(app);
  }

  onOpen(): void {
    void this.load();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  /** Draws the modal around the plan for today's default name */
  async load(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("workout-modal", "workout-program-archive");
    contentEl.createEl("h2", { text: t("programs.preview.title") });
    this.planEl = contentEl.createDiv({ cls: "workout-program-archive-plan" });

    const plan = await this.readPlan();
    if (!plan) return;

    const nameInput = this.createTextInput(
      contentEl,
      t("programs.preview.archiveName"),
      plan.archiveName,
      plan.archiveName,
    );
    const indexToggle = this.createCheckboxField(
      contentEl,
      t("programs.preview.writeIndex"),
      plan.writeIndex,
    );
    const replan = () =>
      void this.readPlan({ archiveName: nameInput.value, writeIndex: indexToggle.checked });
    nameInput.addEventListener("input", replan);
    indexToggle.addEventListener("change", replan);
    this.messageEl = contentEl.createDiv({ cls: "workout-program-archive-message" });

    const { primary } = Button.createModalActions(contentEl, {
      primary: {
        text: t("programs.preview.confirm"),
        // Destructive: moves the notes and rewrites the log
        variant: BUTTONVARIANT.DANGER,
        onClick: () => this.confirm(),
      },
      onCancel: () => this.close(),
    });
    this.confirmBtn = primary;
    this.updateConfirm();
  }

  /** Reads the plan (with the preview's choices) and draws it; null when it can't be read */
  private async readPlan(options: PlanOptions = {}): Promise<ArchivePlan | null> {
    const request = ++this.request;
    try {
      const plan = await this.archive.plan(new Date(), options);
      if (request !== this.request) return null;
      this.show(plan);
      return plan;
    } catch (error) {
      this.planEl?.empty();
      this.planEl?.createEl("p", {
        text: t("programs.messages.error", { error: ErrorUtils.getErrorMessage(error) }),
      });
      return null;
    }
  }

  private show(plan: ArchivePlan): void {
    this.plan = plan;
    const el = this.planEl;
    if (!el) return;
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
      const head = item.createDiv({ cls: "workout-program-archive-note-head" });
      head.createSpan({ cls: "workout-program-archive-tag", text: t("programs.preview.move") });
      head.createSpan({ cls: "workout-program-archive-name", text: note.name });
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
        const head = indexList
          .createEl("li", { cls: "workout-program-archive-note" })
          .createDiv({ cls: "workout-program-archive-note-head" });
        head.createSpan({
          cls: "workout-program-archive-tag",
          text:
            note.kind === "archive"
              ? t("programs.preview.indexCreate")
              : t("programs.preview.indexRewrite"),
        });
        head.createSpan({ cls: "workout-program-archive-name", text: note.path });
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
    this.updateConfirm();
  }

  private updateConfirm(): void {
    if (!this.confirmBtn) return;
    const ready = !!this.plan && !this.plan.problem && this.plan.notes.length > 0;
    Button.setDisabled(this.confirmBtn, !ready);
  }

  private async confirm(): Promise<void> {
    const plan = this.plan;
    if (!plan || !this.confirmBtn) return;
    Button.setDisabled(this.confirmBtn, true);
    let result: ArchiveResult;
    try {
      result = await this.archive.apply(plan);
    } catch (error) {
      this.say(t("programs.messages.error", { error: ErrorUtils.getErrorMessage(error) }));
      this.updateConfirm();
      return;
    }
    this.report(result);
  }

  private report(result: ArchiveResult): void {
    switch (result.status) {
      case "done":
        new Notice(
          t("programs.messages.done", {
            count: result.moved.length,
            folder: result.archiveFolder,
          }),
        );
        this.close();
        return;
      case "stale":
        this.show(result.plan);
        this.say(t("programs.messages.stale"));
        return;
      case "nothing":
        this.show(result.plan);
        this.say(t("programs.messages.nothing"));
        return;
      case "failed": {
        const lines = [
          t("programs.messages.failed", { note: result.failedAt, error: result.error }),
        ];
        if (result.moved.length > 0) {
          lines.push(t("programs.preview.moved", { notes: result.moved.join(", ") }));
        }
        new Notice(lines.join("\n"));
        this.say(...lines);
        // The plan no longer matches the folder: a new preview first
        if (this.confirmBtn) Button.setDisabled(this.confirmBtn, true);
        return;
      }
    }
  }

  private say(...lines: string[]): void {
    const el = this.messageEl;
    if (!el) return;
    el.empty();
    for (const line of lines) el.createEl("p", { text: line });
  }
}

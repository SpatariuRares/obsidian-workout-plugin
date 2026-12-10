import { App, Notice } from "obsidian";
import { ModalBase } from "@app/features/modals/base/ModalBase";
import { WizardShell, type WizardStep } from "@app/features/modals/base/WizardShell";
import { Button, BUTTONVARIANT, DeleteButton, Icon } from "@app/components/atoms";
import { RowReorder } from "@app/features/common/ui/RowReorder";
import type {
  ArchivePlan,
  ArchiveResult,
  PlanOptions,
  ProgramArchive,
} from "@app/services/programs/ProgramArchive";
import type {
  BlockProblems,
  DayBlock,
  PlanDay,
  PlannedDay,
  SingleBlockType,
} from "@app/services/programs/ProgramDays";
import { isSingleBlock } from "@app/services/programs/ProgramDays";
import { blockSummary, warningText } from "@app/features/programs/business/blockSummary";
import { InsertSetsModal } from "@app/features/tables/modals/InsertSetsModal";
import { InsertChartModal } from "@app/features/charts/modals/InsertChartModal";
import { InsertTimerModal } from "@app/features/timer/modals/InsertTimerModal";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { ICONS } from "@app/constants/ui.constants";
import { DomUtils } from "@app/utils/DomUtils";
import { ErrorUtils } from "@app/utils/ErrorUtils";
import { t } from "@app/i18n";

type StepId = "archive" | "days" | "blocks" | "summary";

/** The blocks a form adds and edits (not the session and duration blocks) */
type FormBlock = Exclude<DayBlock, { type: SingleBlockType }>;

/** The "+" buttons of a day, in order, with their labels */
const ADD_BUTTONS: Array<[FormBlock["type"], string]> = [
  ["workout-sets", "programs.blocks.addExercise"],
  ["workout-chart", "programs.blocks.addChart"],
  ["workout-timer", "programs.blocks.addTimer"],
];

/** The "+" buttons of the blocks a day holds once, with their labels */
const SINGLE_BUTTONS: Array<[SingleBlockType, string]> = [
  ["workout-session", "programs.blocks.addSession"],
  ["workout-duration", "programs.blocks.addDuration"],
];

/**
 * "Start new program": a wizard of four steps. Archive shows the archive
 * plan (destination first, the notes that move, the ones left in place, the
 * archive name and the index toggle); Days names the new plan's days; Blocks
 * fills each day with the insert forms in pick mode; Summary shows the plan
 * recomputed with the days, and "Archive and start" applies it. It only
 * draws plans: ProgramArchive reads, checks and writes.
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
  private blocksEl: HTMLElement | null = null;
  private summaryEl: HTMLElement | null = null;
  private messageEl: HTMLElement | null = null;
  private dayIntroEl: HTMLElement | null = null;
  /** Per step, the latest plan asked for wins when the choices change while one is read */
  private requests: Record<"archive" | "summary", number> = { archive: 0, summary: 0 };
  private applying = false;
  /** The Blocks step's reordering, one per day's list */
  private reorders: RowReorder[] = [];

  constructor(
    app: App,
    private readonly archive: Pick<ProgramArchive, "plan" | "apply" | "checkDays">,
    /** What the sets, chart and timer forms need; without it the Blocks step only shows the blocks */
    private readonly plugin?: WorkoutPluginContext,
  ) {
    super(app);
  }

  onOpen(): void {
    void this.load();
  }

  onClose(): void {
    this.stopReorders();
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
        id: "blocks",
        label: label("blocks"),
        render: (panel) => {
          panel.createEl("p", { cls: "workout-program-days-intro", text: t("programs.blocks.intro") });
          this.blocksEl = panel.createDiv({ cls: "workout-program-blocks" });
        },
        onEnter: () => this.drawBlocks(),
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

  /** Reads the plan without days (with the step's choices) and draws it; null when it can't be read or a newer one was asked for */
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
      if (request !== this.requests[step]) return null;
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
        this.shell?.refreshHeader();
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

  /** The days checked against the Archive step's plan; null before it is read */
  private checkedDays(): PlannedDay[] | null {
    return this.archivePlan ? this.archive.checkDays(this.archivePlan, this.days) : null;
  }

  /** Each day's name errors (none before the Archive step's plan is read) */
  private dayErrors() {
    return this.checkedDays()?.map((day) => day.errors) ?? this.days.map(() => []);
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

  // Blocks step

  /** Each day with its blocks as rows, their warnings and the "+" buttons; `focusKey` is focused again */
  private drawBlocks(focusKey?: string): void {
    const el = this.blocksEl;
    if (!el) return;
    this.stopReorders();
    el.empty();
    if (this.days.length === 0) {
      el.createEl("p", { cls: "workout-program-days-none", text: t("programs.blocks.noDays") });
      return;
    }
    el.createEl("p", { cls: "workout-program-blocks-hint", text: t("programs.blocks.moveHint") });
    const checked = this.checkedDays();
    this.days.forEach((day, dayIndex) => {
      const dayEl = el.createDiv({ cls: "workout-program-blocks-day" });
      dayEl.createDiv({
        cls: "workout-program-blocks-day-name",
        text: day.name.trim() || t("programs.blocks.unnamed"),
      });
      if (day.blocks.length === 0) {
        dayEl.createEl("p", { cls: "workout-program-blocks-empty", text: t("programs.blocks.empty") });
      }
      // One list per day: a block never leaves its day
      const list = dayEl.createEl("ul", { cls: "workout-program-block-list" });
      const reorder = new RowReorder(list, {
        onReorder: (order, moved) => {
          this.setBlocks(dayIndex, (blocks) => order.map((key) => blocks[Number(key)]));
          this.drawBlocks(blockKey(dayIndex, order.indexOf(moved)));
        },
      });
      this.reorders.push(reorder);
      day.blocks.forEach((block, index) => {
        const planned = checked?.[dayIndex];
        const row = this.blockRow(list, dayIndex, index, block, planned?.blocks[index], planned?.problems[index]);
        reorder.attach(row, row.querySelector<HTMLElement>(".workout-program-block-grip") ?? row);
      });
      this.addButtons(dayEl, dayIndex, day);
    });
    if (focusKey) DomUtils.focusByKey(el, focusKey);
  }

  /** "+ Exercise", "+ Chart", "+ Timer" (with the forms), "+ Session" and "+ Duration" (once a day) */
  private addButtons(dayEl: HTMLElement, dayIndex: number, day: PlanDay): void {
    const actions = dayEl.createDiv({ cls: "workout-program-blocks-actions" });
    const addButton = (key: string) =>
      Button.create(actions, {
        text: t(key),
        variant: BUTTONVARIANT.SECONDARY,
        className: "workout-program-blocks-add",
      });
    if (this.plugin) {
      for (const [type, key] of ADD_BUTTONS) {
        Button.onClick(addButton(key), () => void this.addBlock(dayIndex, type));
      }
    }
    for (const [type, key] of SINGLE_BUTTONS) {
      const button = addButton(key);
      button.disabled = day.blocks.some((block) => block.type === type);
      Button.onClick(button, () => {
        if (this.days[dayIndex]?.blocks.some((block) => block.type === type)) return;
        this.setBlocks(dayIndex, (blocks) => [...blocks, { type }]);
        this.drawBlocks(blockKey(dayIndex, day.blocks.length));
      });
    }
  }

  /**
   * A block's row: grip, kind, what it names (as the plan writes it),
   * summary, ✎ and remove; a double click or Enter on the row edits it too
   * (not on the grip, and never for session and duration, which have no form)
   */
  private blockRow(
    list: HTMLElement,
    dayIndex: number,
    index: number,
    block: DayBlock,
    shown: DayBlock = block,
    problems?: BlockProblems,
  ): HTMLElement {
    const row = list.createEl("li", { cls: "workout-program-block", attr: { tabindex: "0" } });
    row.dataset.reorderKey = String(index);
    DomUtils.setFocusKey(row, blockKey(dayIndex, index));
    const head = row.createDiv({ cls: "workout-program-block-head" });
    // Dragged with mouse or finger; ↑/↓ on the focused row do it by keyboard
    const grip = head.createSpan({
      cls: "workout-program-block-grip",
      attr: { "aria-label": t("programs.blocks.move") },
    });
    Icon.create(grip, { name: ICONS.ACTIONS.DRAG });
    this.blockText(head, shown);

    if (this.plugin && !isSingleBlock(block.type)) {
      const edit = Button.create(head, {
        icon: ICONS.ACTIONS.EDIT,
        ariaLabel: t("programs.blocks.edit"),
        variant: BUTTONVARIANT.SECONDARY,
        className: "workout-program-block-edit clickable-icon",
      });
      Button.onClick(edit, () => void this.editBlock(dayIndex, index));
      row.addEventListener("dblclick", (event) => {
        if ((event.target as HTMLElement).closest("button, .workout-program-block-grip")) return;
        void this.editBlock(dayIndex, index);
      });
      row.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.target !== row) return;
        event.preventDefault();
        void this.editBlock(dayIndex, index);
      });
    }
    DeleteButton.create(head, {
      label: t("programs.blocks.remove"),
      onClick: () => {
        this.setBlocks(dayIndex, (blocks) => blocks.filter((_, i) => i !== index));
        this.drawBlocks();
      },
    });
    this.blockProblems(row, problems);
    return row;
  }

  /** Stops the drags of the rows about to be drawn anew */
  private stopReorders(): void {
    for (const reorder of this.reorders) reorder.destroy();
    this.reorders = [];
  }

  private blockText(parent: HTMLElement, block: DayBlock): void {
    const summary = blockSummary(block);
    parent.createSpan({ cls: "workout-program-block-kind", text: summary.kind });
    parent.createSpan({ cls: "workout-program-block-title", text: summary.title });
    parent.createSpan({ cls: "workout-program-block-summary", text: summary.detail });
  }

  /** A block's schema errors and warnings, under its row */
  private blockProblems(parent: HTMLElement, problems?: BlockProblems): void {
    for (const error of problems?.errors ?? []) {
      parent.createDiv({ cls: "workout-wizard-error", text: error });
    }
    for (const warning of problems?.warnings ?? []) {
      parent.createDiv({ cls: "workout-program-block-warning", text: warningText(warning) });
    }
  }

  private async addBlock(dayIndex: number, type: FormBlock["type"]): Promise<void> {
    const day = this.days[dayIndex];
    const block = await this.pickBlock(type);
    // The day may have gone while the form was open
    if (!block || this.days[dayIndex] !== day) return;
    this.setBlocks(dayIndex, (blocks) => [...blocks, block]);
    this.drawBlocks(blockKey(dayIndex, day.blocks.length));
  }

  /** Opens the block's form with its parameters: confirm replaces it in place, cancel keeps it */
  private async editBlock(dayIndex: number, index: number): Promise<void> {
    const current = formBlock(this.days[dayIndex]?.blocks[index]);
    if (!current) return;
    const block = await this.pickBlock(current.type, current);
    if (!block || this.days[dayIndex]?.blocks[index] !== current) return;
    this.setBlocks(dayIndex, (blocks) => blocks.map((b, i) => (i === index ? block : b)));
    this.drawBlocks(blockKey(dayIndex, index));
  }

  /** The block a form gives (null on cancel), opened with `current`'s parameters */
  private async pickBlock(type: FormBlock["type"], current?: FormBlock): Promise<FormBlock | null> {
    const plugin = this.plugin;
    if (!plugin) return null;
    switch (type) {
      case "workout-sets": {
        const prefill = current?.type === type ? current.params : undefined;
        const params = await InsertSetsModal.pick(this.app, plugin, prefill);
        return params ? { type, params } : null;
      }
      case "workout-chart": {
        const prefill = current?.type === type ? current.params : undefined;
        const params = await InsertChartModal.pick(this.app, plugin, prefill);
        return params ? { type, params } : null;
      }
      case "workout-timer": {
        const prefill = current?.type === type ? current.params : undefined;
        const params = await InsertTimerModal.pick(this.app, plugin, prefill);
        return params ? { type, params } : null;
      }
    }
  }

  private setBlocks(dayIndex: number, change: (blocks: DayBlock[]) => DayBlock[]): void {
    const day = this.days[dayIndex];
    this.days[dayIndex] = { ...day, blocks: change(day.blocks) };
  }

  // Summary step

  private async readSummaryPlan(): Promise<void> {
    this.summaryPlan = null;
    this.say();
    const el = this.summaryEl;
    el?.empty();
    el?.createEl("p", { text: t("programs.summary.loading") });
    const days = this.days.map((day) => ({ name: day.name, blocks: day.blocks }));
    const plan = await this.readPlan("summary", { ...this.choices(), days }, el);
    // null is also an older request's answer: the latest one's plan stays
    if (plan) this.summaryPlan = plan;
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
      const blocks = item.createEl("ul", { cls: "workout-program-summary-blocks" });
      day.blocks.forEach((block, index) => {
        const row = blocks.createEl("li", { cls: "workout-program-summary-block" });
        this.blockText(row.createDiv({ cls: "workout-program-block-head" }), block);
        this.blockProblems(row, day.problems[index]);
      });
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

/** The block when a form edits it; null for session and duration (no parameters) */
function formBlock(block: DayBlock | undefined): FormBlock | null {
  return block && !isSingleBlock(block.type) ? (block as FormBlock) : null;
}

/** The focus key of a block row, to focus it again after the step is drawn anew */
function blockKey(dayIndex: number, index: number): string {
  // eslint-disable-next-line i18next/no-literal-string -- a DOM key, not UI text
  return `block-${dayIndex}-${index}`;
}

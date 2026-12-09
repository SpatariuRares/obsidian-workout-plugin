import { App, Notice, type TFile } from "obsidian";
import type { NameConflict } from "@app/services/exercise/ExerciseLibrary";
import { ModalBase } from "@app/features/modals/base/ModalBase";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { Button, BUTTONVARIANT } from "@app/components/atoms";
import { StringUtils } from "@app/utils/StringUtils";
import { ErrorUtils } from "@app/utils/ErrorUtils";
import {
  findNameMismatches,
  type MismatchEntry,
} from "@app/features/modals/exercise/logic/findNameMismatches";
import {
  orphanLogNames,
  type OrphanLogName,
} from "@app/features/modals/exercise/logic/unmatchedExerciseName";
import { addAliasToPage } from "@app/services/exercise/ExercisePageAliases";
import { UnmatchedExerciseModal } from "@app/features/modals/exercise/UnmatchedExerciseModal";
import { ConfirmModal } from "@app/features/modals/common/ConfirmModal";
import { t } from "@app/i18n";
import { CardTable } from "@app/components/molecules";

/** Stands for {pages} in a translation, split out to put links there */
const PAGES_SLOT = "\u0000";

/**
 * Modal for auditing exercise file names against CSV entries
 * Identifies mismatches and provides fuzzy matching with similarity scores
 */
export class AuditExerciseNamesModal extends ModalBase {
  private plugin: WorkoutPluginContext;
  private mismatches: MismatchEntry[] = [];
  private conflicts: NameConflict[] = [];
  private orphans: OrphanLogName[] = [];
  private contentContainer: HTMLElement | null = null;

  constructor(app: App, plugin: WorkoutPluginContext) {
    super(app);
    this.plugin = plugin;
  }

  async onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("workout-modal");

    // Title
    contentEl.createEl("h2", {
      text: t("modal.titles.auditExerciseNames"),
    });

    // Main container
    this.contentContainer = contentEl.createDiv({
      cls: "workout-charts-form",
    });

    // Show loading message
    this.contentContainer.createEl("p", {
      text: t("modal.notices.auditScanning"),
    });

    // Scan for mismatches
    await this.scanExerciseFiles();

    // Re-render with results
    this.renderResults();
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }

  /**
   * Compares the exercise pages with the exercise names in the log
   */
  private async scanExerciseFiles(): Promise<void> {
    this.mismatches = [];
    this.conflicts = [];
    this.orphans = [];

    try {
      const library = this.plugin.getExerciseLibrary();
      this.conflicts = library.conflicts();
      const logData = await this.plugin.getWorkoutLogData();
      const logNames = logData.map((log) => log.exercise);
      this.mismatches = findNameMismatches(library.pages(), logNames);
      this.orphans = orphanLogNames(library, logNames);
    } catch (error) {
      const errorMessage = ErrorUtils.getErrorMessage(error);
      new Notice(
        t("modal.notices.auditScanError", { error: errorMessage }),
      );
    }
  }

  /**
   * Renders the audit results
   */
  private renderResults(): void {
    if (!this.contentContainer) return;

    this.contentContainer.empty();
    this.renderConflicts(this.contentContainer);
    this.renderOrphans(this.contentContainer);

    // If no mismatches, show success message
    if (this.mismatches.length === 0) {
      this.contentContainer.createEl("p", {
        text: t("modal.notices.auditNoMismatches"),
        cls: "workout-audit-success",
      });
      return;
    }

    // Show mismatch count
    this.contentContainer.createEl("p", {
      text: t("modal.notices.auditMismatchCount", {
        count: this.mismatches.length,
      }),
    });

    // Create table
    const tableContainer = this.contentContainer.createDiv({
      cls: "workout-audit-table-container",
    });

    const table = tableContainer.createEl("table", {
      cls: "workout-audit-table",
    });

    // Table header
    const thead = table.createEl("thead");
    const headerRow = thead.createEl("tr");
    headerRow.createEl("th", {
      text: t("modal.fileName"),
    });
    headerRow.createEl("th", {
      text: t("modal.csvExercise"),
    });
    headerRow.createEl("th", {
      text: t("modal.similarity"),
    });
    headerRow.createEl("th", { text: t("modal.status") });
    headerRow.createEl("th", { text: t("modal.labels.actions") });

    // Table body
    const tbody = table.createEl("tbody");
    for (const mismatch of this.mismatches) {
      const row = tbody.createEl("tr");

      const fileCell = row.createEl("td");
      this.fileLink(fileCell, mismatch.file);
      if (mismatch.canonicalName !== mismatch.fileName) {
        fileCell.createSpan({
          text: ` (${mismatch.canonicalName})`,
          cls: "workout-text-muted",
        });
      }

      // Closest match
      row.createEl("td", {
        text:
          mismatch.closestMatch ||
          t("modal.notices.auditNoMatchFound"),
      });

      // Similarity score
      row.createEl("td", { text: `${mismatch.score}%` });

      // Status with color coding
      const statusCell = row.createEl("td");
      let statusClass = "workout-audit-status-red";
      let statusText = t("modal.auditStatusNoMatch");

      if (mismatch.score === 100) {
        statusClass = "workout-audit-status-green";
        statusText = t("modal.auditStatusExactMatch");
      } else if (mismatch.score >= 70) {
        statusClass = "workout-audit-status-yellow";
        statusText = t("modal.auditStatusCloseMatch");
      } else if (mismatch.score > 0) {
        statusClass = "workout-audit-status-yellow";
        statusText = t("modal.auditStatusPartialMatch");
      }

      statusCell.createSpan({
        text: statusText,
        cls: statusClass,
      });

      // Actions cell with Rename in CSV and Rename File buttons
      const actionsCell = row.createEl("td");
      actionsCell.addClasses([
        "workout-flex",
        "workout-items-center",
        "workout-gap-2",
      ]);

      // Only show rename buttons if there's a valid match to rename to
      if (mismatch.closestMatch && mismatch.score > 0) {
        const renameInCSVButton = Button.create(actionsCell, {
          text: t("modal.buttons.renameInCsv"),
          className: "mod-cta",
          ariaLabel: t("modal.buttons.renameInCsv"),
          variant: BUTTONVARIANT.SECONDARY,
        });
        Button.onClick(renameInCSVButton, () => {
          this.handleRenameInCSV(mismatch);
        });

        const renameFileButton = Button.create(actionsCell, {
          text: t("modal.buttons.renameFile"),
          variant: BUTTONVARIANT.SECONDARY,
          ariaLabel: t("modal.buttons.renameFile"),
        });
        Button.onClick(renameFileButton, () => {
          this.handleRenameFile(mismatch);
        });
      }
    }
  }

  /**
   * Lists the names more than one page claims (they find no page), each
   * with links to the pages, so the user keeps it on one of them
   */
  private renderConflicts(parent: HTMLElement): void {
    if (this.conflicts.length === 0) return;

    const section = parent.createDiv({
      cls: "workout-audit-section workout-audit-conflicts",
    });
    section.createEl("p", {
      text: t("modal.notices.auditConflictCount", {
        count: this.conflicts.length,
      }),
      cls: "workout-audit-conflicts-title",
    });
    const list = section.createEl("ul");
    for (const conflict of this.conflicts) {
      const item = list.createEl("li");
      // One sentence, the page links where the translation puts {pages}
      const [before, after = ""] = t("modal.notices.auditConflictItem", {
        name: conflict.name,
        pages: PAGES_SLOT,
      }).split(PAGES_SLOT);
      item.appendText(before);
      conflict.pages.forEach((page, i) => {
        if (i > 0) item.appendText(", ");
        this.fileLink(item, page.file);
      });
      item.appendText(after);
    }
  }

  /**
   * Lists the names sets are logged under that find no page (not even by
   * alias), each with the action to add it as an alias of a page
   */
  private renderOrphans(parent: HTMLElement): void {
    if (this.orphans.length === 0) return;

    const section = parent.createDiv({
      cls: "workout-audit-section workout-audit-orphans",
    });
    section.createEl("p", {
      text: t("modal.notices.auditOrphanCount", { count: this.orphans.length }),
      cls: "workout-audit-orphans-title",
    });
    CardTable.create<OrphanLogName>(section, {
      columns: [
        {
          label: t("modal.auditOrphanName"),
          render: (cell, orphan) => cell.setText(orphan.name),
        },
        {
          label: t("modal.auditOrphanSetCount"),
          className: "workout-text-muted",
          render: (cell, orphan) =>
            cell.setText(
              orphan.sets === 1
                ? t("modal.notices.auditOrphanSetOne")
                : t("modal.notices.auditOrphanSets", { count: orphan.sets }),
            ),
        },
        {
          label: t("modal.labels.actions"),
          render: (cell, orphan) => {
            const button = Button.create(cell, {
              text: t("unmatchedExercise.addAlias"),
              ariaLabel: t("unmatchedExercise.addAlias"),
              variant: BUTTONVARIANT.SECONDARY,
            });
            Button.onClick(button, () => {
              void this.addOrphanAsAlias(orphan);
            });
          },
        },
      ],
      rows: this.orphans,
    });
  }

  /**
   * Asks which page the name is another name for and adds it as that page's
   * alias. The logged sets keep their name; the name leaves the list.
   */
  private async addOrphanAsAlias(orphan: OrphanLogName): Promise<void> {
    const library = this.plugin.getExerciseLibrary();
    const choice = await UnmatchedExerciseModal.ask(this.app, library, orphan.name, {
      aliasOnly: true,
    });
    if (choice?.action !== "alias") return;
    try {
      await addAliasToPage(this.app, choice.page.file, orphan.name);
      new Notice(
        t("modal.notices.auditOrphanAliasAdded", {
          name: orphan.name,
          page: choice.page.file.basename,
        }),
      );
      this.orphans = this.orphans.filter((o) => o !== orphan);
      this.renderResults();
    } catch (error) {
      new Notice(
        t("modal.notices.auditOrphanAliasError", {
          error: ErrorUtils.getErrorMessage(error),
        }),
      );
    }
  }

  /** A link that opens the file, labelled with its name */
  private fileLink(parent: HTMLElement, file: TFile): void {
    const link = parent.createEl("a", { text: file.basename, href: "#" });
    link.addEventListener("click", (e) => {
      e.preventDefault();
      void this.app.workspace.openLinkText(file.path, "", false);
    });
  }

  /**
   * Handles renaming an exercise in the CSV
   */
  private handleRenameInCSV(mismatch: MismatchEntry): void {
    const oldName = mismatch.closestMatch;
    const newName = StringUtils.capitalize(mismatch.canonicalName);

    new ConfirmModal(
      this.app,
      t("modal.notices.auditConfirmRenameFile", { oldName, newName }),
      async () => {
        try {
          const count = await this.plugin.renameExercise(
            oldName,
            newName,
          );
          new Notice(
            t("modal.notices.auditRenameSuccess", { count }),
          );
          await this.scanExerciseFiles();
          this.renderResults();
        } catch (error) {
          new Notice(
            t("modal.notices.auditRenameError", {
              error: ErrorUtils.getErrorMessage(error),
            }),
          );
        }
      },
    ).open();
  }

  /**
   * Handles renaming an exercise file to match the CSV
   */
  private handleRenameFile(mismatch: MismatchEntry): void {
    const oldFileName = mismatch.fileName;
    const newFileName = StringUtils.capitalize(mismatch.closestMatch);

    new ConfirmModal(
      this.app,
      t("modal.notices.auditConfirmRenameFile", {
        oldName: oldFileName,
        newName: newFileName,
      }),
      async () => {
        try {
          await this.app.fileManager.processFrontMatter(
            mismatch.file,
            (frontmatter: Record<string, unknown>) => {
              if (typeof frontmatter.exercise_name === "string") {
                frontmatter.exercise_name = newFileName;
              } else if (
                typeof frontmatter.nome_esercizio === "string"
              ) {
                frontmatter.nome_esercizio = newFileName;
              }
            },
          );

          const oldPath = mismatch.file.path;
          const newPath = oldPath.replace(
            `${oldFileName}.md`,
            `${newFileName}.md`,
          );
          await this.app.vault.rename(mismatch.file, newPath);

          new Notice(t("modal.notices.auditRenameFileSuccess"));
          await this.scanExerciseFiles();
          this.renderResults();
        } catch (error) {
          new Notice(
            t("modal.notices.auditRenameFileError", {
              error: ErrorUtils.getErrorMessage(error),
            }),
          );
        }
      },
    ).open();
  }
}

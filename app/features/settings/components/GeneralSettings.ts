import { openGettingStartedGuide } from "@app/services/examples/GettingStartedGuide";
import {
  App,
  Setting,
  normalizePath,
  Notice,
  TFolder,
} from "obsidian";
import { t } from "@app/i18n";
import type { DefinitionItem } from "@app/features/settings/settingDefinitionTypes";
import { FolderSuggest } from "@app/features/common/suggest/FolderSuggest";
import { ConfirmModal } from "@app/features/modals/common/ConfirmModal";
import { WhatsNewModal } from "@app/features/modals/common/WhatsNewModal";
import { allReleaseNotes } from "@app/services/onboarding/WhatsNew";
import type {
  EventBusPort,
  WorkoutPluginContext,
} from "@app/types/PluginPorts";
import { ErrorUtils } from "@app/utils/ErrorUtils";
import { isWeightUnit } from "@app/utils/WeightUnitUtils";
import { changeWeightUnit } from "@app/features/settings/business/changeWeightUnit";
import { announceDataPathChange } from "@app/features/settings/business/announceDataPathChange";

/** Wait for typing to stop before views reload from a new path */
const PATH_CHANGE_DELAY_MS = 600;
const MCP_SERVER_URL = "https://github.com/SpatariuRares/workout-planner-mcp";

export class GeneralSettings {
  private csvPathValidationTimer: number | null = null;
  /** Pending path changes: the value before the first keystroke, and the timer */
  private pathChanges = new Map<
    "csvLogFilePath" | "exerciseFolderPath",
    { previousValue: string; timer: number }
  >();

  constructor(
    private app: App,
    private plugin: WorkoutPluginContext & EventBusPort,
  ) {}

  definitions(): DefinitionItem[] {
    return [
      {
        // Paths and unit
        type: "group",
        heading: t("settings.sections.setupAndData"),
        items: [
          {
            name: t("settings.labels.csvPath"),
            desc: t("settings.descriptions.csvFolder"),
            render: (setting) => this.renderCsvPath(setting),
          },
          {
            name: t("settings.labels.exerciseFolder"),
            desc: t("settings.descriptions.exerciseFolder"),
            render: (setting) => this.renderExerciseFolder(setting),
          },
          {
            name: t("settings.labels.weightUnit"),
            desc: t("settings.descriptions.weightUnit"),
            render: (setting) => this.renderWeightUnit(setting),
          },
          {
            name: t("settings.labels.weeklyGoal"),
            desc: t("settings.descriptions.weeklyGoal"),
            render: (setting) => this.renderWeeklyGoal(setting),
          },
          {
            name: t("settings.labels.showProgramWeek"),
            desc: t("settings.descriptions.showProgramWeek"),
            render: (setting) => this.renderShowProgramWeek(setting),
          },
        ],
      },
      {
        type: "group",
        heading: t("settings.sections.csvManagement"),
        items: [
          {
            name: t("settings.labels.setupCSV"),
            desc: t("settings.descriptions.setupCSV"),
            render: (setting) => this.renderSetupCsv(setting),
          },
        ],
      },
      {
        type: "group",
        heading: t("settings.sections.gettingStarted"),
        items: [
          {
            name: t("commands.openGettingStartedGuide"),
            desc: t("examples.gettingStarted.openGuideDesc"),
            render: (setting) => this.renderGettingStarted(setting),
          },
          {
            name: t("commands.showWhatsNew"),
            desc: t("settings.descriptions.showWhatsNew"),
            render: (setting) => this.renderWhatsNew(setting),
          },
          {
            name: t("settings.mcpServer.name"),
            desc: t("settings.mcpServer.desc"),
            render: (setting) => this.renderMcpServer(setting),
          },
        ],
      },
    ];
  }

  private renderCsvPath(setting: Setting): void {
    setting.addText((text) => {
      new FolderSuggest(this.app, text.inputEl);
      const currentPath = this.plugin.settings.csvLogFilePath;
      const lastSlash = currentPath.lastIndexOf("/");
      const folderPath =
        lastSlash > 0 ? currentPath.substring(0, lastSlash) : "";

      text
        .setPlaceholder(t("forms.enterCsvPath"))
        .setValue(folderPath)
        .onChange(async (value) => {
          const folder = normalizePath(value);
          this.announcePathChangeLater("csvLogFilePath");
          this.plugin.settings.csvLogFilePath = `${folder}/workout_logs.csv`;
          await this.plugin.saveSettings();
          this.scheduleCsvPathValidation(
            value.trim(),
            csvPathWarning,
          );
        });
    });
    const csvPathWarning = setting.controlEl.createDiv({
      cls: "workout-setting-error",
    });
    csvPathWarning.setCssProps({
      display: "none",
    });
  }

  private renderExerciseFolder(setting: Setting): void {
    setting.addText((text) => {
      new FolderSuggest(this.app, text.inputEl);
      text
        .setPlaceholder(t("forms.enterFolderPath"))
        .setValue(this.plugin.settings.exerciseFolderPath)
        .onChange(async (value) => {
          this.announcePathChangeLater("exerciseFolderPath");
          this.plugin.settings.exerciseFolderPath =
            normalizePath(value);
          await this.plugin.saveSettings();
        });
    });
  }

  private renderWeightUnit(setting: Setting): void {
    setting.addDropdown((dropdown) =>
      dropdown
        .addOption("kg", t("settings.options.weightUnit.kg"))
        .addOption("lb", t("settings.options.weightUnit.lb"))
        .setValue(this.plugin.settings.weightUnit)
        .onChange(async (value) => {
          const previousValue = this.plugin.settings.weightUnit;
          if (!isWeightUnit(value) || value === previousValue) return;
          try {
            await changeWeightUnit(this.plugin, previousValue, value);
          } catch (error) {
            dropdown.setValue(previousValue);
            new Notice(
              t("settings.messages.weightUnitChangeFailed", {
                error: ErrorUtils.getErrorMessage(error),
              }),
            );
          }
        }),
    );
  }

  private renderWeeklyGoal(setting: Setting): void {
    setting.addDropdown((dropdown) => {
      for (let days = 1; days <= 7; days++) {
        dropdown.addOption(String(days), String(days));
      }
      dropdown
        .setValue(String(this.plugin.settings.weeklyGoal))
        .onChange(async (value) => {
          const previousValue = this.plugin.settings.weeklyGoal;
          const newValue = Number(value);
          this.plugin.settings.weeklyGoal = newValue;
          await this.plugin.saveSettings();
          // Dashboards count their streaks again
          this.plugin.eventBus.emit({
            type: "settings:changed",
            payload: { key: "weeklyGoal", previousValue, newValue },
          });
        });
    });
  }

  private renderShowProgramWeek(setting: Setting): void {
    setting.addToggle((toggle) =>
      toggle
        .setValue(this.plugin.settings.showProgramWeek)
        .onChange(async (value) => {
          const previousValue = this.plugin.settings.showProgramWeek;
          this.plugin.settings.showProgramWeek = value;
          await this.plugin.saveSettings();
          // Sets and session cards draw again, with or without the week
          this.plugin.eventBus.emit({
            type: "settings:changed",
            payload: { key: "showProgramWeek", previousValue, newValue: value },
          });
        }),
    );
  }

  private renderSetupCsv(setting: Setting): void {
    setting.addButton((button) =>
      button
        .setButtonText(t("settings.buttons.createFiles"))
        .onClick(async () => {
          try {
            // Create workout log CSV
            await this.plugin.createCSVLogFile();

            // Create muscle tags CSV
            await this.handleCreateMuscleTagsCsv();

            new Notice(t("settings.messages.csvFilesCreated"));
          } catch (error) {
            const errorMessage = ErrorUtils.getErrorMessage(error);
            new Notice(
              t("messages.errors.csvFilesError", {
                error: errorMessage,
              }),
            );
          }
        }),
    );
  }

  /** The release notes the plugin shows once after an update, all of them. */
  private renderWhatsNew(setting: Setting): void {
    setting.addButton((button) =>
      button
        .setButtonText(t("settings.buttons.showWhatsNew"))
        .onClick(() => {
          new WhatsNewModal(this.app, allReleaseNotes()).open();
        }),
    );
  }

  /** The MCP server is its own repository, downloaded only by who wants it */
  private renderMcpServer(setting: Setting): void {
    setting.addButton((button) =>
      button
        .setButtonText(t("settings.buttons.downloadMcpServer"))
        .onClick(() => {
          // eslint-disable-next-line i18next/no-literal-string -- Browser target and flags, not UI text.
          window.open(MCP_SERVER_URL, "_blank", "noopener,noreferrer");
        }),
    );
  }

  /** Opens the same page as first-run onboarding. */
  private renderGettingStarted(setting: Setting): void {
    setting.addButton((button) =>
      button
        .setButtonText(t("commands.openGettingStartedGuide"))
        .onClick(async () => {
          await openGettingStartedGuide(this.plugin);
        }),
    );
  }

  /**
   * Call before writing a new path. Once typing stops, views reload from
   * the new place (see announceDataPathChange). The path is saved on every
   * keystroke as before.
   */
  private announcePathChangeLater(
    key: "csvLogFilePath" | "exerciseFolderPath",
  ): void {
    const pending = this.pathChanges.get(key);
    if (pending) window.clearTimeout(pending.timer);
    const previousValue =
      pending?.previousValue ?? this.plugin.settings[key];
    const timer = window.setTimeout(() => {
      this.pathChanges.delete(key);
      announceDataPathChange(this.plugin, key, previousValue);
    }, PATH_CHANGE_DELAY_MS);
    this.pathChanges.set(key, { previousValue, timer });
  }

  private scheduleCsvPathValidation(
    folderValue: string,
    warningEl: HTMLElement,
  ): void {
    if (this.csvPathValidationTimer !== null) {
      window.clearTimeout(this.csvPathValidationTimer);
    }
    this.csvPathValidationTimer = window.setTimeout(() => {
      this.csvPathValidationTimer = null;
      if (!folderValue) {
        warningEl.textContent = t("settings.validation.csvPathEmpty");
        warningEl.addClass("is-visible");
        return;
      }
      const folder = normalizePath(folderValue);
      const exists =
        this.app.vault.getAbstractFileByPath(folder) instanceof
        TFolder;
      if (!exists) {
        warningEl.textContent = t(
          "settings.validation.csvFolderNotFound",
        );
        warningEl.addClass("is-visible");
      } else {
        warningEl.removeClass("is-visible");
      }
    }, 300);
  }

  /**
   * Handles the creation of the muscle tags CSV file.
   * If the file already exists, prompts for confirmation before overwriting.
   */
  private async handleCreateMuscleTagsCsv(): Promise<void> {
    const muscleTagService = this.plugin.getMuscleTagService();

    try {
      const exists = await muscleTagService.csvExists();

      if (exists) {
        // File exists, show confirmation modal
        new ConfirmModal(
          this.app,
          t("settings.descriptions.confirmOverwriteMuscleTags"),
          async () => {
            // User confirmed, overwrite by saving default tags
            await this.createMuscleTagsCsvWithDefaults();
          },
        ).open();
      } else {
        // File doesn't exist, create it directly
        await muscleTagService.createDefaultCsv();
        this.plugin.triggerMuscleTagRefresh();
        new Notice(t("settings.messages.csvFilesCreated"));
      }
    } catch (error) {
      const errorMessage = ErrorUtils.getErrorMessage(error);
      new Notice(
        t("messages.errors.muscleTagsCsvError", {
          error: errorMessage,
        }),
      );
    }
  }

  /**
   * Creates the muscle tags CSV file with default values, overwriting any existing file.
   */
  private async createMuscleTagsCsvWithDefaults(): Promise<void> {
    const muscleTagService = this.plugin.getMuscleTagService();
    const { defaultTagMap } =
      await import("@app/constants/muscles.constants");
    const defaultTags = new Map(Object.entries(defaultTagMap()));

    try {
      await muscleTagService.saveTags(defaultTags);
      this.plugin.triggerMuscleTagRefresh();
      new Notice(t("settings.messages.csvFilesCreated"));
    } catch (error) {
      const errorMessage = ErrorUtils.getErrorMessage(error);
      new Notice(
        t("messages.errors.muscleTagsCsvError", {
          error: errorMessage,
        }),
      );
    }
  }
}

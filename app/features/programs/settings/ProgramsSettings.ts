import type { App, Setting } from "obsidian";
import { t } from "@app/i18n";
import { PathUtils } from "@app/utils/PathUtils";
import { betaEnabled, START_NEW_PROGRAM } from "@app/services/features/BetaFeatures";
import type { DefinitionItem } from "@app/features/settings/settingDefinitionTypes";
import { FolderSuggest } from "@app/features/common/suggest/FolderSuggest";
import type { SettingsPort } from "@app/types/PluginPorts";
import {
  DEFAULT_ARCHIVE_NAME_PATTERN,
  noteSetting,
} from "@app/services/programs/ProgramArchive";

/** Settings → Programs: where "Start new program" reads and archives notes */
export class ProgramsSettings {
  constructor(
    private app: App,
    private plugin: SettingsPort,
  ) {}

  /** None while the beta `startNewProgram` is off (Settings → Beta features) */
  definitions(): DefinitionItem[] {
    if (!betaEnabled(this.plugin.settings, START_NEW_PROGRAM)) return [];
    return [
      {
        type: "group",
        heading: t("settings.sections.programs"),
        items: [
          {
            name: t("programs.settings.currentFolder.name"),
            desc: t("programs.settings.currentFolder.desc"),
            render: (setting) => this.renderFolder(setting, "currentProgramFolder"),
          },
          {
            name: t("programs.settings.archiveFolder.name"),
            desc: t("programs.settings.archiveFolder.desc"),
            render: (setting) => this.renderFolder(setting, "programArchiveFolder"),
          },
          {
            name: t("programs.settings.namePattern.name"),
            desc: t("programs.settings.namePattern.desc"),
            render: (setting) => this.renderNamePattern(setting),
          },
          {
            name: t("programs.settings.indexNote.name"),
            desc: t("programs.settings.indexNote.desc"),
            render: (setting) => this.renderIndexNote(setting),
          },
          {
            name: t("programs.settings.writeIndex.name"),
            desc: t("programs.settings.writeIndex.desc"),
            render: (setting) => this.renderWriteIndex(setting),
          },
        ],
      },
    ];
  }

  private renderFolder(
    setting: Setting,
    key: "currentProgramFolder" | "programArchiveFolder",
  ): void {
    setting.addText((text) => {
      new FolderSuggest(this.app, text.inputEl);
      text
        .setPlaceholder(t("forms.enterFolderPath"))
        .setValue(this.plugin.settings[key])
        .onChange(async (value) => {
          this.plugin.settings[key] = PathUtils.vaultPath(value);
          await this.plugin.saveSettings();
        });
    });
  }

  private renderWriteIndex(setting: Setting): void {
    setting.addToggle((toggle) =>
      toggle.setValue(this.plugin.settings.writeProgramIndex).onChange(async (value) => {
        this.plugin.settings.writeProgramIndex = value;
        await this.plugin.saveSettings();
      }),
    );
  }

  private renderIndexNote(setting: Setting): void {
    setting.addText((text) =>
      text
        .setPlaceholder(t("programs.settings.indexNote.placeholder"))
        .setValue(this.plugin.settings.programIndexNote)
        .onChange(async (value) => {
          this.plugin.settings.programIndexNote = noteSetting(value);
          await this.plugin.saveSettings();
        }),
    );
  }

  private renderNamePattern(setting: Setting): void {
    setting.addText((text) =>
      text
        .setPlaceholder(DEFAULT_ARCHIVE_NAME_PATTERN)
        .setValue(this.plugin.settings.programArchiveNamePattern)
        .onChange(async (value) => {
          this.plugin.settings.programArchiveNamePattern =
            value.trim() || DEFAULT_ARCHIVE_NAME_PATTERN;
          await this.plugin.saveSettings();
        }),
    );
  }
}

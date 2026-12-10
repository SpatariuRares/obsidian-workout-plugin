import type { App, Setting } from "obsidian";
import { t } from "@app/i18n";
import type { DefinitionItem } from "@app/features/settings/settingDefinitionTypes";
import { FolderSuggest } from "@app/features/common/suggest/FolderSuggest";
import type { SettingsPort } from "@app/types/PluginPorts";
import {
  DEFAULT_ARCHIVE_NAME_PATTERN,
  folderSetting,
} from "@app/services/programs/ProgramArchive";

/** Settings → Programs: where "Start new program" reads and archives notes */
export class ProgramsSettings {
  constructor(
    private app: App,
    private plugin: SettingsPort,
  ) {}

  definitions(): DefinitionItem[] {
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
          this.plugin.settings[key] = folderSetting(value);
          await this.plugin.saveSettings();
        });
    });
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

/** @jest-environment jsdom */
import { mockSettingNamed } from "obsidian";
import { renderSettingDefinitions } from "@app/features/settings/renderSettingDefinitions";
import { ProgramsSettings } from "@app/features/programs/settings/ProgramsSettings";
import { DEFAULT_SETTINGS } from "@app/constants/defaults.constants";
import { t } from "@app/i18n";

jest.mock("@app/features/common/suggest/FolderSuggest", () => ({
  FolderSuggest: jest.fn(),
}));

function setup(betaFeatures: Record<string, boolean> = { startNewProgram: true }) {
  const plugin = {
    settings: { ...DEFAULT_SETTINGS, betaFeatures },
    saveSettings: jest.fn().mockResolvedValue(undefined),
  };
  const container = document.createElement("div");
  renderSettingDefinitions(
    container,
    new ProgramsSettings({} as never, plugin as never).definitions(),
  );
  const type = (name: string, value: string) =>
    mockSettingNamed(container, name).component("text").change(value as never);
  return { plugin, container, type };
}

describe("ProgramsSettings", () => {
  it("draws nothing while the beta startNewProgram is off", () => {
    const { container } = setup({ startNewProgram: false });

    expect(container.textContent).not.toContain(t("settings.sections.programs"));
  });

  it("draws a Programs group with the three settings", () => {
    const { container } = setup();

    expect(container.textContent).toContain(t("settings.sections.programs"));
    for (const key of ["currentFolder", "archiveFolder", "namePattern"]) {
      expect(container.textContent).toContain(t(`programs.settings.${key}.name`));
    }
  });

  it("starts with no current-program folder and the date as archive name", () => {
    expect(DEFAULT_SETTINGS.currentProgramFolder).toBe("");
    expect(DEFAULT_SETTINGS.programArchiveNamePattern).toBe("{date}");
  });

  it("saves each setting as typed, folders normalized", async () => {
    const { plugin, type } = setup();

    await type(t("programs.settings.currentFolder.name"), "Workouts/Current/");
    await type(t("programs.settings.archiveFolder.name"), " Workouts/Archive ");
    await type(t("programs.settings.namePattern.name"), "Program {date}");

    expect(plugin.settings).toMatchObject({
      currentProgramFolder: "Workouts/Current",
      programArchiveFolder: "Workouts/Archive",
      programArchiveNamePattern: "Program {date}",
    });
    expect(plugin.saveSettings).toHaveBeenCalledTimes(3);
  });

  it("saves the current index note as a note path and the write-index toggle, off by default", async () => {
    const { plugin, container, type } = setup();
    expect(plugin.settings).toMatchObject({ programIndexNote: "", writeProgramIndex: false });

    await type(t("programs.settings.indexNote.name"), " Programs/Current ");
    await mockSettingNamed(container, t("programs.settings.writeIndex.name"))
      .component("toggle")
      .change(true as never);

    expect(plugin.settings).toMatchObject({
      programIndexNote: "Programs/Current.md",
      writeProgramIndex: true,
    });
    await type(t("programs.settings.indexNote.name"), "  ");
    expect(plugin.settings.programIndexNote).toBe("");
  });

  it("puts the date back when the name pattern is cleared", async () => {
    const { plugin, type } = setup();

    await type(t("programs.settings.namePattern.name"), "  ");

    expect(plugin.settings.programArchiveNamePattern).toBe("{date}");
  });
});

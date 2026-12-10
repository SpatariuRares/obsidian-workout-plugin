# Settings feature notes

Loaded when working under `app/features/settings/`. Project-wide rules stay in the root `CLAUDE.md`.

## Adding or changing a setting

The settings tab is declarative (Obsidian 1.13+ settings search). Every row comes from `getSettingDefinitions()` in `WorkoutChartsSettings.ts`, built from each section's `definitions()`; if that returns a non-empty array Obsidian never calls `display()`, so **no row may exist outside the definitions**. Older Obsidian (minAppVersion is 1.6.6) calls `display()`, which draws the same definitions through `renderSettingDefinitions`.

- Add a row as `{ name, desc, render: (setting) => setting.addToggle(...) }` in a section's `definitions()`. Obsidian 1.13 calls whatever `render` returns as the row's cleanup; `getSettingDefinitions()` wraps every render (`withoutRenderResult`) so the returned `Setting` is dropped. Don't hand definitions to Obsidian any other way. Build definitions with the local types in `settingDefinitionTypes.ts`, not Obsidian's `SettingDefinition*` types (naming their 1.13-only members fails `obsidianmd/no-unsupported-api`), and never extend a 1.13-only class (`SettingPage`) at module level.
- Entries the user adds/edits/deletes (timer presets, protocols) are a `type: "list"` built with `settingsListEditor<T>` (`app/features/settings/settingsListEditor.ts`): the section gives `keyOf`, `describe`, `blank`, `open` (its editor `Modal`, on a copy), `normalize`, `validate` (a message or null), `upsert`, `remove`; the editor owns the flow (copy, check → Notice, write, `saveSettings`, Notice, the section's `refresh`; delete behind `ConfirmModal`). `refresh` is the tab `update()` on 1.13+, `display()` before.
- Number boxes, in the tab and in a settings modal, use `renderNumberField` (`parseWholeNumber`, `isPositive`, `isNonNegative`): an invalid value shows its error line and is never saved (the preset editor's Save stays blocked while one shows). A button that runs a long action uses `runWithBusyButton(button, { idle, busy?, done?, failed? }, fn)`.
- Test a section by drawing its definitions with `renderSettingDefinitions` in a jsdom test and driving the shared `Setting` mock (`mockSettingNamed`, in `__mocks__/obsidian.ts`).

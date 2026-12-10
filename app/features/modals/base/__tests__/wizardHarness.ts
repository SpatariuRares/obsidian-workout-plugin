import type { App } from "obsidian";
import { setsBlock } from "@app/features/tables/setsBlock";
import { createObsidianContainer } from "@app/components/__tests__/obsidianDomMocks";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { t } from "@app/i18n";

/**
 * Opens a wizard modal in jsdom with a fake editor (what it inserts is
 * collected) and gives the handles its tests use. The test file must mock
 * obsidian's `Modal`.
 */
export function openWizard(
  ModalClass: new (app: App, plugin: WorkoutPluginContext) => unknown,
  /** Extra plugin members (and settings) for a modal that needs more than the defaults */
  extras: { settings?: Record<string, unknown>; [key: string]: unknown } = {},
) {
  const inserted: string[] = [];
  const app = {
    workspace: {
      getActiveViewOfType: () => ({
        file: { path: "Leg day.md", basename: "Leg day" },
        editor: {
          getCursor: () => ({ line: 0, ch: 0 }),
          replaceRange: (code: string) => inserted.push(code),
        },
      }),
      getActiveFile: () => ({ path: "Leg day.md", basename: "Leg day" }),
    },
    vault: { getMarkdownFiles: () => [] },
    metadataCache: { getFileCache: () => null },
  } as unknown as App;
  const defaultSettings = { timerPresets: {}, defaultTimerPreset: null, recentExercises: [] };
  const plugin = {
    app,
    getWorkoutLogData: async () => [],
    getExerciseLibrary: () => ({ pages: () => [], find: () => undefined }),
    getExerciseDefinitionService: () => ({
      getExerciseNames: async () => [],
      getExerciseDefinitions: async () => [],
    }),
    ...extras,
    settings: { ...defaultSettings, ...extras.settings },
  } as unknown as WorkoutPluginContext;

  const modal = new ModalClass(app, plugin) as { onOpen(): void };
  const contentEl = createObsidianContainer();
  document.body.appendChild(contentEl);
  const close = jest.fn();
  Object.assign(modal, { contentEl, close });
  modal.onOpen();

  const handles = wizardHandles(contentEl);
  const exercise = () =>
    handles.panel("exercise").querySelector<HTMLInputElement>("input[type='text']")!;
  const field = (label: string) =>
    [...contentEl.querySelectorAll(".workout-field-with-adjust")]
      .find((el) => el.textContent?.includes(label))!
      .querySelector("input")!;
  return { modal, contentEl, inserted, close, ...handles, exercise, field };
}

/**
 * The handles every wizard test uses, over a modal opened by the test
 * itself (a wizard whose constructor takes more than the plugin)
 */
export function wizardHandles(contentEl: HTMLElement) {
  const button = (text: string) =>
    [...contentEl.querySelectorAll("button")].find((b) => b.textContent === text) as
      | HTMLButtonElement
      | undefined;
  const panel = (id: string) => contentEl.querySelector<HTMLElement>(`[data-step-id="${id}"]`)!;
  const visible = () =>
    [...contentEl.querySelectorAll<HTMLElement>("[data-step-id]")]
      .filter((p) => !p.hidden)
      .map((p) => p.dataset.stepId);
  const next = () => button(t("wizard.next"))!.click();
  const back = () => button(t("wizard.back"))!.click();
  const cancel = () => button(t("modal.buttons.cancel"))!.click();
  const tab = (n: number) =>
    contentEl.querySelectorAll<HTMLButtonElement>(".workout-wizard-step")[n - 1];
  return { button, panel, visible, next, back, cancel, tab };
}

/** The block's parameters, read back with its schema */
export function blockParams(code: string) {
  const body = /```workout-sets\n([\s\S]*?)```/.exec(code)?.[1] ?? "";
  return setsBlock.parse(body).params;
}

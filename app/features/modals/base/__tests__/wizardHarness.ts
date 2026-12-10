import type { App } from "obsidian";
import { setsBlock } from "@app/features/tables/setsBlock";
import { createObsidianContainer } from "@app/components/__tests__/obsidianDomMocks";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { t } from "@app/i18n";

type PluginExtras = { settings?: Record<string, unknown>; [key: string]: unknown };

/** A fake app with an editor (what it inserts is collected) and a plugin */
function wizardHost(
  /** Extra plugin members (and settings) for a modal that needs more than the defaults */
  extras: PluginExtras = {},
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
  return { app, plugin, inserted };
}

/**
 * The handles the wizard tests use, on a modal's content (also for a modal
 * a test opens itself, whose constructor takes more than the plugin)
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
  const exercise = () => panel("exercise").querySelector<HTMLInputElement>("input[type='text']")!;
  const next = () => button(t("wizard.next"))!.click();
  const back = () => button(t("wizard.back"))!.click();
  const cancel = () => button(t("modal.buttons.cancel"))!.click();
  const field = (label: string) =>
    [...contentEl.querySelectorAll(".workout-field-with-adjust")]
      .find((el) => el.textContent?.includes(label))!
      .querySelector("input")!;
  const tab = (n: number) =>
    contentEl.querySelectorAll<HTMLButtonElement>(".workout-wizard-step")[n - 1];
  return { button, panel, visible, exercise, next, back, cancel, field, tab };
}

/**
 * Opens a wizard modal in jsdom with a fake editor (what it inserts is
 * collected) and gives the handles its tests use. The test file must mock
 * obsidian's `Modal`.
 */
export function openWizard(
  ModalClass: new (app: App, plugin: WorkoutPluginContext) => unknown,
  extras: PluginExtras = {},
) {
  const { app, plugin, inserted } = wizardHost(extras);
  const modal = new ModalClass(app, plugin) as { onOpen(): void };
  const contentEl = createObsidianContainer();
  document.body.appendChild(contentEl);
  const close = jest.fn();
  Object.assign(modal, { contentEl, close });
  modal.onOpen();
  return { modal, contentEl, inserted, close, ...wizardHandles(contentEl) };
}

/**
 * Opens a form in pick mode through `pick` and gives its result and the
 * wizard handles. The test file must mock obsidian's `Modal` with
 * `pickModalMock()` (open draws the form into the document, close runs onClose).
 */
export function pickWizard<P>(
  pick: (app: App, plugin: WorkoutPluginContext) => Promise<P | null>,
  extras: PluginExtras = {},
) {
  const { app, plugin, inserted } = wizardHost(extras);
  let settled = false;
  const result = pick(app, plugin).then((params) => {
    settled = true;
    return params;
  });
  const contentEl = [...document.body.children]
    .filter((el): el is HTMLElement => el.classList.contains("workout-modal"))
    .pop()!;
  return { result, isSettled: () => settled, contentEl, inserted, ...wizardHandles(contentEl) };
}

/** An obsidian `Modal` for pick-mode tests (see pickWizard); call it inside `jest.mock` */
export function pickModalMock() {
  const { createObsidianContainer: container } = jest.requireActual<
    typeof import("@app/components/__tests__/obsidianDomMocks")
  >("@app/components/__tests__/obsidianDomMocks");
  return class {
    contentEl = container();
    constructor(public app: App) {}
    open() {
      document.body.appendChild(this.contentEl);
      (this as unknown as { onOpen(): void }).onOpen();
    }
    close() {
      (this as unknown as { onClose(): void }).onClose();
      this.contentEl.remove();
    }
  };
}

/** The block's parameters, read back with its schema */
export function blockParams(code: string) {
  const body = /```workout-sets\n([\s\S]*?)```/.exec(code)?.[1] ?? "";
  return setsBlock.parse(body).params;
}

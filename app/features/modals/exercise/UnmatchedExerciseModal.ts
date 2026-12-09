import type { App } from "obsidian";
import { ModalBase } from "@app/features/modals/base/ModalBase";
import { Button } from "@app/components/atoms";
import { t } from "@app/i18n";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import type {
  ExerciseLibrary,
  ExercisePage,
} from "@app/services/exercise/ExerciseLibrary";
import {
  betaEnabled,
  UNMATCHED_EXERCISE_NAMES,
} from "@app/services/features/BetaFeatures";
import {
  resolveTypedExercise,
  similarPages,
  type ResolveTypedExerciseOptions,
  type UnmatchedChoice,
} from "@app/features/modals/exercise/logic/unmatchedExerciseName";
import { showNameConflict } from "@app/features/modals/exercise/nameConflictNotice";

export interface UnmatchedExerciseModalOptions {
  /**
   * Only offer to add the name as an alias (the audit of names already in
   * the log: creating a page or keeping the name means nothing there)
   */
  aliasOnly?: boolean;
}

/**
 * Asks what to do with a typed exercise name that finds no page: add it as
 * an alias of a page (the similar ones listed first, the closest picked),
 * create a new exercise page, or keep it as typed. `onChoose` gets the pick
 * once; null when the modal is cancelled or closed.
 */
export class UnmatchedExerciseModal extends ModalBase {
  private answered = false;

  constructor(
    app: App,
    private library: Pick<ExerciseLibrary, "pages">,
    private name: string,
    private onChoose: (choice: UnmatchedChoice | null) => void,
    private options: UnmatchedExerciseModalOptions = {},
  ) {
    super(app);
  }

  /** Opens the modal and resolves with the user's pick (null = cancelled) */
  static ask(
    app: App,
    library: Pick<ExerciseLibrary, "pages">,
    name: string,
    options: UnmatchedExerciseModalOptions = {},
  ): Promise<UnmatchedChoice | null> {
    return new Promise((resolve) => {
      new UnmatchedExerciseModal(app, library, name, resolve, options).open();
    });
  }

  onOpen(): void {
    const { contentEl } = this;
    const aliasOnly = this.options.aliasOnly === true;
    contentEl.empty();
    contentEl.addClass("workout-modal", "workout-unmatched-exercise-modal");
    contentEl.createEl("h2", { text: t("unmatchedExercise.title") });
    contentEl.createEl("p", {
      text: t(aliasOnly ? "unmatchedExercise.aliasIntro" : "unmatchedExercise.intro", {
        name: this.name,
      }),
    });

    const pages = this.library.pages();
    const pick = pages.length > 0 ? this.createPagePicker(contentEl, pages) : null;
    if (!pick) {
      contentEl.createEl("p", {
        text: t("unmatchedExercise.noPages"),
        cls: "setting-item-description",
      });
    }

    const { primary } = Button.createModalActions(contentEl, {
      primary: {
        text: t("unmatchedExercise.addAlias"),
        disabled: !pick?.page(),
        onClick: () => {
          const page = pick?.page();
          if (page) this.answer({ action: "alias", page });
        },
      },
      others: aliasOnly
        ? []
        : [
            {
              text: t("unmatchedExercise.createPage"),
              onClick: () => this.answer({ action: "create" }),
            },
            {
              text: t("unmatchedExercise.keep"),
              onClick: () => this.answer({ action: "keep" }),
            },
          ],
      onCancel: () => this.answer(null),
    });
    pick?.select.addEventListener("change", () => {
      if (primary) primary.disabled = !pick.page();
    });
  }

  onClose(): void {
    this.answer(null);
    this.contentEl.empty();
  }

  /**
   * A select of every page: the similar ones first, in their own group, the
   * closest picked. With no similar page none is picked (a placeholder), so
   * the alias never goes to an unrelated page by accident. Returns the select
   * and the picked page.
   */
  private createPagePicker(
    parent: HTMLElement,
    pages: ExercisePage[],
  ): { select: HTMLSelectElement; page: () => ExercisePage | undefined } {
    const select = this.createSelectField(parent, t("unmatchedExercise.page"), []);
    const similar = similarPages(this.library, this.name);
    if (similar.length === 0) {
      select.createEl("option", { text: t("unmatchedExercise.choosePage") }).value = "";
    }
    const rest = pages
      .filter((page) => !similar.includes(page))
      .sort((a, b) => a.file.basename.localeCompare(b.file.basename));
    const addGroup = (label: string | undefined, group: ExercisePage[]) => {
      if (group.length === 0) return;
      const parentEl = label ? select.createEl("optgroup", { attr: { label } }) : select;
      for (const page of group) {
        parentEl.createEl("option", { text: page.file.basename }).value = page.file.path;
      }
    };
    addGroup(similar.length > 0 ? t("unmatchedExercise.similar") : undefined, similar);
    addGroup(similar.length > 0 ? t("unmatchedExercise.otherPages") : undefined, rest);
    select.value = similar[0]?.file.path ?? "";
    return { select, page: () => pages.find((page) => page.file.path === select.value) };
  }

  private answer(choice: UnmatchedChoice | null): void {
    if (this.answered) return;
    this.answered = true;
    this.onChoose(choice);
    this.close();
  }
}

/**
 * The name to log a set under, from the log form's save: a name two pages
 * claim shows a notice naming their files (beta or not) and is logged as
 * typed; with the beta on, a typed name that finds no page (and isn't the one
 * the form opened with) asks the user first. Null when the user cancels, so
 * nothing is saved.
 */
export function confirmExerciseName(
  app: App,
  plugin: Pick<WorkoutPluginContext, "settings" | "getExerciseLibrary">,
  name: string,
  options: Partial<Pick<ResolveTypedExerciseOptions, "openedWith" | "createPage">>,
): Promise<string | null> {
  const library = plugin.getExerciseLibrary();
  return resolveTypedExercise(name, {
    app,
    library,
    enabled: betaEnabled(plugin.settings, UNMATCHED_EXERCISE_NAMES),
    openedWith: options.openedWith,
    ask: (typed) => UnmatchedExerciseModal.ask(app, library, typed),
    createPage: (typed) => options.createPage?.(typed),
    onConflict: (conflict) => showNameConflict(name, conflict),
  });
}

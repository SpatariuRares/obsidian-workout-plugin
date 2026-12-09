import { Notice } from "obsidian";
import { t } from "@app/i18n";
import type {
  ExerciseLibrary,
  NameConflict,
} from "@app/services/exercise/ExerciseLibrary";

/** Tells the user a name is claimed by more than one exercise page, naming their files */
export function showNameConflict(conflict: NameConflict): void {
  new Notice(
    t("modal.notices.exerciseNameConflict", {
      name: conflict.name,
      pages: conflict.pages.map((page) => page.file.path).join(", "),
    }),
  );
}

/**
 * Shows the conflict notice when more than one page claims the name.
 * True when it did (the name finds no page).
 */
export function noticeNameConflict(
  library: Pick<ExerciseLibrary, "conflictFor">,
  name: string,
): boolean {
  const conflict = library.conflictFor(name);
  if (conflict) showNameConflict(conflict);
  return conflict !== undefined;
}

import type { App, TFile } from "obsidian";
import { aliasList } from "@app/services/exercise/ExerciseLibrary";
import { StringUtils } from "@app/utils/StringUtils";

/**
 * Adds `alias` to the exercise page's `aliases` frontmatter, keeping the
 * aliases it has (a single string becomes a list). Nothing changes when the
 * page already has that alias, ignoring case and spacing. The one way to
 * write an alias.
 */
export async function addAliasToPage(
  app: Pick<App, "fileManager">,
  file: TFile,
  alias: string,
): Promise<void> {
  const name = alias.trim();
  await app.fileManager.processFrontMatter(
    file,
    (frontmatter: Record<string, unknown>) => {
      const raw: unknown = frontmatter.aliases;
      const known = aliasList(raw).map((item) => StringUtils.normalize(item));
      if (known.includes(StringUtils.normalize(name))) return;
      const current: unknown[] =
        raw === undefined || raw === null ? [] : Array.isArray(raw) ? raw : [raw];
      frontmatter.aliases = [...current, name];
    },
  );
}

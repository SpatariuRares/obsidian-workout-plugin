// Reusable exercise autocomplete component

import { ModalBase } from "@app/features/modals/base/ModalBase";
import type { WorkoutPluginContext } from "@app/types/PluginPorts";
import { StringUtils } from "@app/utils/StringUtils";
import type { ExerciseAutocompleteElements } from "@app/types/ModalTypes";

import { t } from "@app/i18n";

export interface ExerciseAutocompleteHandlers {
  showAutocomplete: (_query: string) => void;
  hideAutocomplete: () => void;
}

/** A name an exercise page answers to: its file name or one of its other names (aliases) */
interface ExerciseName {
  name: string;
  /** The page's file name, filled in when the suggestion is picked */
  page: string;
}

interface ExerciseMatch extends ExerciseName {
  score: number;
  matchType: "semantic" | "fuzzy";
}

/**
 * The best match of each page, best first: a page is suggested once even
 * when its name and an alias both match (its own name wins a tie)
 */
function bestPerPage(matches: ExerciseMatch[]): ExerciseMatch[] {
  const best = new Map<string, ExerciseMatch>();
  for (const match of matches) {
    const kept = best.get(match.page);
    const better =
      !kept ||
      match.score > kept.score ||
      (match.score === kept.score && match.name === match.page);
    if (better) best.set(match.page, match);
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

export class ExerciseAutocomplete {
  private availableExercises: ExerciseName[] = [];
  /** The same names, each once with the pages answering to it (for typo matches) */
  private exercisesByName = new Map<string, ExerciseName[]>();
  private exerciseExists: boolean = false;
  private selectedIndex: number = -1;

  /**
   * Renders the exercise name into a parent element with highlighted matches.
   * Uses safe DOM methods instead of innerHTML to prevent XSS.
   * @param parent - The parent element to render into
   * @param text - The exercise name
   * @param query - The search query
   */
  private static renderHighlightedMatch(
    parent: HTMLElement,
    text: string,
    query: string,
  ): void {
    if (!query || query.length === 0) {
      parent.textContent = text;
      return;
    }

    // Escape special regex characters in query
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // Create regex to match query (case-insensitive, global)
    const regex = new RegExp(`(${escapedQuery})`, "gi");

    // Split text by matches and render each segment safely
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      // Add text before the match
      if (match.index > lastIndex) {
        parent.appendText(text.slice(lastIndex, match.index));
      }
      // Add highlighted match
      parent.createEl("mark", {
        text: match[1],
        cls: "workout-autocomplete-highlight",
      });
      lastIndex = regex.lastIndex;
    }

    // Add remaining text after last match
    if (lastIndex < text.length) {
      parent.appendText(text.slice(lastIndex));
    }
  }

  /**
   * Creates a badge element to show match type
   * @param matchType - Type of match (semantic or fuzzy)
   * @param score - Match score
   * @returns Badge element
   */
  private static createMatchBadge(
    parent: HTMLElement,
    matchType: "semantic" | "fuzzy",
    score: number,
  ): HTMLElement {
    const badge = parent.createSpan({
      cls: `workout-autocomplete-badge workout-autocomplete-badge-${matchType}`,
    });

    if (matchType === "fuzzy") {
      badge.textContent = t("modal.autocomplete.fuzzyBadge");
      badge.title = t("modal.autocomplete.fuzzyTooltip", { score });
    } else {
      // Show score indicator for semantic matches
      if (score >= 90) {
        badge.textContent = t("modal.autocomplete.exactBadge");
        badge.title = t("modal.autocomplete.exactTooltip", { score });
      } else if (score >= 70) {
        badge.textContent = t("modal.autocomplete.wordBadge");
        badge.title = t("modal.autocomplete.wordTooltip", { score });
      } else {
        badge.textContent = t("modal.autocomplete.partialBadge");
        badge.title = t("modal.autocomplete.partialTooltip", {
          score,
        });
      }
    }

    return badge;
  }

  /**
   * Creates the exercise autocomplete component
   */
  static create(
    modal: ModalBase,
    container: HTMLElement,
    plugin: WorkoutPluginContext,
    exerciseName?: string,
    options?: { showCreateButton?: boolean; onCreateExercise?: (name: string) => void },
  ): {
    elements: ExerciseAutocompleteElements;
    handlers: ExerciseAutocompleteHandlers;
    exerciseExists: boolean;
  } {
    const instance = new ExerciseAutocomplete();
    instance.loadAvailableExercises(plugin);
    const showCreateButton = options?.showCreateButton ?? true;

    // Exercise input with autocomplete
    const exerciseContainer = modal.createFormGroup(container);
    const exerciseInput = modal.createTextInput(
      exerciseContainer,
      t("modal.labels.exercise"),
      t("modal.placeholders.exerciseAutocomplete"),
      exerciseName || "",
    );

    // Autocomplete container
    const autocompleteContainer = exerciseContainer.createDiv({
      cls: "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden",
    });

    const elements: ExerciseAutocompleteElements = {
      exerciseInput,
      autocompleteContainer,
    };

    // Create handlers
    const showAutocomplete = (query: string) => {
      if (!query.trim() || query.length < 1) {
        autocompleteContainer.className =
          "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden";
        return;
      }

      // Smart ranking: Use semantic matching with scoring
      const semanticMatches: ExerciseMatch[] =
        instance.availableExercises
          .map((exercise) => ({
            ...exercise,
            score: StringUtils.getMatchScore(exercise.name, query),
            matchType: "semantic" as const,
          }))
          .filter((match) => match.score > 0); // Only include matches

      // Fuzzy matching: Handle typos using Levenshtein distance
      // Max distance of 3 allows for reasonable typos (e.g., "squatt" -> "squat")
      const semanticNames = new Set(semanticMatches.map((match) => match.name));
      const fuzzyMatches: ExerciseMatch[] =
        StringUtils.findSimilar(query, [...instance.exercisesByName.keys()], { max: 3 })
          // Exclude if already found in semantic matches
          .filter(({ value }) => !semanticNames.has(value))
          .flatMap(({ value }) =>
            (instance.exercisesByName.get(value) ?? []).map((exercise) => ({
              ...exercise,
              score: 40, // Lower score than semantic matches
              matchType: "fuzzy" as const,
            })),
          );

      // One per page, sorted by score (highest first)
      const allMatches = bestPerPage([...semanticMatches, ...fuzzyMatches]);

      const matchingExercises = allMatches.map((match) => match.name);
      const hasMatches = matchingExercises.length > 0;

      if (hasMatches || showCreateButton) {
        autocompleteContainer.empty();
        autocompleteContainer.className =
          "workout-exercise-autocomplete-container workout-exercise-autocomplete-visible";

        // Reset selected index when results change
        instance.selectedIndex = -1;

        allMatches.slice(0, 8).forEach((match, index) => {
          const suggestion = autocompleteContainer.createDiv({
            cls: "workout-exercise-autocomplete-suggestion",
          });

          // Add data attribute for keyboard navigation
          suggestion.setAttribute("data-index", index.toString());

          // Create badge for match type
          ExerciseAutocomplete.createMatchBadge(
            suggestion,
            match.matchType,
            match.score,
          );

          // Add highlighted text
          const textSpan = suggestion.createSpan({
            cls: "workout-autocomplete-text",
          });
          ExerciseAutocomplete.renderHighlightedMatch(
            textSpan,
            match.name === match.page
              ? match.page
              : t("modal.autocomplete.aliasOf", { alias: match.name, page: match.page }),
            query,
          );

          // Click handler: always the page's own name, never the alias
          suggestion.addEventListener("click", () => {
            exerciseInput.value = match.page;
            exerciseInput.dispatchEvent(new Event("change"));
            autocompleteContainer.className =
              "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden";
            instance.exerciseExists = true;
          });

          // Mouse hover handlers
          suggestion.addEventListener("mouseenter", () => {
            autocompleteContainer
              .querySelectorAll(
                ".workout-exercise-autocomplete-suggestion",
              )
              .forEach((s) =>
                s.classList.remove(
                  "workout-exercise-autocomplete-suggestion-selected",
                ),
              );
            suggestion.classList.add(
              "workout-exercise-autocomplete-suggestion-hover",
            );
            instance.selectedIndex = index;
          });

          suggestion.addEventListener("mouseleave", () => {
            suggestion.classList.remove(
              "workout-exercise-autocomplete-suggestion-hover",
            );
          });
        });

        // Add "create exercise" option at bottom of dropdown
        if (showCreateButton) {
          const createItem = autocompleteContainer.createDiv({
            cls: "workout-exercise-autocomplete-suggestion workout-exercise-autocomplete-create",
          });
          createItem.setAttribute(
            "data-index",
            allMatches.slice(0, 8).length.toString(),
          );
          createItem.createSpan({
            cls: "workout-exercise-autocomplete-create-icon",
            text: "+",
          });
          createItem.createSpan({
            cls: "workout-autocomplete-text",
            text: t("modal.autocomplete.addExercise", {
              name: query,
            }),
          });

          createItem.addEventListener("click", () => {
            const exerciseName = exerciseInput.value.trim();
            if (exerciseName) {
              options?.onCreateExercise?.(exerciseName);
            }
            autocompleteContainer.className =
              "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden";
          });

          createItem.addEventListener("mouseenter", () => {
            autocompleteContainer
              .querySelectorAll(
                ".workout-exercise-autocomplete-suggestion",
              )
              .forEach((s) =>
                s.classList.remove(
                  "workout-exercise-autocomplete-suggestion-selected",
                ),
              );
            createItem.classList.add(
              "workout-exercise-autocomplete-suggestion-hover",
            );
            instance.selectedIndex = allMatches.slice(0, 8).length;
          });

          createItem.addEventListener("mouseleave", () => {
            createItem.classList.remove(
              "workout-exercise-autocomplete-suggestion-hover",
            );
          });
        }

        instance.exerciseExists = hasMatches;
      } else {
        autocompleteContainer.className =
          "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden";
        instance.exerciseExists = false;
      }
    };

    const hideAutocomplete = () => {
      window.setTimeout(() => {
        autocompleteContainer.className =
          "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden";
        instance.selectedIndex = -1;
      }, 200);
    };

    /**
     * Updates the visual selection state of autocomplete suggestions
     * @param index - Index of the suggestion to select (-1 for none)
     */
    const updateSelection = (index: number) => {
      const suggestions = autocompleteContainer.querySelectorAll(
        ".workout-exercise-autocomplete-suggestion",
      );

      suggestions.forEach((suggestion, i) => {
        if (i === index) {
          suggestion.classList.add(
            "workout-exercise-autocomplete-suggestion-selected",
          );
          // Scroll into view if needed
          suggestion.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        } else {
          suggestion.classList.remove(
            "workout-exercise-autocomplete-suggestion-selected",
          );
        }
      });

      instance.selectedIndex = index;
    };

    /**
     * Selects the currently highlighted suggestion
     */
    const selectCurrentSuggestion = () => {
      if (instance.selectedIndex >= 0) {
        const suggestions = autocompleteContainer.querySelectorAll(
          ".workout-exercise-autocomplete-suggestion",
        );

        if (suggestions[instance.selectedIndex]) {
          (
            suggestions[instance.selectedIndex] as HTMLElement
          ).click();
        }
      }
    };

    const handlers: ExerciseAutocompleteHandlers = {
      showAutocomplete,
      hideAutocomplete,
    };

    // Setup event listeners
    exerciseInput.addEventListener("input", (e) => {
      const exerciseName = (e.target as HTMLInputElement).value;
      showAutocomplete(exerciseName);
    });

    // Keyboard navigation for autocomplete
    exerciseInput.addEventListener("keydown", (e) => {
      const suggestions = autocompleteContainer.querySelectorAll(
        ".workout-exercise-autocomplete-suggestion",
      );

      // Only handle keyboard if autocomplete is visible
      const isVisible = autocompleteContainer.classList.contains(
        "workout-exercise-autocomplete-visible",
      );

      if (!isVisible || suggestions.length === 0) return;

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          // Move selection down
          if (instance.selectedIndex < suggestions.length - 1) {
            updateSelection(instance.selectedIndex + 1);
          } else {
            // Wrap to top
            updateSelection(0);
          }
          break;

        case "ArrowUp":
          e.preventDefault();
          // Move selection up
          if (instance.selectedIndex > 0) {
            updateSelection(instance.selectedIndex - 1);
          } else {
            // Wrap to bottom
            updateSelection(suggestions.length - 1);
          }
          break;

        case "Enter":
          // Select current suggestion if one is highlighted
          if (instance.selectedIndex >= 0) {
            e.preventDefault();
            selectCurrentSuggestion();
          }
          // If no selection, let the form submit naturally
          break;

        case "Escape":
          e.preventDefault();
          // Hide autocomplete
          autocompleteContainer.className =
            "workout-exercise-autocomplete-container workout-exercise-autocomplete-hidden";
          instance.selectedIndex = -1;
          break;

        case "Tab":
          // Tab selects current suggestion if highlighted
          if (instance.selectedIndex >= 0) {
            e.preventDefault();
            selectCurrentSuggestion();
          }
          break;
      }
    });

    exerciseInput.addEventListener("blur", hideAutocomplete);

    return {
      elements,
      handlers,
      exerciseExists: instance.exerciseExists,
    };
  }

  /**
   * Loads every name of the exercise pages (file name and aliases), each with its page
   */
  private loadAvailableExercises(plugin: WorkoutPluginContext) {
    this.availableExercises = plugin
      .getExerciseLibrary()
      .pages()
      .flatMap((page) =>
        page.names.map((name) => ({ name, page: page.file.basename })),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    this.exercisesByName = new Map();
    for (const exercise of this.availableExercises) {
      const same = this.exercisesByName.get(exercise.name) ?? [];
      this.exercisesByName.set(exercise.name, [...same, exercise]);
    }
  }
}

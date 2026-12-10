# A workout is identified by its note's id, with the name as fallback

Status: accepted

Until now the plugin knew a workout only by its name, the note's name: sessions, the **Program week** and the sets a `workout-sets` block shows all matched on it. Starting a new program that reuses the names ("Day 1", "Day 2", see #146) then mixed two programs: the new "Day 1" showed "Week 14", and the archived "Day 1" showed the new program's sets as well as its own.

A workout note now has a **Workout note id** (`id` in its frontmatter), carried by every set logged from it in the `workoutId` column. Two sets are the same workout when both have an id and the ids are equal; when either has none, the name rule (`sameWorkout`) applies as before. `TrainingHistory.isSameWorkout` is the only place that compares ids. A block with no `workout:` stands for its note (name and id) and shows the note's sets (`isSetOf`): with an id, the sets of that id plus sets of its name with no id; without an id yet, only sets of its name with no id, never sets that carry another note's id. Otherwise a new note that reuses an archived note's name would show the archived program's weeks and sets until its first set is logged. A block with an explicit `workout:` keeps the name rule, and `workout-log`/`workout-chart` keep the loose `workoutMatches`.

## Considered Options

- **Name only, ask users to rename notes per program** ("Day 1 (B)"): rejected, it is the manual work the command is meant to remove, and every link to the note would have to follow.
- **Note path as identity**: rejected, archiving moves the note, so its path changes exactly when its identity must stay.
- **Id only, ignore names**: rejected, every set logged before this change has no id; they would disappear from their note's sessions, set sheet and Week N on update day.
- **Id with name fallback** (chosen): nothing changes for a vault that has no ids yet; a note gains an id the first time a set is logged from it, and archiving gives the archived note's id to its older sets (#146), so the next program with the same names starts at Week 1.

## Consequences

- The rule is not transitive: a set without an id is the same workout as two notes of its name with different ids. Sessions handle it by joining a set without an id to the only id of its name that day, and keeping it on its own when there are several.
- A set logged under a workout name other than its note's (a block naming another `workout:`, or a log form whose workout was changed) gets no `workoutId` (`workoutNoteId` gives none) and is matched by name only. Decided on purpose: the id says which note a set belongs to, and that set belongs to the workout it names, not to the note it was typed in; giving it the note's id would put it in that note's sessions and Week N under another name.
- Exercise-level history ("Last time", PRs, charts, the dashboard) stays per exercise and ignores workout ids.

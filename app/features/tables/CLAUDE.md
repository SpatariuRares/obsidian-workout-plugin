# Tables feature notes

Loaded when working under `app/features/tables/`. Project-wide rules stay in the root `CLAUDE.md`.

## workout-sets

```yaml
exercise: Bench Press
workout: Push Day # unset: the note's name
sets: 4 # rows to fill in; unset: as many as last time (at least one)
targetReps: 8 # hint when the exercise was never done
targetWeight: 80
rest: 90 # seconds after each set (interval: work per round); 0 = no timer; unset with no timer.* = the section's workout-timer (else the default preset)
timer.type: interval # the rest timer's other options, no defaults: timer.preset, timer.type, timer.rest, timer.rounds, timer.showControls, timer.sound
```

The "Set sheet" in `CONTEXT.md`: the V2 of `workout-log`, made for logging on the phone. It lives in `app/features/tables/` and shares the table's pieces, so add a behavior to both blocks by changing the shared piece, not by copying it:

- **Parameters**: `EXERCISE_FIELDS` and `PLAN_FIELDS` (`tables/exerciseBlockFields.ts`) are spread into both `tableBlock` and `setsBlock`; the forms read and fill the plan with `PlanFields` (`tables/modals/components/PlanFields.ts`).
- **Columns and values**: headers from `TableColumnResolver.formatParameterHeader` + `mapColumnIdentifiersToLabels`; a logged set's cells from `TableRowProcessor.displayRow` (weight as entered, N/A).
- **Protocol badge**: `ProtocolBadge.forProtocol(parent, catalog.resolve(id))`.
- **Targets**: `renderTargetSection` (`tables/ui/TargetSection.ts`): target, progress bar, achievement badge that writes the next weight into the block with its own schema.
- **Last time and target text**: `describeLastTime(history.previousDay(exercise, today), …)` ("Last time" in `CONTEXT.md`: the previous training day with all its sets) and `describeTarget(reps, weight, unit)` ("100 kg × 8", "8 reps", "100 kg"), next to `describeSet` in `modals/log/LogHistory.ts`. The set sheet, `TargetHeader`, the session card and the log form's history all use them; never format a set, a target or "last time" by hand.
- **Menu**: the ⋮ of `workout-log`, always in the top right corner of the block's first row: `ExerciseActionSelect` (go to exercise + the processor's edit action), only edit when the block names no exercise, so the frame adds no second menu. The processor redraws the sheet like a table (`await sheet.render()`, then `refreshOnLogChange(… () => sheet.render().finally(syncMenu))`).
- **Exercise fields**: `parametersOrNone(plugin, exercise)` (`ExerciseDefinitionService.ts`), the fields or none, as the session and the log modal's history read them.
- **Rest**: `RestTimer` (`timer/views/RestTimer.ts`), the same as `workout-session`: a rest that names a `workout-timer` id runs on that block's timer (shared through `activeTimers`), else on the block's own. The rule is one, `stepRest(params, sectionRest)` (sessionPlan): none with `rest: 0`, else the block's own timer, else the section's; `restOf(params, note, match)` (setSheet) applies it with the `workout-timer` of the `##` section the block is written in (`sectionRestOf`, the block found by its id, else where it is written; never another block of the same exercise), and `readSessionPlan` with each section's. `blockRest(params)` / `restParams(timer)` (`setsBlock.ts`) turn `rest` + `timer.*` into the block's own timer and back; it wins over the section's. ⋮ → "Edit rest timer" (`restBlockAction(plugin, sourcePath, block, rest)` next to `EditRestTimerModal`, the one menu entry for the sets block and the session card; `EditRestTimerModal` is the timer form writing into the sets block; when the block had no timer of its own it writes every option, so it keeps resting the same way). It is drawn at the top and restarts on each tick, except after the last row to fill in.
- **Logging**: a new set goes through `LogEntryDraft` (`readSetFields`, `validate`, `toEntry`) like the log form. A logged row has the same chevron and tick, no modal: its details change the set's protocol and notes in the log (`updateWorkoutLogEntry`), and its tick deletes the set, whose values (`draftFromSet`) become the first row to fill in; a notice offers Undo, which puts the very set back (`addWorkoutLogEntry(entry, { timestamp })`, same place in the set order, no record notice). Taking back the last set also stops the rest it started (`RestTimer.cancel`).

What only the sets block has: `setRows` (`tables/business/setSheet.ts`, pure) gives the rows: today's sets of the exercise in this workout (`TrainingHistory.setsOn`) ticked, then rows to fill in, each with placeholders from the same set of `TrainingHistory.previousDay` (else the targets) and that set's protocol as suggestion; `rowToFormData` turns a row into the set to log (typed value, else placeholder). `EmbeddedSetsView` keeps the drafts of unticked rows in its `SetSheet` render child across the `log:*` redraws (a row is removed from the drafts before the add, so the `log:added` redraw already shows it logged). It finds sets with `TrainingHistory` (exact exercise name), not `DataFilter`: logging must never match a similar exercise. Insert: `InsertSetsModal` (`insert-workout-sets`), edit: `EditSetsModal`.

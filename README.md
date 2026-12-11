<img src="assets/logo.png" width="96" alt="Workout Planner logo">

# Workout Planner

English · [العربية](README.AR.md) · [Čeština](README.CZ.md) · [Dansk](README.DA.md) · [Deutsch](README.DE.md) · [Español](README.ES.md) · [Français](README.FR.md) · [हिन्दी](README.HI.md) · [Bahasa Indonesia](README.ID.md) · [Italiano](README.IT.md) · [日本語](README.JA.md) · [한국어](README.KO.md) · [Nederlands](README.NL.md) · [Norsk bokmål](README.NO.md) · [Polski](README.PL.md) · [Português (Brasil)](README.PT-BR.md) · [Português (Portugal)](README.PT.md) · [Română](README.RO.md) · [Русский](README.RU.md) · [Shqip](README.SQ.md) · [Türkçe](README.TR.md) · [Українська](README.UK.md) · [简体中文](README.ZH.md) · [繁體中文](README.ZH-TW.md)

**The all-in-one workout tracker for Obsidian.** Lifting, running, cycling, yoga or exercises with your own fields: log from your phone, follow a guided session, and see your progress in charts, a dashboard and a muscle heat map. One CSV, 24 languages.

Built for your phone: log each set, run or pose as you train, then watch your progress in tables, charts and a dashboard inside the same notes where you plan your training. Your sets go into one CSV file in your vault. No account, no cloud.

Charts show your trend, the muscle heat map shows what you trained, and each set keeps its own kg/lb unit. You can query your sets from Dataview.

![Workout Planner on a phone: a workout-sets card with two sets ticked and the rest timer running, the log form with +/− buttons and kg/lb picker, and the dashboard summary with the training calendar](assets/hero.png)

## Features

- Log sets with reps and weight, pre-filled from your last set, with +/− buttons and one-tap recent exercises
- Log each set in kg or lb, whatever the plates in front of you say
- Tag sets with a protocol: drop set, myo-reps, rest-pause, superset, 21s, or your own
- Tables of your sets, grouped by day with daily totals, editable with one tap
- Today's sets as rows to fill in on your phone: tick a set to log it, and the rest timer starts
- Charts for weight, volume, reps, duration, distance, pace and heart rate, and a trend that tells you plainly if you're improving
- A dashboard with weekly streak (with a weekly goal), a training calendar, personal records, total volume, recent workouts and protocol stats
- A muscle heat map, front and back, by volume, sets or reps
- Rest timers (countdown, interval, stopwatch) with presets, that restart when you log a set and beep on iOS and Android
- A guided session that walks through the workout note one exercise at a time
- An estimate of how long a planned workout takes
- Strength, bodyweight, timed, distance and cardio exercises, or your own fields
- Every set in one plain CSV file, readable from Dataview and Templater
- Built for phones: no sideways scrolling, buttons always in reach
- Available in 24 languages

## Getting started

The first time you install the plugin, it adds example notes (sample exercises, two workouts with six weeks of logs, a dashboard and a feature showcase), points the plugin at them and opens the **Getting started** guide: one short page per feature, with working examples you can try. You don't need to open settings. Poke around before setting up your own.

Want the examples or the guide again? Select **Open getting started guide** under **Settings → Workout Planner → Getting started** (it adds the example notes that are missing first), or run **Create example notes** or **Open getting started guide** from the command palette (`Ctrl/Cmd + P`). Creating the examples never overwrites anything: running it again only adds the example files that are missing, and files you changed stay as they are. The guide offers to create the examples if they don't exist yet. An empty table, chart or dashboard also has an **Or explore with example data** link. If you already have a workout log, the examples get their own log file and yours stays untouched.

To add a table to any note, for example `Push Day`:

````markdown
```workout-log
exercise: Bench Press
```
````

Tap **+** under the table, enter reps and weight, and save. The table updates on its own. You don't have to write blocks by hand either: the **Insert workout chart / table / sets / timer / dashboard / duration** and **Insert guided session** commands open a form (or write the block) for you.

## Logging sets

Open the log form with the **+** under a table (the exercise is filled in for you), the dumbbell icon in the ribbon, or the **Create workout log** command. The form starts from your last set, so most of the time you tap **+/−** once and save. Done before your rest is over.

The form asks for the fields that fit the exercise: reps and weight for a squat, seconds for a plank, distance and time for a run (see [Exercise types](#exercise-types)). Each set can also carry a note and a protocol, shown as a badge in the table.

The weight field has a kg/lb picker, so you can log 225 lb even if your setting is kg. The table shows that set as "225 lb"; charts, stats and volume convert every set to your setting.

When you log a set from a note, the note's name is saved as the set's **workout**, so a table or chart with `workout: Push Day` finds it later.

## Tables

A `workout-log` block shows the sets of an exercise or workout, newest first. Sets from the same day are grouped under a row with that day's totals, and each row has an edit button; delete a set from the edit form. On a phone each set becomes a compact row with no sideways scrolling.

<img src="assets/tables.png" width="720" alt="A workout-log table on a phone, sets grouped by day with their time and a drop-set badge, and the log form its + button opens">

```workout-log
exercise: Bench Press
dateRange: 14
targetWeight: 100
targetReps: 8
```

With `targetWeight` and `targetReps`, a progressive-overload target appears above the table.

<details>
<summary>All parameters</summary>

| Parameter                    | Default | What it does                                         |
| ---------------------------- | ------- | ---------------------------------------------------- |
| `exercise`                   | —       | Only this exercise                                   |
| `workout`                    | —       | Only this workout (note name)                        |
| `exactMatch`                 | `false` | Match the exercise name exactly                      |
| `dateRange`                  | all     | Today and the previous N days                        |
| `limit`                      | `50`    | Maximum rows; with `sets`, `sets × 2` (two workouts) |
| `sortBy`                     | `date`  | `date`, `exercise`, `weight`, `reps` or `volume`     |
| `sortOrder`                  | `desc`  | `asc` or `desc`                                      |
| `columns`                    | all     | Columns to show, e.g. `["date", "reps", "weight"]`   |
| `showProtocol`               | `true`  | Show the protocol badge column                       |
| `showAddButton`              | `true`  | Show the **+** button                                |
| `targetWeight`, `targetReps` | —       | Show a progressive-overload target above the table   |
| `sets`                       | —       | Sets planned, counted by a `workout-session` block   |

Exercise names match loosely by default ("squat" finds "Squat (high bar)"); add `exactMatch: true` for only that exact name.

</details>

## Sets on your phone

A `workout-sets` block is made for logging at the gym: today's sets of one exercise as rows to fill in. Each row shows what you did in the same set last time, so you type only what changed (an empty field logs that value) and tick the row. The set goes into the log, the row turns into a logged set, and the rest timer at the top starts on its own. A logged set's chevron changes its protocol and notes; ticking it again takes it back, with **Undo** for a few seconds.

<img src="assets/sets.png" alt="A workout-sets card on a phone: four rows filled in with last time's values, then two sets ticked with the rest timer running, then a row opened to pick the rest-pause protocol and add a note">

```workout-sets
exercise: Squat
sets: 4
rest: 120
```

**Insert workout sets** from the command palette writes one for you, and the ⋮ menu edits it or its rest timer.

<details>
<summary>All parameters</summary>

| Parameter                    | Default       | What it does                                                                                                                    |
| ---------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `exercise`                   | —             | The exercise (exact name)                                                                                                       |
| `workout`                    | the note name | The workout the sets are logged under                                                                                           |
| `sets`                       | as last time  | Rows to fill in (at least one); **Add set** adds more                                                                           |
| `targetWeight`, `targetReps` | —             | Hints when the exercise was never done, and a progressive-overload target                                                       |
| `rest`                       | —             | Seconds of rest after each set; `0` for no timer. Unset: the `workout-timer` of the same section                                |
| `timer.*`                    | —             | The rest timer's other options: `timer.type`, `timer.preset`, `timer.rest`, `timer.rounds`, `timer.showControls`, `timer.sound` |

</details>

## Charts and trends

A `workout-chart` block draws one measure over time: weight, volume, reps, estimated 1RM, duration, distance, pace or heart rate. The header says whether the trend is **Increasing**, **Stable** or **Decreasing**. Stable means the trend line moves less than 5% of the average over the whole period, so a slow, steady gain still counts as increasing. For pace, lower is better, and a falling line shows as improving. On a phone the chart becomes a table of the same values.

Use `type: e1rm` for the best daily estimated one-rep max (Epley: `weight × (1 + reps / 30)`). Only positive weights with integer reps from 1 to 12 count; warm-up and drop sets are excluded. Days without eligible sets are omitted. Estimates follow your kg/lb setting. The default strength chart remains volume.

```workout-chart
exercise: Bench Press
type: e1rm
dateRange: 180
```

The API adds `estimatedOneRepMax` to `getExerciseStats`: the best estimate in the configured weight unit, or `null` when no eligible set exists. Existing PR fields and CSV columns are unchanged.

![A bench press estimated 1RM chart with its increasing trend line on desktop, and the same values as a table on a phone](assets/charts.png)

```workout-chart
exercise: Squat
type: volume
dateRange: 90
showTrendLine: true
```

<details>
<summary>All parameters</summary>

| Parameter       | Default        | What it does                                                                      |
| --------------- | -------------- | --------------------------------------------------------------------------------- |
| `exercise`      | —              | Only this exercise                                                                |
| `workout`       | —              | Only this workout                                                                 |
| `type`          | `volume`       | `volume`, `weight`, `reps`, `e1rm`, `duration`, `distance`, `pace` or `heartRate` |
| `chartType`     | `exercise`     | How each day's point is built (below)                                             |
| `dateRange`     | `30`           | Days to include                                                                   |
| `limit`         | —              | Only the latest N points                                                          |
| `showTrendLine` | `false`        | Draw a trend line                                                                 |
| `showTrend`     | `true`         | Show the trend header above the chart                                             |
| `showStats`     | `true`         | Show average, best and lowest under the chart                                     |
| `title`         | `Trend <type>` | Chart title                                                                       |
| `height`        | 4:3            | `300` (pixels) or any CSS length such as `50vh`                                   |
| `exactMatch`    | `false`        | Match the exercise name exactly                                                   |

| `chartType` | Sets used                           | Each day's point |
| ----------- | ----------------------------------- | ---------------- |
| `exercise`  | sets of `exercise`                  | average          |
| `workout`   | sets of `workout`                   | total            |
| `combined`  | sets of `exercise` within `workout` | total            |
| `all`       | every set (filters ignored)         | total            |

</details>

## Dashboard and muscle heat map

A `workout-dashboard` block opens with four numbers: total workouts, weekly streak, total volume and personal records. Below them you get quick stats for the week, month and year, a volume trend, your recent workouts, protocol stats, planned vs. actual workout length and a training calendar: a year of training days, shaded by volume, with your current and best streak. A week counts towards the streak once it has the training days of your weekly goal (Settings → Weekly goal, 1 by default). On a phone, quick actions come first and the summary is a 2 × 2 grid.

<img src="assets/dashboard.png" width="720" alt="The dashboard on a phone: summary, training calendar with this week's goal met, recent workouts and quick stats">

```workout-dashboard
title: Last three months
dateRange: 90
widgets: [summary, heatMap, volume, recentWorkouts]
```

To choose the widgets and their order without writing YAML, insert the dashboard with the **Insert workout dashboard** command, or open the ⋮ menu at the top right of an inserted dashboard and pick **Edit dashboard**.

Set **Layout** to **Grid** in that window to place each widget yourself, like items in an inventory: drag a widget to move it, drag its corner to make it wider or taller, and drop it under the grid to take it off. The keyboard works too: arrows move, Shift and arrows resize, Delete takes a widget off. The grid has as many columns as fit the width of your note; in a narrower pane the widgets are packed again in reading order, and on a phone they are stacked. Your layout is kept: when the note fits only one column (a phone), the window asks how many columns to edit, starting from the saved ones. The block keeps one line per widget (column, row, width, height):

```workout-dashboard
layout: grid
columns: 3
grid.summary: 1 1 3 1
grid.heatMap: 1 2 2 2
grid.recentWorkouts: 3 2 1 1
```

The heat map shows which muscles you trained over the last week, month or year, front and back, by **Volume**, **Sets** or **Reps**. It's the quickest way to notice you've skipped legs for three weeks. Under it, a short training analysis warns you about imbalances, like a front that works much more than the back. It reads the muscle tags of your [exercise pages](#exercise-types). Bodyweight and timed exercises have no weight, so they light up only under Sets and Reps.

<img src="assets/heatmap.png" width="720" alt="Muscle heat map for the week on a phone, front and back: quads, glutes and hamstrings trained, with the training analysis below">

<details>
<summary>All parameters</summary>

| Parameter             | Default | What it does                                                                                                                                                                                                                    |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`               | —       | Heading above the dashboard                                                                                                                                                                                                     |
| `dateRange`           | all     | Only sets from the last N days                                                                                                                                                                                                  |
| `widgets`             | all     | The widgets to show, in this order: `summary`, `quickStats`, `heatMap`, `volume`, `recentWorkouts`, `protocolDistribution`, `protocolEffectiveness`, `duration`, `quickActions`, `fileErrors`, `muscleTags`, `trainingCalendar` |
| `layout`              | `list`  | `grid` places each widget in its cells (see above)                                                                                                                                                                              |
| `columns`             | —       | Grid: the columns the grid was made for                                                                                                                                                                                         |
| `grid.<widget>`       | —       | Grid: column, row, width and height of that widget                                                                                                                                                                              |
| `recentWorkoutsLimit` | `5`     | Workouts in the recent list                                                                                                                                                                                                     |
| `volumeTrendDays`     | `30`    | Days in the volume trend chart                                                                                                                                                                                                  |

</details>

<details>
<summary>Muscle tags</summary>

Tags can be a list, a single word (`tags: chest`) or a comma-separated line (`tags: chest, triceps`).

Broad groups: `chest`, `back`, `shoulders`, `biceps`, `triceps`, `forearms`, `traps`, `quads`, `hamstrings`, `glutes`, `calves`, `abs`, `core`

Specific muscles have their own area of the body and count toward their group. A broad tag spreads over the whole area: `chest` lights all three parts of the chest a little, `upper_chest` lights only the top one fully.

| Group       | Specific muscles                            |
| ----------- | ------------------------------------------- |
| `chest`     | `upper_chest`, `mid_chest`, `lower_chest`   |
| `shoulders` | `front_delts`, `side_delts`, `rear_delts`   |
| `back`      | `lats`, `rhomboids`, `lower_back` (or `ql`) |
| `core`      | `obliques`, `serratus`                      |

Tags in your own language, like `petto` or `schiena`, work too. The plugin maps them to the groups above using `muscle-tags.csv`, next to your log. Edit it with **Manage muscle tags** (add, rename, search, spot duplicates) or by hand:

```csv
tag,muscleGroup,language
petto,chest,it
dorsali,lats,it
```

A tag that is already a group name (`upper_chest`, `Upper chest`, `upper-chest`) always works, even if `muscle-tags.csv` doesn't list it.

</details>

## Timers

A `workout-timer` block is a countdown, interval or stopwatch timer. Save your usual rest times as presets. Link a timer to an exercise or workout and it restarts every time you log a set, so you don't have to touch it between sets. With `autoStart: true` it starts as soon as the note opens.

<img src="assets/timers.png" width="320" alt="Two timers on a phone: an interval timer in its rest phase and a Tabata preset in the work phase of round 2">

It beeps on iOS and Android too. Phones only allow sound after you've tapped the page, so a timer started by `autoStart` stays silent until you tap **Start** once.

Under **Settings → Workout Planner → Timer device cues**, **Keep screen awake while a timer runs** is on by default. It requests screen protection while at least one timer runs in the foreground, where the device allows it. **Vibrate when a timer completes** is off by default and adds a brief pulse at zero, independently of sound, on supported devices such as Android. iOS keeps the existing audio cue; web vibration is unavailable there. These features use browser APIs on a best-effort basis and have not yet been verified on physical Android/iOS devices. They do not provide background alarms. A timer with an `id` keeps running when you change notes; pause it or let it finish to release screen protection.

```workout-timer
type: countdown
duration: 90
exercise: Bench Press
```

An interval timer can alternate work and rest. The display shows **Work** or **Rest**, and each phase starts with its own sound. Each round is its work followed by its rest, the last one included, so this Tabata runs 4:00:

```workout-timer
type: interval
work: 20
rest: 10
rounds: 8
```

`preset: Tabata` (20 s work, 10 s rest, 8 rounds) and `preset: EMOM` (a round every minute for 10 minutes) are built in. A saved preset with the same name replaces them.

<details>
<summary>All parameters</summary>

| Parameter             | Default     | What it does                                                            |
| --------------------- | ----------- | ----------------------------------------------------------------------- |
| `type`                | `countdown` | `countdown`, `interval` or `stopwatch`                                  |
| `duration`            | `30`        | Seconds (countdown; for interval the work of each round)                |
| `work`                | —           | Interval: seconds of work per round (replaces `duration`)               |
| `rest`                | `0`         | Interval: seconds of rest after each round's work                       |
| `rounds`              | `1`         | Rounds (interval)                                                       |
| `sound`               | `true`      | Beep when time is up                                                    |
| `autoStart`           | `false`     | Start as soon as the note opens                                         |
| `showControls`        | `true`      | Show start, pause and reset                                             |
| `preset`              | —           | Start from a preset (saved, `Tabata` or `EMOM`); parameters override it |
| `exercise`, `workout` | —           | Restart the timer when you log a set for this exercise or workout       |
| `superset`            | `false`     | Canvas export only: draw this exercise and the next one as a superset   |

</details>

## Guided session

A `workout-session` block at the top of a workout note (command **Insert guided session**) walks you through it one exercise at a time: which set you're on, the target, what you did last time, a **Log set** button and the rest timer, which starts when you log a set.

![A guided session on a phone: set 3 of 4 of the squat with the rest running on both the session and the sets card, the log form opened by Log set, then the next exercise with its rest timer running](assets/session.png)

````markdown
```workout-session

```

## Squat

```workout-sets
exercise: Squat
sets: 4
targetReps: 8
targetWeight: 100
rest: 180
```
````

The plan is the note itself: each `workout-log` or `workout-sets` block with an `exercise` is a step, in the order they appear, with its `sets`, `targetReps` and `targetWeight`. The rest comes from the `workout-sets` block's own `rest`, else from the `workout-timer` in the same `##` section (the default preset without one). The session and the sets card share one countdown. The session counts the sets you logged today in this workout, so it picks up where you left off when you reopen the note. An exercise without `sets` stays current until you log a set of a later one; **Previous** and **Next** move freely.

Following a program that changes week by week? The session and every sets card show "Week N": how many weeks (Monday to Sunday) you trained this workout, this one included, read from your log. Weeks you skip don't count, so after a break you go on where you left. Turn **Week on workout cards** off in Settings if you don't need it.

## Workout duration

A `workout-duration` block estimates how long a workout note takes: the rest from its timers plus the time for each set, next to how long your last session really took.

<img src="assets/duration.png" width="420" alt="Estimated duration card with rest time, set time and the last session">

```workout-duration
workout: Workouts/Push Day.md
```

`workout` can be a path in the vault, a path relative to this note, or just the note's name; leave it out to estimate the current note. Seconds per rep and per set come from [Settings](#settings).

## Exercise types

An exercise page is a note in your exercise folder. Its frontmatter says what the log form should ask for and which muscles the exercise trains. **Create exercise page** makes one for you.

```yaml
---
exercise_type: strength
tags:
  - chest
  - triceps
---
```

| `exercise_type`      | The log form asks for                        | Also accepted                                                |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| `strength` (default) | reps, weight                                 | `bodyweight`, `weights`                                      |
| `timed`              | duration                                     | `duration`, `time`, `timer`, `interval`, `hold`, `isometric` |
| `distance`           | distance, duration (optional)                | `running`, `run`                                             |
| `cardio`             | duration, distance and heart rate (optional) | —                                                            |
| `custom`             | only the fields you list under `parameters`  | —                                                            |

Yoga works the same way: each pose is a `timed` exercise, so the form asks only how long you held it. The example notes include a morning yoga flow with a guided session.

![A yoga flow on a phone: the guided session on Downward Dog, the log form asking only for the hold's duration, and the sets card with the first hold logged](assets/yoga.png)

For a sport that logs something else (a climbing grade, attempts, whether you sent it), make your own type in **Settings → Exercise types**: give it a name and pick its fields, built-in ones like reps and weight or new ones (number, text or yes/no). It then shows up in the type list when you create an exercise, which writes `exercise_type: <your type>` in the page. The built-in types can't be changed, but **Duplicate** starts a type from one. Deleting a type only stops offering it: exercises that use it keep their fields and logged sets.

`type:` works the same as `exercise_type:`. You can also add fields to one exercise under `parameters`, for example rounds for jump rope:

```yaml
---
exercise_type: timed
parameters:
  - key: rounds
    label: Rounds
    type: number
    required: false
---
```

If you change an exercise's type after logging it, **Convert exercise** moves the existing sets over and lets you choose which old field goes where.

## Your data

Every set is one row in `workout_logs.csv`, so you can open it in a spreadsheet, back it up, or sync it like any other file.

```csv
date,exercise,reps,weight,volume,origine,workout,timestamp,notes,protocol
2025-01-17T10:30:00.000Z,Bench Press,8,100,800,[[Push Day]],Push Day,1737138600000,,standard
```

<details>
<summary>Columns and editing by hand</summary>

| Column                     | Meaning                             |
| -------------------------- | ----------------------------------- |
| `date`                     | When the set was logged (ISO 8601)  |
| `exercise`, `workout`      | Exercise and workout name           |
| `reps`, `weight`, `volume` | Volume is reps × weight             |
| `origine`                  | Link to the note it was logged from |
| `timestamp`                | Unique ID of the row (milliseconds) |
| `notes`, `protocol`        | Free text and training technique    |

Exercise types with their own fields (`duration`, `distance`, `heartRate`, or your `parameters`) add columns at the end. `blockId` holds the `id` of the `workout-sets` block a set was ticked in, so two blocks of the same exercise in one workout keep their own sets; it is empty for sets logged elsewhere. The last column, `weightUnit`, is `kg` or `lb`: the unit of that row's `weight` and `volume`. An empty value means the unit in the settings.

If you edit the file by hand, keep the header row, and wrap any value that contains a comma, quote or line break in double quotes. Notes starting with `=`, `+`, `-` or `@` are stored with a leading `'` so spreadsheets don't run them as formulas; the plugin hides it again.

</details>

Everything stays in your vault. The plugin writes to the clipboard only when you click a copy badge (a muscle tag in the dashboard), and never reads it.

AI agents such as Claude Code can read your log with the plugin's own rules through the [Workout Planner MCP server](https://github.com/SpatariuRares/workout-planner-mcp), an optional separate download for computers that runs locally and never changes your vault. Settings → Getting started has a link to it.

### Dataview and Templater

The plugin exposes `WorkoutPlannerAPI` (also `window.WorkoutPlannerAPI`) once it has loaded.

```dataviewjs
const s = await WorkoutPlannerAPI.getExerciseStats("Bench Press");
dv.paragraph(`Best: ${s.prWeight} × ${s.prReps} on ${s.prDate}`);
```

<details>
<summary>API reference and more examples</summary>

| Method                       | Returns                                                                                                                                                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getWorkoutLogs(filter?)`    | Sets, each with `date`, `exercise`, `reps`, `weight`, `volume`, `workout`, `notes`, `timestamp`, `protocol`. `weight` and `volume` are in the settings unit; `enteredWeight` and `enteredUnit` are what was logged                                    |
| `getExerciseStats(exercise)` | `estimatedOneRepMax`, `totalVolume`, `maxWeight`, `prWeight`, `prReps`, `prDate`, `totalSets`, `averageWeight`, `averageReps`, `lastWorkoutDate`, `trend`                                                                                             |
| `getExercises(filter?)`      | Exercise names, sorted: the file names of your exercise pages (subfolders included), or the names in your log when you have no exercise pages. `{ tag: "chest" }` keeps the exercises whose page has that tag, so it is empty without exercise pages. |

`getWorkoutLogs` accepts `exercise` (partial, case-insensitive), `workout`, `dateRange: { start, end }`, `protocol` and `exactMatch`.

Recent squats, in Dataview:

```dataviewjs
const logs = await WorkoutPlannerAPI.getWorkoutLogs({
  exercise: "Squat",
  dateRange: { start: moment().subtract(30, "days").format("YYYY-MM-DD") },
});
dv.table(
  ["Date", "Reps", "Weight"],
  logs.map((l) => [l.date.slice(0, 10), l.reps, l.weight]),
);
```

In a [Templater](https://github.com/SilentVoid13/Templater) template, to start a note with your latest numbers:

```markdown
## Squat

<%\*
const s = await WorkoutPlannerAPI.getExerciseStats("Squat");
tR += s.totalSets
? `Best ${s.prWeight} × ${s.prReps} (${s.prDate}), last session ${s.lastWorkoutDate}`
: "No squats logged yet";
%>
```

</details>

## Settings

Set the CSV and exercise folders, the default weight unit, the weight step of the **+/−** buttons, timer presets, your own protocols (name, short label and color), and the seconds per rep and per set used by the duration estimate. **Run all** under Advanced runs every maintenance task after an upgrade.

Changing the weight unit doesn't relabel old sets: each set keeps the unit it was logged in.

**Start new program** (a beta feature: you can turn it off in Settings → Beta features) archives the program you just finished and creates the notes of the next one. Under Settings → Programs, set the current-program folder (the notes you train from), the archive folder and the archive name (`{date}` becomes today's date). The command is a wizard of four steps, and nothing is written before the last one; Cancel at any step changes nothing:

1. **Archive**: the folder the notes go to, each workout note with its sessions and exercises, and the notes it leaves in place (notes without workout blocks, subfolders). You can rename the archive folder here.
2. **Days**: name the days of the new plan ("Upper A", "Day 1"). A name that is empty, can't be a file name, is used twice or is the name of a note that stays in the folder stops you here. With no days, the command only archives.
3. **Blocks**: fill each day with **+ Exercise**, **+ Chart** and **+ Timer** (the forms of the insert commands), **+ Session** and **+ Duration** (once a day; a new day starts with the session block, which you can remove). Edit a block with ✎, a double click or Enter, remove it with ×, and move it within its day by dragging its grip or with ↑/↓. An exercise with no page, a name two pages claim and a timer preset that no longer exists are warnings, not errors.
4. **Summary**: everything that will happen. **Archive and start** moves the notes with Obsidian's file manager, so links to them keep working, then creates one note per day in the current-program folder, with its blocks in the order you gave them (each exercise opens a section of its own) and ids of its own, so every new day starts at Week 1.

No set is deleted, and charts and the dashboard keep your whole history. Older sets of the archived notes, logged before notes had an id, are given their note's id, so a new note with the same name starts at Week 1; the log is backed up first, and the preview says how many sets get one.

To keep an index of your programs, set **Current index note** and turn on **Write index on archive** (the preview can turn it on or off each time). Archiving then writes an index note in the archive folder, with a section per archived note listing the exercises it links, and rewrites the current index note to list the new plan's days, each with the exercises it links. A note already in the archive folder is never overwritten.

<details>
<summary>All commands</summary>

Open the command palette (`Ctrl/Cmd + P`) and type the name.

| Command                                                            | What it does                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Create workout log                                                 | Log a set                                                                 |
| Create example notes                                               | Add sample exercises, workouts, logs and a dashboard                      |
| Open getting started guide, Start the tour                         | Open the guide in the examples                                            |
| Show what's new                                                    | Show what changed in each version                                         |
| Insert workout chart / table / sets / timer / dashboard / duration | Insert a block through a form                                             |
| Insert guided session                                              | Insert a `workout-session` block at the cursor                            |
| Create exercise page                                               | New exercise page with type and tags                                      |
| Add exercise block                                                 | Add a section for an exercise with its sets block, with name autocomplete |
| Convert exercise                                                   | Move an exercise's sets to another exercise type                          |
| Manage muscle tags                                                 | Edit `muscle-tags.csv`                                                    |
| Generate tag reference                                             | Create a note listing every muscle tag                                    |
| Audit exercise names                                               | Find the same exercise logged under different spellings                   |
| Export workout to canvas                                           | Lay out the current workout on an Obsidian canvas                         |
| Create CSV log file                                                | Create an empty log                                                       |
| Import from Strong or Hevy                                         | Add the sets of a Strong or Hevy CSV export to the log                    |
| Start new program                                                  | Archive the current program and create the new plan's day notes (beta)    |
| Migrate exercise types, Add missing IDs to code blocks             | Maintenance after upgrading from older versions                           |

</details>

## Troubleshooting

- **Conflict with Workout Block (`workout-block`).** Both plugins register `workout-log` code blocks and use `workout_logs.csv` as the default log file name. Disable one of the two plugins before using the other.

- **A table or chart is empty.** Check the exercise name and the `dateRange` (charts default to the last 30 days). With `exactMatch: true` the name must match exactly.
- **An exercise is missing from the heat map.** Its page needs muscle `tags` and must be in the exercise folder. Bodyweight and timed exercises show up only under **Sets** or **Reps**.
- **The log form asks for reps and weight for a plank.** Set `exercise_type: timed` in the exercise page.
- **The timer makes no sound on my phone.** Tap **Start** once; phones block sound until you touch the page.

## Installation

### From community plugins

1. Open **Settings → Community plugins**
2. Search for **Workout Planner**
3. Select **Install**, then **Enable**

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/SpatariuRares/obsidian-workout-plugin/releases/latest)
2. Create the folder `your-vault/.obsidian/plugins/workout-planner/`
3. Copy the downloaded files into that folder
4. Enable the plugin in **Settings → Community plugins**

## Support

Workout Planner is free and open source. If it helps your training, you can [buy me a coffee](https://buymeacoffee.com/spatariurares). Found a bug or missing something? Open an [issue](https://github.com/SpatariuRares/obsidian-workout-plugin/issues).

Every language except English is machine-translated, so some phrases may sound off. If yours reads strangely, corrections are welcome.

## Credits

Charts use [Chart.js](https://github.com/chartjs/Chart.js) (MIT). Workout Planner is released under the [MIT License](LICENSE).

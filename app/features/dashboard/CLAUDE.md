# Dashboard feature notes

Loaded when working under `app/features/dashboard/`. Project-wide rules stay in the root `CLAUDE.md`.

## workout-dashboard

```yaml
title: Training overview
dateRange: 30
widgets: [summary, heatMap, volume, recentWorkouts] # order shown; unset = all (DASHBOARD_WIDGET_IDS)
recentWorkoutsLimit: 5
volumeTrendDays: 7
```

Grid ("inventory") layout, one line per widget (`column row width height`, 1-based; `widgets` is ignored):

```yaml
layout: grid
columns: 3 # the columns the grid was made for
grid.summary: 1 1 3 1
grid.heatMap: 1 2 2 2
```

The grid rules (no overlap, inside the columns, at least the widget's `minColumns`, first-fit packing, reading order) are only in `app/features/dashboard/layout/gridLayout.ts` (pure); `dashboardGrid.ts` turns a block's `grid.<id>` lines into placements and back and its problems into messages. The view draws the placed widgets in reading order and sets `--workout-grid-columns` / `--workout-cell-column` / `--workout-cell-row`; the columns follow the dashboard's width (`columnsForWidth`, one `ResizeObserver` per dashboard): as saved when they fit, packed again (`fitColumns`) when narrower. `GridEditor` (`dashboard/ui/`) is the modal's grid: tiles, stash, pointer drag (listeners on the document) and keyboard; it calls only `gridLayout`.

The widgets live in one registry, `app/features/dashboard/widgets/dashboardWidgets.ts` (`DASHBOARD_WIDGETS` with label, `minColumns`, render and `settings`; `resolveWidgets(params)`); the view loops over it. A widget's `settings` are what its ⋮ → `EditWidgetModal` shows; a number setting carries the schema's `min`, a `max` for the form only (not in `dashboardBlock`, so blocks already holding more keep rendering), a `step` and an optional `unit`; a choice or toggle has no default of its own (the schema's is the one). Their types are in `widgets/widgetSettings.ts`, and a widget that also draws a setting's options (the heat map's toggles, `muscle-heat-map/heatMapSettings.ts`) shares the setting object with the registry. Every form draws a setting with `createSettingControl` (`dashboard/modals/widgetSettingControl.ts`): the widget menu and the dashboard form (recent workouts limit, volume trend days, shown only while their widget is on the dashboard, checked before Insert/Update). Widgets read their defaults from `dashboardBlock.defaults` (typed: a parameter with a default is never undefined there; every enum widget option has one), never a literal. A widget's figures table is a `CardTable` (header and phone `data-label` from one label), its empty state `Feedback.renderEmpty(card, message, { append: true })`. `minColumnsOf(id, columns)` is a widget's minimum width clamped to the grid. `InsertDashboardModal` is the form (checkboxes + ↑/↓ order) and writes `widgets` only when it differs from the default, so untouched dashboards get later widgets; `EditDashboardModal` (the processor's edit action, in the ⋮ of every dashboard's header) patches the change. The old `showSummary`/`showQuickStats`/... flags were removed: the schema skips them, so such blocks show every widget. A block without an `id` is found by its body (`CodeBlockMatch { body, lines? }`: the processor's `source`, within `ctx.getSectionInfo`'s lines when Obsidian gives them, which it doesn't inside a callout in Live Preview; it must be the only match) and gets an `id` when saved. `EmbeddedDashboardParams` holds only block parameters; what the view knows besides them (its note and how to find it without an id, for the widget menus; its edit action; the protocol picked in the pie chart) is `DashboardViewState`, passed to `render`/`createDashboard` separately.

Code blocks written by the insert modals also carry an `id`, used to find the block when it is edited.

## Adding New Dashboard Widgets

1. Create widget in `app/features/dashboard/widgets/[widget-name]/`
2. Create business logic in `business/` subdirectory
3. Draw it in a `WidgetContainer` (`app/features/dashboard/ui/`, a BlockCard) and build its content from the kit (`StatCard.row` for figures, `ChipGroup` for a choice; DESIGN.md "Dashboard")
4. Add its id to `DASHBOARD_WIDGET_IDS` (`dashboard/types.ts`) and an entry to `DASHBOARD_WIDGETS` (`widgets/dashboardWidgets.ts`); the view and the modals read the registry
5. Add widget UI strings as keys in `app/i18n/locales/en.json` and read them with `t()` (see "Internationalization")

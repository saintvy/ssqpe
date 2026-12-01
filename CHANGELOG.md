# Changelog

All notable changes to SSQPE will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project intends to use [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.6] - 2026-12-01

### Added

- Press Esc to return to the main menu from either graph view.
- The question mark beside the language selector lists shortcuts for the main menu and the plan viewer.

## [0.5.5] - 2026-12-01

### Added

- Compare two saved plans directly from the home history list. Use the Compare button beside Clear or hold Ctrl to select plans.

## [0.5.4] - 2026-12-01

### Changed

- The operator trees show known subtree durations in muted italics when operator time is unavailable, in both single-plan and comparison views.
- Adaptive Join titles abbreviate Hash Match as `HMatch`.

## [0.5.3] - 2026-12-01

### Added

- Resize either operator tree in comparison mode by dragging its inner edge. The details drawers slide in from the corresponding edges of the graph.

## [0.5.2] - 2026-12-01

### Added

- The home screen setting shows unchosen Adaptive Join branches with muted cards and edges or removes them from the layout. It applies to single-plan and comparison graphs.
- Adaptive Join graph titles show the runtime choice as `HJoin` or `NLoops`.

### Fixed

- Dragging the comparison background or scrolling pans both graphs together. The camera range follows both graphs as plans and branches are moved.

## [0.5.1] - 2026-12-01

### Added

- Compare two saved or local plans in one workspace with a shared zoom, independent operator trees and details panels, and a switch for the foreground plan.
- Drag each plan independently or hold Ctrl to move an operator and its descendants. Reset view restores the original alignment and clears branch offsets.

## [0.4.3] - 2026-11-30

### Added

- Subtle indentation guides in the operator tree and branch highlighting on hover.

## [0.4.2] - 2026-11-30

### Fixed

- Restore separate operator and descendant elapsed times in the tree and graph. Compute row-mode residuals within a worker and mark unavailable attribution explicitly.

## [0.4.1] - 2026-11-30

### Changed

- The graph and Time view show the reported operator elapsed counter. Statement timing, CPU, compilation, and peak used grant follow the active tab.
- Row comparisons and summaries cover all executions, including parallel workers and rescans. Operator details expose unrounded counts and raw per-thread counters.
- Similar subtrees display the metrics of the selected instance and identify its root NodeId.

### Fixed

- Missing and partial counters retain their unknown state. Skipped operators no longer trigger row-estimation alerts.
- UTF-16 SQL Server plan exports open through the file picker and drag-and-drop.

## [0.3.4] - 2026-08-03

### Added

- The Rows view now starts with query-wide output, operator-throughput, and rows-read statistics derived from `RunTimeInformation`.

### Changed

- `MemoryGrantInfo.GrantWaitTime` moved from the Memory summary to the Time statistics tree.

## [0.3.3] - 2026-08-03

### Changed

- Row counts below one thousand now use one decimal place, with the decimal portion visually de-emphasized in the tree, graph cards, and operator details.

## [0.3.2] - 2026-08-03

### Fixed

- Memory usage bars are now normalized per operator: granted memory is the 100% reference and used memory shows its actual share of that grant.

## [0.3.1] - 2026-08-03

### Added

- Added a Memory metric view with a query-level `MemoryGrantInfo` tree and operator spill details, comparing granted and used memory while showing `ReadsFromTempDb / WritesToTempDb` counters.

## [0.3.0] - 2026-08-03

### Added

- The Time view now shows statement-level `WaitStats` before the operator tree, with independently normalized time and `WaitCount` scales and localized explanations for common wait types.

## [0.2.11] - 2026-08-03

### Added

- Adaptive Join details now show the actual join type selected at runtime from `RunTimeCountersPerThread.ActualJoinType`.

## [0.2.10] - 2026-07-28

### Added

- Added inline plan renaming from the viewer header, with saved-history synchronization.
- Added persistent drag-and-drop ordering for saved plans on the home screen.

### Changed

- Reusable subplans are anchored near the midpoint of their call sites and packed into shared rows when their zones do not overlap.

### Fixed

- Restored pointer-click selection from operator-list rows after pointer capture could retarget the click to the list container.

## [0.2.9] - 2026-07-28

### Added

- Added plan-level total execution time, compilation time, and peak query-memory usage to the plan summary when SQL Server reports those values.

### Fixed

- Horizontal dragging in the operator list now keeps pointer capture during fast movements.

## [0.2.8] - 2026-07-28

### Added

- Added per-section copy controls to operator details, using two-column TSV for property tables and line-oriented plain text for expressions and column lists.

### Fixed

- Graph camera bounds now follow the rendered zoom level and reserve space for the open details drawer, preventing hidden rightmost nodes and excessive empty panning at reduced zoom.

## [0.2.7] - 2026-07-28

### Fixed

- Row-estimate bars, graph cards, and severity badges now compare `EstimateRows` with actual rows per execution instead of cumulative `ActualRows` from all executions.

## [0.2.6] - 2026-07-28

### Added

- Added a Show Raw Plan viewer for the complete source XML and Copy controls to both raw-plan and SQL-text viewers, including an offline clipboard fallback.

### Changed

- Replaced the Metric label with an Expand all control for collapsed operator-list subtrees.
- Text viewers now preserve long lines and expose horizontal scrolling instead of wrapping them.

### Fixed

- Show SQL Text now displays every `StatementText` from the current ShowPlan batch instead of stopping after the selected statement; long batches remain fully scrollable.

## [0.2.5] - 2026-07-28

### Added

- Added collapsed-by-default, expandable sections for operands and predicates, output columns, and defined values in operator details.

### Changed

- Graph cards now show the estimated current-operator elapsed time and self cost instead of raw subtree elapsed time and subtree cost.
- Renamed `ActualCPUms` labels to "Actual elapsed CPU time" in the English interface and its Russian equivalent.

## [0.2.4] - 2026-07-28

### Changed

- Replaced CPU in the Time list metric with a mode-aware current-operator elapsed-time estimate that handles cumulative Row Mode counters and node-only Batch Mode counters without recursively double-counting Row subtrees.

## [0.2.3] - 2026-07-28

### Changed

- Redesigned the Time list metric to show only SQL Server runtime counters: dark Actual Elapsed Time, bright CPU, and CPU as the numeric value.

## [0.2.2] - 2026-07-27

### Changed

- Replaced fixed leaf-slot graph positioning with contour-based tidy-tree packing so sibling subtrees use nearby free space while preserving node clearance and parent centering.
- Added a subtle application-version label beside the SSQPE title.

## [0.2.1] - 2026-07-27

### Fixed

- Derived operator time now considers every measured descendant, and the Time list value shows the derived operator contribution instead of inclusive elapsed time.
- Collapse controls no longer fall through to row selection or begin horizontal list panning.

## [0.2.0] - 2026-07-27

### Changed

- Changed the plan graph to a top-down layout with sibling branches arranged around their parent axis.
- Added collapsible operator-list subtrees and graph-camera focus from list selection.
- Added bidirectional camera focus: selecting a graph node now reveals and centers its matching list row.
- Redesigned the Rows metric as overlapping estimated/actual ranges normalized to the largest row count, with PEV2-style severity colors.
- Made list metric backgrounds opaque and enlarged collapse controls that appear on row hover.
- Labeled and documented the derived exclusive elapsed-time approximation in operator details.
- Wrapped each metric bar and numeric value in one opaque sticky column that masks scrolling operator names, and changed graph controls to wheel scrolling with Ctrl+wheel zooming.
- Derived exclusive time now traverses untimed child operators to the nearest descendants with elapsed counters.
- Improved large-graph panning by skipping off-screen card rendering, avoiding an unnecessary 100% scale layer, coalescing drag updates to animation frames, and suspending graph hit-testing during a drag.
- Refined selection clearing, details visibility, and horizontal list dragging without Ctrl.
- Replaced emoji language flags with self-contained inline SVG icons.

## [0.1.0] - 2026-07-27

### Added

- Offline parsing and visualization of SQL Server ShowPlan XML.
- Time, cost, and row-estimation views.
- Interactive graph navigation and operator details.
- Local history and English/Russian localization.
- Reusable-subplan detection and PEV2-style severity badges.

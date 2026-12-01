# SSQPE — SQL Server Query Plan Explorer

SSQPE is a self-contained, offline visualizer and analyzer for Microsoft SQL Server ShowPlan XML files. It is a vibe-coded SQL Server analogue of [PEV2](https://github.com/dalibo/pev2): open one HTML file, load a plan exported by SQL Server Management Studio, and inspect the operator tree without sending the plan anywhere.

> Project status: early preview. The parser already handles the supplied actual, estimated, parallel, cursor, multi-statement, columnstore, spill, and spool plans, but SQL Server ShowPlan is a large format and uncommon operators may still need refinement.

## Highlights

- One portable HTML file with no server, build step, CDN, or runtime dependency.
- Drag-and-drop, file picker, and pasted ShowPlan XML input.
- Actual and estimated rows, elapsed time, CPU, estimated cost, executions, reads, spills, warnings, predicates, objects, output columns, and per-thread counters.
- A hierarchical operator list with Time, Cost, Rows, and Memory views.
- A compact contour-packed, top-down, pannable, and zoomable node graph whose cards show operator-only elapsed time and estimated operator cost, with expandable nodes and a lockable details drawer.
- PEV2-style severity badges for elapsed time relative to the selected statement and errors in total estimated rows.
- Structural detection of repeated subtrees, grouped by shape. Selecting an instance displays its own NodeIds and runtime counters.
- Multi-statement plans and statements that do not contain a physical operator tree.
- English and Russian UI with the selected language remembered locally.
- Local plan names and browser-only history backed by IndexedDB.

## Quick start

1. Download [`app/ms-sql-plan-analyzer.html`](app/ms-sql-plan-analyzer.html), or download it from a GitHub Release.
2. Open the file in a current Chrome, Edge, or Firefox browser.
3. Drop an SSMS `.sqlplan` file onto the page, choose a file, or paste ShowPlan XML.

No web server is required. The HTML file can be copied to an offline workstation and opened directly.

### Exporting a plan from SSMS

1. Display an estimated plan with **Ctrl+L**, or include the actual execution plan with **Ctrl+M** and run the query.
2. In the execution-plan tab, choose **Save Execution Plan As…**.
3. Open the resulting `.sqlplan` file in SSQPE.

## Controls

Hover over the question mark beside the language selector to see the keyboard shortcuts for the main menu and the plan viewer.

| Action | Control |
| --- | --- |
| Pan the graph | Drag with the left mouse button |
| Zoom the graph | Hold **Ctrl** and use the mouse wheel over the graph |
| Scroll the graph vertically | Use the mouse wheel over the graph |
| Pan the operator list horizontally | Drag with the left mouse button |
| Scroll the operator list vertically | Use the mouse wheel |
| Collapse or expand a list subtree | Select the chevron beside its parent operator |
| Expand every list subtree | Select **Expand all** above the operator list |
| Inspect an operator | Click its graph node or list row; each view centers its camera on the matching operator in the other view |
| Expand long operator metadata | Select the Operands and predicates, Output columns, or Defined values heading in the details drawer |
| View or copy SQL text | Select **Show SQL text** to display every statement from the current ShowPlan batch in source order, then select **Copy** if needed |
| View or copy ShowPlan XML | Select **Show raw plan** to display the complete source XML, then select **Copy** if needed |
| Clear the selected operator | Click it again or click empty graph space |
| Keep details closed | Select **Keep details hidden** in the details drawer |
| Reset graph position and zoom | Select **Reset view** |
| Return to the main menu | Press **Esc** while viewing one or two plans |

Under **Graph settings** on the home screen, **Show unchosen Adaptive Join branches** is enabled by default. Unchosen branches appear with muted cards and edges. Clear the checkbox to exclude them from the layout in both single-plan and comparison graphs. Adaptive Join cards show the runtime choice as **HMatch** or **NLoops** when available. Estimated plans show all branches.

## Comparing two plans

To compare plans already in **Saved plans**, click **Compare** beside **Clear**, then select two plans. Click the first plan again to deselect it. Turning off **Compare** keeps the first selection and restores ordinary plan opening. Hold **Ctrl** to enable selection temporarily.

Select **Compare plans** on the home screen. Choose a saved plan or a local file for each side. Each operator list has its own statement selector, metrics, and details drawer. Use the **Plan 1** and **Plan 2** toolbar buttons to hide or show the lists. Drag the inner edge of either list to resize it, or focus the divider and use the left and right arrow keys.

The blue-grey and brown graphs start with their roots a quarter-card apart. Drag the background or use the mouse wheel to pan both graphs together. The available range follows the current positions of both graphs. Drag a card to move its entire plan, or hold **Ctrl** and drag the card to move just that operator and its descendants. Repeated branches appear in place so each occurrence can be aligned separately. **Ctrl + mouse wheel** zooms both plans around the pointer.

Use **Foreground** to pin either plan above the other. The default **Last clicked** starts with Plan 1 in front. You can select an obscured operator from its own list. **Reset view** restores both roots, all branch positions, and 100% zoom.

## Reading the metrics

The header follows the selected statement. Elapsed time and CPU come from `QueryTimeStats`, compile time from `QueryPlan.CompileTime`, and peak used grant from `MemoryGrantInfo.MaxUsedMemory` (KB). Hover over a header value to see its source and original units.

| Display | Calculation and interpretation |
| --- | --- |
| Operator elapsed | Bright shows time attributed to the operator, dark shows descendants. Both segments use the same statement-wide scale. For a row-mode worker, subtract the sum of immediate child subtree times on the same worker from its inclusive timer. Batch-mode and exclusive-profile timers supply own time directly. A leaf takes its reported timer. |
| Subtree elapsed | Row-mode inclusive timers supply the worker subtree time. For an exclusive timer, add the child subtree times if all inputs can be matched. The chart uses the worker with the longest known subtree when all worker totals are available. Details identify that worker and preserve the original maximum `ActualElapsedms`. |
| Operator CPU | Sum of `ActualCPUms` across threads. Parallel workers can accumulate more CPU time than the elapsed duration of the statement. |
| Estimated / actual rows | Both sides cover all executions. The estimate normally equals `EstimateRows × (1 + EstimateRebinds + EstimateRewinds)`. Actual rows are the sum of `ActualRows` across threads. For example, two workers returning 40 and 80 rows in one parallel scan produce 120 rows. |
| Row summaries | Root output counts the rows emitted by the roots. Rows through operators counts each row at every operator it passes. Rows read covers operators reporting either a read estimate or an actual read counter. A missing input leaves the corresponding total unknown. |
| Cost | Optimizer cost units. Operator cost is derived by subtracting immediate child subtree costs from the parent subtree cost. A missing cost or negative residual appears as a dash. |

A striped bar indicates unavailable attribution. Exchanges, missing active-worker timers, ambiguous worker matches, and negative residuals can prevent a split. In the operator tree, muted italics show the subtree duration when operator time is unavailable and the subtree duration is known. A bright segment alone can represent known own time with unknown subtree duration. Calculated times carry an ≈ prefix.

The details drawer shows row counts and reported millisecond counters without display abbreviations. The thread section preserves individual XML attributes. A reported zero stays zero. A counter missing from an active thread makes the aggregate unknown. Threads with zero recorded executions can omit counters. If every thread omits a counter, SSQPE shows a dash.

Clock badges compare operator-only elapsed time with the selected statement’s recorded elapsed time. The thresholds are above 10%, 40%, and 90%. Several operators may exceed the same threshold. Row badges compare total estimated and actual output using factors above 10×, 100×, and 1000×. A difference can originate in the number of executions as well as the rows returned per execution. Operators with zero recorded executions receive no row-error badge.

Filtered Key Lookups and RID Lookups are a special case. Their `EstimateRows` can already describe the output across all executions. SSQPE uses the supplied value directly and exposes it as `EstimateRows (XML)` in details. [Key Lookup properties](https://sqlserverfast.com/epr/key-lookup/) and [RID Lookup properties](https://sqlserverfast.com/epr/rid-lookup/).

For counter definitions and timing examples, see the [Microsoft Showplan operator reference](https://learn.microsoft.com/en-us/sql/relational-databases/showplan-logical-and-physical-operators-reference), [SQLServerFast operator properties](https://sqlserverfast.com/epr/common-properties/), and [Paul White’s operator timing measurements](https://sqlperformance.com/2021/03/sql-performance/execution-plan-timings).

## Privacy and local storage

Plan parsing happens entirely in the browser. SSQPE makes no network requests and does not upload query text, object names, predicates, or runtime statistics.

Opened plans, the selected interface language, and the graph setting are stored in the browser's IndexedDB/local storage for the local HTML origin. Use **Clear** on the history screen to remove saved plans.

SQL and raw-plan viewers preserve long lines and provide horizontal and vertical scrolling instead of wrapping their content.

Execution plans can contain sensitive SQL text, database names, schema names, object names, literals, and operational statistics. Review a plan before sharing it or attaching it to a public issue.

## Development and tests

The committed smoke test has no package dependencies and uses an installed Chrome, Chromium, or Edge browser:

```bash
node tests/browser-smoke.mjs
```

In a public clone it runs against an embedded synthetic ShowPlan fixture. Maintainers can keep a private `Test data/` directory; when present, the same test automatically opens every `.sqlplan` and `.sqplan` file below it and performs additional regression checks.

Set `CHROME_PATH` if the browser executable is not in a standard location.

## Publishing

The repository includes three dependency-free GitHub workflows:

- `ci.yml` runs the synthetic browser smoke test on pushes and pull requests;
- `pages.yml` publishes the single HTML file as the GitHub Pages `index.html` from `main`;
- `release.yml` creates a GitHub Release and attaches a versioned standalone HTML file when a `v*` tag is pushed.

For example, after updating the changelog:

```bash
git tag v0.3.4
git push origin main --tags
```

## Contributing

Bug reports and focused pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a change. Please use anonymized plans or minimal synthetic fixtures in public reports.

For security-sensitive reports, follow [SECURITY.md](SECURITY.md).

## Inspiration and acknowledgements

- [PEV2](https://github.com/dalibo/pev2) by Dalibo inspired the interaction model, subtree visualization, and severity thresholds.
- [html-query-plan](https://github.com/JustinPealing/html-query-plan) was used as a reference for the SQL Server ShowPlan format and operator presentation.
- Reingold and Tilford's [tidy-tree algorithm](https://www.reingold.co/tidier-drawings.pdf) inspired the contour-based graph packing.

SSQPE is an independent project and is not affiliated with or endorsed by Dalibo, Microsoft, or the html-query-plan maintainers. Microsoft, SQL Server, and SSMS are trademarks of the Microsoft group of companies.

## License

[MIT](LICENSE)

# Design contract

Follow the shared presentation and confirmation rules in `AGENTS.md` and the per-post target in `targets.md`. For Hosted work, match the sheet within the article only; leave the host shell and shared assets intact, including during full restyles.

The active project's `input/design_sheet.html` is authoritative for presentation. Read the entire sheet for full builds and restyles. For local changes read its instructions, affected specimens and applicable rules — including inherited styles, tokens, media queries, states and behavior — expanding to the full sheet only when dependencies are unclear or changes are global. An explicit user override takes precedence. Report irreconcilable conflicts instead of deviating.

## Change the sheet

For the agent command `--change-design-sheet [FILE]`, resolve the project, read its memory and save a temporary copy of the current fragment for the review check. With a supplied local HTML file, run for example

```sh
npm run change-design-sheet -- design_sheets_examples/kernel-notes.html --project ebpf
```

Use the requested file and slug. This replaces only `input/design_sheet.html` and prints the previous sheet's backup path. If installation fails, stop and report the error. Without FILE, use the sheet already in input. Check relative font, image and stylesheet dependencies against the source location. Keep the reference separate from published assets.

Continue in the same agent session with the full [build instructions](01_prompt.md). Restyle the entire page including the shell, navigation, article and existing components even if the Markdown build reports “up to date”. Scope changes to the selected project. Preserve the draft, baseline Markdown, IDs, review history and snapshots. Replace superseded design rules in project memory. Report the active sheet, backup if created, changed outputs and comparison results. To restore an earlier design, pass its backup path to the same agent command.

## Match and verify

1. Within the affected scope, map each article role before editing to its specimen counterpart: page chrome, title, metadata, heading levels, prose, links, lists, quotes, tables, inline and block code, captions, disclosures, diagrams and controls. Exclude guide-only text and styling. For missing roles use the nearest equivalent and its tokens; document any inference. Existing CSS, component defaults and old memory values yield to the current sheet.
2. Reproduce hierarchy and visual weight precisely: fonts, sizes, weights, tracking, line heights, emphasis, contrast, opacity, rules, borders, radii, shadows, icon strokes, column widths, alignment, gutters, margins, padding, gaps, indentation, vertical rhythm, breakpoints, themes and interaction states. Avoid extra decoration or emphasis.
3. Render the specimen and preview at identical widths and zoom after fonts load. Check desktop, 360px, 320px and both sides of relevant breakpoints in each supported theme. Compare screenshots and computed values for each used role; measure bounding boxes and actual gaps between adjacent elements, including stacked headings and expanded sections, with varied copy lengths and states. Use `visual-checks.md` for the defect and proof checklist; for scoped work include affected components, boundaries and consumers of changed shared rules.
4. Fix unexplained differences and repeat the comparison before declaring a match. Run the normal preview and review-card checks too. If a fix conflicts with the sheet or supplied content, do not make the conflicting change: keep the sheet and author text, add an annotation proposing the minimal fix, report it in chat, and wait for explicit approval per the [conflict protocol](visual-checks.md#design-sheet-conflict-protocol). Report widths, themes, representative measurements, findings, deviations and any unverified items.

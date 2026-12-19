# Build a blog post

Apply shared protected-path, confirmation, presentation and stop-when-verified rules from `AGENTS.md`. Resolve the design target from `input/design.json`: for Hosted posts read only the matching mode section of `targets.md` and the declared API guide. The base template, shared site assets and global styling instructions below apply to Standalone only; for Hosted posts use the host shell and provided components.

Read the full `current/blog.md` and `input/design_sheet.html` for full builds and restyles, plus `memory.md` if present. Reuse working components from `current/dist/` where applicable. Run `node scripts/check-ai-blocks.js` before building. For `ai-program`, read the relevant syntax in `pipeline/ai-blocks.md` and use `--emit --block ID` for the compiled contract; preserve values, IDs, captions and ordered actions. Follow plain-language and JSON briefs directly.

Resolve the project first. Post-specific hooks live in `project.config.js`; project paths are relative to `projects/<slug>/`, while `scripts/`, `pipeline/`, `public/` and `templates/` stay at the repo root.

## Build the article

- Install dependencies with `npm ci` on a fresh checkout. The preview renders ordinary Markdown directly and places existing AI components at their fences. Run `node scripts/workflow.js --build` to refresh the saved fragment from the draft and existing components. For targeted component builds, read only `pipeline/workflow.md` → “Rebuild one component”.
- Write article contents, starting with its heading or breadcrumb, to `current/dist/article.html`. `templates/base.html` supplies the Standalone document, header, `<main>`, table of contents, footer and shared assets. Use `current/dist/article.css` and `current/dist/article.js` only for styling and behavior specific to the article; the server loads them when present.
- Reuse shared styles and controls from `public/` only where they match the sheet. Keep routine edits to the article fragment and optional assets. If a new article replaces the old one, review generated assets and keep only what the new article uses.
- Render the Markdown as HTML while preserving wording, spelling, capitalization, punctuation, heading hierarchy and order. Keep technical claims as written and flag suggested corrections for review. Use the design sheet for presentation and necessary interface labels.
- Generate article content only to fulfill an explicit fenced `ai-*` request, at that block's position. Preserve specified sequence and supplied text, adding the minimum text needed for content, controls or accessibility. Where a brief is ambiguous, choose the narrowest interpretation supported by the draft and flag material ambiguity.
- For an `ai-instruction-html` region, follow its instruction and render the enclosed Markdown in one component. Preserve heading levels, fenced code, tables, inline code and links. Match the article and design sheet, keeping review anchors exact.
- Give selectable passages and `ai-*` component wrappers stable element IDs and a `data-review-source` attribute with a unique, exact excerpt from the Markdown. For multiline excerpts encode line breaks as `&#10;` and escape HTML characters. On a stepped interactive, set `data-review-step` on its wrapper to the current zero-based step whenever it changes.
- Keep wrapper IDs stable across revisions. Listen for `preview:restore-step` on that wrapper, read the zero-based index from `event.detail.step`, and restore the closest available step immediately using the normal step handler. See `current/dist/article.js` for the existing example.

## Suggest changes as annotations

- Carry existing review cards through a rebuild of the same post, including applied and rejected cards. Preserve their IDs, targets, revisions and proposals so status still matches the review log. If an authorized change removes a target, report that conflict for review.
- Annotate only when you can point to a concrete issue or offer a specific insight that improves the article. Prioritize factual errors, consequential ambiguity, and places a reader is likely to misunderstand the explanation.
- Put each AI suggestion in a closed `<details class="annotation">` in `current/dist/article.html`, immediately after its target. Copy this structure, replacing the example data. The preview supplies review controls and displays the reason and proposal from JSON.

  ```html
  <p id="opening-example">The author's words.</p>
  <details class="annotation" id="review-opening-example" data-target="opening-example">
    <summary>Suggested change</summary>
    <script type="application/json" class="annotation-data">
    { "id": "review-opening-example", "revision": 1, "target": "opening-example", "kind": "text",
      "source": "Exact Markdown excerpt.", "reason": "Why the revision would help.",
      "proposal": "Exact replacement for the Markdown excerpt." }
    </script>
  </details>
  ```

- Use `kind: "text"` for a Markdown replacement, or `kind: "interactive"` for a targeted change to an `ai-*` block and component. For an interactive, use an exact excerpt from its source block and name the affected step in the proposal. Preserve the annotation ID when revising the same suggestion and increase `revision` whenever its contents change. Escape any literal `<` inside JSON strings as `\u003c`.
- Keep authored text intact during annotation. The preview records element requests and reader decisions in `ai-cache/conversations.md`. Use `--annotate` to create/revise suggestions and `--apply-review` to apply reader requests and accepted suggestions; flag instructions are in `AGENTS.md`.

## Trace the data before animating

- Use the compiler's derived values and action list when rendering `ai-program`. Track each `move` item from its named source to its destination, group consecutive moves in one beat, and wait for them to land before `reveal`. For a supported `trace`, run `node scripts/traces.js PATH_TO_BLOG BLOCK_ID` and embed its output as inert data. Render each state from that model and flag conflicts with the expected result.
- Before coding, trace input values through each conversion to the final output. Identify relevant fields, original cells or positions, significant order, and units or number bases. Use one source for the data and derive displayed values from it. Verify the conversion and label the result clearly.
- For each transition, identify what stays, moves, appears and fades. Give each moving item a stable identity, keep its visual association with its source, and draw it once at its current position. When a value becomes a lookup key, move the same visible value into the destination cell. Reveal dependent results once their inputs arrive. Use the same path in reverse.

## Make the visual readable and continuous

- Keep type large enough to read at the actual article width. Reserve space for labels and values throughout the motion. Wrap labels or adapt the layout on narrow screens. Preserve meaning in text or shape as well as color. Keep captions and controls in a stable layout and update them from the same step state.
- For canvas, set the backing buffer from rendered CSS dimensions and current device pixel ratio. Draw in CSS pixels with a matching transform. Refit and redraw on size or pixel-ratio changes, and redraw when fonts load. Inspect canvas at 1× and high DPI.
- Use the timing in the source brief when supplied; otherwise about 200–300 ms works as a starting point for a single move or fade. For HTML elements prefer `transform` and `opacity` for movement and fades. Stagger changes where order carries meaning.
- For canvas, draw each frame with `requestAnimationFrame` and calculate progress from elapsed time. On new input, cancel the pending frame and retarget from the currently displayed state. Make Prev, Next and keyboard navigation land on the correct step even when used rapidly. Stop scheduling frames when the transition finishes.
- Honor `prefers-reduced-motion` in CSS and JavaScript. Show the destination state immediately with the same information and controls.

## Verify the result

- Start the local preview with `node scripts/server.js` and open `http://127.0.0.1:3000/`. For a parallel project set `BLOG_PROJECT` to its slug and choose another `PORT`; pass the same slug to `--project` on the checker.
- Run `node scripts/check-preview.js` (Node.js 22+, Chromium) for repeatable checks. Use `--browser /path/to/executable` to pick a browser, `--workspace /path/to/copy` for a separate checkout, and `--no-sandbox` where the sandbox cannot start.
- For a rebuild with existing cards, copy the current `current/dist/article.html` before editing and pass its path with `--before`; the checker verifies every original card retains its metadata and valid target.
- Compare rendered article text with the Markdown, allowing for HTML formatting and Markdown syntax. Check title, headings and prose for wording changes or extra copy, and verify each `ai-*` block output and step order.
- For visual work, apply the checklist and proof rules in `visual-checks.md` within the affected scope. If browser tools are available, inspect start, intermediate and destination states on desktop and narrow layouts, including hover/focus/error/empty/loading states. Check for missing or duplicated data, clipping, layout shifts, overflow, overlaps, and mismatches between graphics, captions and controls. Exercise forward/backward navigation, keyboard controls, rapid direction changes, resize and reduced motion.
- Report the output path, checks actually performed and every suggested change (including annotations added for design-sheet conflicts) in chat. If browser verification is unavailable, say which interactions remain unverified.

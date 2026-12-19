# Visual defect hunt

Apply this checklist to the full post for builds and restyles, or to affected components, boundaries and shared dependencies for scoped work. Read once per unchanged version. Use sections A–K applicable to the affected behavior and always follow the verification, proof and reporting rules below. The active `input/design_sheet.html` remains authoritative, but it does not excuse known visual defects. Hunt these problems aggressively; do not wait for the user to point them out.

Before starting, read the project's `memory.md` for earlier corrections and accepted fixes. After verification, update it with durable lessons as described under "Remember fixes".

## A. Motion and layout stability

- **Hover/active layout shift.** Animating width, height, margin, padding, top/left, font-weight, or border-width pushes neighbors around. Animate only `transform` and `opacity`; keep a transparent border at rest; use `box-shadow` or `outline` for emphasis; use a hidden pseudo-element trick for bold-on-active tabs.
- **Transform overlap.** `scale()` does not shift layout, but the element can visually collide with neighbors or be clipped by its parent. Check bounds, overlap, and z-index during the hover state.
- **Hover flicker loop.** If the element moves or shrinks away from under the cursor, hover drops, it returns, and repeats. Put the hover target on a stable wrapper and animate the child.
- **Content-injection shift.** Error messages, validation text, banners, toasts, and loaded data push content down. Reserve space or use overlays.
- **Image, video, and embed shift.** Missing `width`, `height`, or `aspect-ratio`.
- **Font-swap shift.** Fallback and web font metrics differ. Use `font-display` plus `size-adjust` or metric overrides.
- **Skeleton mismatch.** Skeleton dimensions differ from the real content.
- **Scrollbar shift.** Opening a modal or a taller page makes the scrollbar appear or disappear and the layout jumps. Use `scrollbar-gutter: stable`.
- **Changing numbers jitter.** Counters, timers, and prices need `font-variant-numeric: tabular-nums`.
- **Animation hygiene.** Audit `transition: all`; missing `prefers-reduced-motion`; missing exit animations (abrupt unmount); animations replaying on re-render; entrance animations that flash unstyled content; distracting infinite animations.

## B. Visual containment, overflow, clipping

- **Visual hierarchy overflow.** A child, label, connector, badge, or nested card extends past its logical parent even though the DOM never overflows. Compare child bounds against parent bounds.
- **Text overflow.** Long words, URLs, emails, translated strings (30–40% longer), and user-generated content. Fix with `overflow-wrap: anywhere`, line-clamp, or ellipsis with a tooltip or expand.
- **Flex/grid blowout.** Flex children need `min-width: 0`; grids need `minmax(0, 1fr)`.
- **Over-clipping.** `overflow: hidden` cuts off focus rings, shadows, dropdowns, and tooltips. Use `overflow: clip` with `overflow-clip-margin`, or portal the popover.
- **Rounded-corner leak.** Children bleed past parent `border-radius`. Also check nested radii (inner radius = outer radius − padding).
- **Popover viewport collision.** Tooltips and menus run off-screen at edges and need flip/shift logic.
- **Unequal card heights in rows** and **orphaned last items in grids**.

## C. Layering and positioning

- **Z-index wars.** Modal under toast, dropdown under sticky header. Use a tokenized z-index scale. Remember that `transform`, `filter`, and `opacity` create stacking contexts; `isolation: isolate` is useful.
- **Fixed/sticky obstruction.** Headers hiding anchor targets (`scroll-margin-top`); cookie banners or chat widgets covering CTAs; bottom nav covering content (needs bottom padding).
- **Sticky silently broken** by an ancestor with `overflow`.
- **Invisible overlays or pseudo-elements stealing clicks** (`pointer-events`).

## D. Responsive and viewport

- **Horizontal page scroll** from one rogue element. Test at 320px.
- **Mid-range widths** (for example 768–1100px and ultrawide) where layouts break between breakpoints.
- **Mobile viewport units.** `100vh` vs `dvh`/`svh`, safe-area insets, and the keyboard covering inputs.
- **Fixed pixel widths**, no `max-content` width on large screens, and unreadable line lengths (>~75ch).
- **Zoom and text scaling.** The layout must survive 200% zoom and larger system fonts.
- **Touch targets under ~44px.**

## E. Interaction and input

- **Hover-only functionality** inaccessible on touch. Gate with `@media (hover: hover)` and watch for sticky hover on mobile.
- **iOS input zoom** when input font-size is under 16px.
- **Missing pressed, disabled, loading, and focus-visible states**, and double-submit on buttons.
- **Modal behavior.** Focus trap, Escape to close, scroll lock without layout jump, focus return.
- **Form issues.** Label association, `inputmode`/`type`, autofill styling, Enter to submit, number inputs changing on scroll.
- **Cursor and selection.** `cursor: pointer` on clickable elements; no text selection on double-clicked buttons.

## F. States and content robustness

Stress-test every component with 0, 1, 2, and 100 items; empty strings; huge strings; missing images; slow or failed loads; error and empty states; RTL; emoji; and large numbers. Most "looks great in the demo" bugs live here.

## G. Typography, spacing, alignment

- Spacing and font sizes off the token scale; inconsistent icon sizes.
- Icon/text baseline misalignment and 1px misalignments.
- Orphans and ragged headings (`text-wrap: balance` and `pretty`); too many font weights.
- Low-contrast secondary text; text over images without a scrim.
- Hardcoded colors and values instead of design tokens.

## H. Theming, media, loading

- **Flash of wrong theme** on load.
- **Dark mode gaps.** Hardcoded colors, shadows that vanish, transparent PNGs, fixed-color SVGs.
- **Image problems.** Stretched without `object-fit`, blurry on retina, lazy-loading the LCP image, no fallback for broken images.
- **SSR hydration mismatches** (dates, locale, window checks, random IDs).
- **Re-render flicker and layout thrash.**

## I. Checkable accessibility

Focus visibility, keyboard reachability, color-only meaning, contrast ratios, icon-only buttons without labels, heading order, missing alt text, and `prefers-reduced-motion`.

## J. Browser quirks

Safari: `overflow: hidden` + `border-radius` + `transform` clipping bug, `backdrop-filter` prefixing, and date inputs. Also `:has()`/container query support and gap fallbacks.

## K. Workflow-specific stability

- Preserve review-anchor IDs, exact `data-review-source` excerpts, wrapper IDs, and `data-review-step` values when fixing visuals.
- Keep `preview:restore-step` behavior working after every step change.
- Keep built-component source hashes fresh; do not leave stale `data-built-source` values.
- Preserve author wording, order, supplied copy, and existing review cards. Do not add explanatory copy just because a fix was needed.
- Check canvas refit, DPR handling, font-load redraw, rapid direction changes, and reduced-motion destination states.

## Make the hunt real: verification, not vibes

Do not say "checked for overflow" without measurements when a browser is available. Use the repo's `node scripts/check-preview.js` as the baseline, then run browser measurements (Playwright, Puppeteer, or CDP) and inspect screenshots.

- **Multi-viewport sweep.** Reuse the preview checker’s page overflow measurements at 320, 360, 375, 400, 540, 768, 1024, 1200, 1440 and 1920px. Also check both sides of relevant breakpoints. Page measurements alone cannot establish local containment.
- **Containment audit script.** For every element meant to show hierarchy, compare each child's `getBoundingClientRect()` to its parent's. Also flag `scrollWidth > clientWidth` and any element extending past the viewport width.
- **Sibling overlap check.** Flag unintended bounding-box intersections between siblings.
- **Motion stability test.** Record bounding rects of the target's neighbors and ancestors; trigger hover, focus, or active; sample mid-transition and at the end; fail if anything other than the target moved.
- **CLS measurement.** Use `PerformanceObserver` with `layout-shift` during load and interaction.
- **Stress-data pass.** Test long, empty, and many-item content.
- **Screenshot review.** Capture hover, focus, error, empty, and loading states, not only the default state, on desktop and narrow layouts.
- **Interactive audit.** Check every interactive at start, intermediate, and destination states, forward and backward, with rapid navigation, resize, fonts loaded, and reduced motion. Check for missing/duplicated data, clipping, overlaps, and mismatches between graphics, captions, and controls.
- **Themes and zoom.** Check every supported theme, high DPI, and 200% zoom.

If the browser is unavailable, do static analysis and explicitly report which measurements and interactions remain unverified.

## Proof standard: no claims without evidence

The hunt is not complete until every claim has reproducible evidence shown to the user. Reading CSS, eyeballing a screenshot mentally, or saying "looks fine" is not proof.

- **Reproducible evidence only.** Every check names the exact command/script/tool, viewport width, theme, state, selector or component, and the measured result. Prefer numeric output: bounding rects, overflow amounts, `scrollWidth` vs `clientWidth`, overlap counts, neighbor movement in px, CLS score, DPR, or explicit pass/fail output.
- **Show the raw proof.** In the chat report, include the actual audit output or a compact evidence table with the measurements, not just a conclusion. Save screenshots and audit logs to a referenced path (for example `projects/<slug>/ai-cache/visual-checks/` or a temporary path printed in the response) and tell the user which files show which state. Attach or display images when the interface supports it.
- **Proof of clean.** "No issues found" requires stating the exact scope tested (widths, themes, states, interactive steps, stress data) and the measured values proving it, for example `scrollWidth === clientWidth at 320/375/768/1024/1440/1920`, `0 containing-child escapes`, `0 unintended sibling overlaps`, `0px neighbor movement during hover/step change`, `CLS 0`.
- **Proof of fix.** A fixed defect needs before-and-after evidence from the same check at the same viewport/theme/state showing the defect value and the passing value afterward. Re-run the check that detected it, plus the normal preview checks.
- **False-positive handling.** If a measurement flags an intentional design feature, report the measured finding, explain why it is intentional or a design-sheet choice, and mark it as a confirmed-inspected exception rather than silently ignoring it.
- **Unverified is explicit.** If a browser, font, screenshot, or state cannot be checked, list it as unverified with the reason. Never upgrade an unverified item to PASS.
- **Suspicion without proof is reported, not chased blindly.** If you think there may be an issue but cannot obtain evidence after a reasonable check, stop investigating and tell the user in chat: the suspected problem, where it might be, why it is unproven, and the exact check that would confirm or rule it out. Do not burn tokens on speculative probing or present the suspicion as a confirmed defect.

## Findings report

Every build or visual-change response must include a findings report shown to the user: what was checked, what was found, what was fixed, evidence for each result, and what remains. "No issues" is not acceptable without evidence of the checks performed.

Use a compact evidence table, grouping identical results by scope. Reference saved logs for detail. Keep the following order and combine empty categories into one line:

1. **Fixed issues** — defect, location, check that detected it, before/after measurement, and what changed.
2. **Conflicts and suggested design changes** — see the protocol below; include the annotation ID, severity, location, conflict, proposal, and whether it is reversible.
3. **Found but not fixed** — reason it was left alone (for example awaiting approval, missing browser, or outside scope).
4. **Unproven suspicions** — suspected issues that could not be confirmed with evidence, what check would confirm them, and that they are not claimed as defects.
5. **Evidence and checks performed** — an evidence table or raw output covering viewport widths, themes, interactive states, measured containment/overlap/motion/CLS values, screenshot file paths reviewed, and explicit remaining limits.
6. **Memory updates** — which durable lessons were added or updated in `memory.md`.

## Design-sheet conflict protocol

1. **Prefer a non-conflicting fix.** First preserve the design intent and fix the defect around it. Example: keep a designed hover scale but wrap the hover target so neighbors do not move.
2. **Do not silently deviate from the sheet.** If the only fix changes a rule or intent in the design sheet (or conflicts with supplied content), do not make that change yet. Preserve the design sheet and author text.
3. **Annotate the conflict.** Add or update a review annotation on the relevant target using the normal annotation structure from `pipeline/01_prompt.md`, with `kind: "interactive"` for a component fix or `kind: "text"` as appropriate. Explain the defect and the proposed minimal change.
4. **Tell the user in chat.** Report the conflict under "Conflicts and suggested design changes" with:
   - ID and severity
   - Location (file/component/step)
   - Problem and how it was detected
   - Design sheet rule it conflicts with
   - What is proposed, and whether it is reversible
   - Suggested design change and the reason
5. **Wait for approval.** Only after the user approves in chat or accepts the annotation in the review log may you make the conflicting change. Never leave a known issue unmentioned because it is "intended by the design".
6. **After approval**, apply the minimal fix, add a nearby code comment such as `/* DESIGN-CONFLICT #3: see report */`, and report the resolved conflict in the findings report. Keep a record in the annotation/review flow and update project memory when the lesson recurs.

Every suggested change must appear in the chat reply as well as in its annotation. Do not rely on the reader opening the preview annotations to discover it.

## Remember fixes

Read `projects/<slug>/memory.md` before each build, restyle, annotation, review apply, or fix. After verification, update it with one dated bullet per durable lesson (ideally under 45 words): prior pitfalls in this project, accepted design-sheet conflict fixes, and recurring preferences. Keep memory as reusable rules, not a copy of the review log or task list.

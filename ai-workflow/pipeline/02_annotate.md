# Annotate the blog

Follow shared protected-path, confirmation, presentation and stop-when-verified rules in `AGENTS.md`. Read the project's `memory.md` before annotating and update it separately with durable lessons.

Use the annotation format from the “Suggest changes as annotations” section of `01_prompt.md` only. For article-wide review read the full draft and inspect corresponding output. For targeted revisions read the affected passages, cards, related log entries and dependencies. Use `visual-checks.md` for visual findings and changes. Annotate visual defects that conflict with the design sheet under the conflict protocol, and report every suggestion in chat.

Review the article for concrete factual problems, consequential ambiguities, or issues in a requested interactive. Add only suggestions with a specific reason and a practical proposal. Copy a working `details.annotation` block and its JSON structure from the current article or the pipeline example. Use an exact Markdown excerpt and a stable target ID. Keep the author's wording and existing interactions intact. Edit only the annotation blocks or the element IDs they need in `current/dist/article.html`.

For a structured interactive suggestion, name the saved step ID when available and quote the source field the proposal would change. Keep the exact excerpt in the annotation's `source` field.

For a latest `suggest` decision, use the saved reviewer feedback to revise that annotation under the same ID with a higher revision. Process feedback on an existing annotation once. Keep an unchanged proposal's revision and respect prior accept and reject decisions. If a note was applied, leave that issue resolved unless the article introduces a separate issue. Leave review decisions to the reader in the preview. Element change requests are handled by `--apply-review`.

Verify the edited annotation data with `node -e "const path = require('./scripts/layout').layout().articleHtml; require('./scripts/review-log').readAnnotations(require('node:fs').readFileSync(path, 'utf8'))"`. For a project set `BLOG_PROJECT` to its slug. Report the annotation IDs added or revised.

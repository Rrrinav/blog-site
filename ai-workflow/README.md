# Blog workflow

Write an article in Markdown, preview it locally with interactive components, review AI suggestions in the page, and export a standalone page, a Hosted fragment or a static site.

[Design targets and runnable Hosted example](pipeline/targets.md) cover the per-post contract, local host snapshot and export. Existing projects default to Standalone.

This repo is the tool, not the blog. Each blog lives in its own project under `projects/<slug>/`.

## Setup

Requires Node.js 22 or newer.

```sh
npm ci
npm start
```

Open <http://127.0.0.1:3000>. Edits to `projects/<slug>/current/blog.md` appear on reload. AI components use the last build in `current/dist/`.

The design sheet gallery is at <http://127.0.0.1:3000/internals/design-sheets> on the local preview server only.

## The review loop

1. Click **Select element** in the preview header, then click the part of the article you want changed. Describe the change and queue it.
2. AI suggestions appear inside the article as expandable cards. Accept, reject, or ask for changes with feedback.
3. In your agent session, ask for `--apply-review`. Accepted suggestions and queued element requests are applied to the Markdown and the rendered article, then saved as a numbered revision under `projects/<slug>/revisions/`.
4. Ask for `--annotate` to add new suggestions or revise ones you asked to change.

## Commands

| Command | What it does |
| --- | --- |
| `npm start` | Live preview at <http://127.0.0.1:3000>. |
| `npm run change-design-sheet -- FILE --project <slug>` | Install a local HTML reference and back up the old sheet. Only the agent command restyles the article. |
| `npm run build` | Rebuild the whole article from Markdown and its saved components. |
| `npm run build -- --block <id>` | Rebuild one component only, with browser checks. |
| `npm run snapshot -- [label]` | Save a numbered copy of the current article, optionally with a label. |
| `npm run revert -- <number>` | Replace the current article and assets with a saved revision and update review status. |
| `npm test` | Run the test suite. |
| `npm run finalize` | Export one standalone page or Hosted fragment to `projects/<slug>/finalized/<id>/`. |
| `npm run site` | Export the static site into `site/`. |
| `npm run site -- --all` | Export every project (requires all Standalone) into `site/<slug>/` with a shared index. |
| `npm run check:blocks` | Validate every AI fence. Add `-- --emit` for all compiled data or `-- --emit --block ID` for one structured block. Both validate the full draft. |
| `npm run check:preview` | Measure page overflow from 320 to 1920px and check the preview in a Chromium-based browser. Add `-- --browser PATH` to pick the browser. |
| `npm run guard -- --operation delete\|replace\|rewrite --path PATH [--candidate FILE] [--confirm]` | Check a destructive operation or whole-file rewrite against protected paths before running it. `--confirm` is only for explicitly approved operations. |

### Agent flags

These are requests you make to your agent, not shell commands:

| Flag | Effect |
| --- | --- |
| `--change-design-sheet [FILE]` | [Restyle and verify the full post](pipeline/design.md) using a new HTML file or the existing sheet. |
| `--build` | Build or refresh the full article. |
| `--build --block <id>` | Rebuild a single component. |
| `--annotate` | Add or revise AI suggestions. |
| `--apply-review` | Apply accepted suggestions and queued element requests, then save a numbered revision. |
| `--reset-checkpoint` | Check the review log, copy `current/blog.md` into `input/blog.md`, strip review cards, and clear revisions and the review log. |

## Projects

```
projects/<slug>/
  input/blog.md              baseline draft (updated by --reset-checkpoint)
  input/design.json          optional per-post design target
  input/design_sheet.html    visual reference, replaced via --change-design-sheet FILE
  current/blog.md            editable article
  current/dist/              rendered HTML, CSS, JS
  revisions/0001/            first saved snapshot
  ai-cache/conversations.md  review log
  memory.md                  project-specific lessons and recurring preferences
  project.config.js          project-specific directives and checks
  site.config.js             site name and description
  finalized/                 standalone or Hosted exports
```

Finalizing also updates `../blogs/<project>.md` using the exact project name. Edit `current/blog.md` because each successful export replaces the archived copy. The archive preserves the complete Markdown, including AI instructions and component definitions. Set `BLOG_ARCHIVE_DIR` to redirect the archive, including when using a custom projects directory.

Preview, build, and export use `current/`. The preview shows “edited” when the current files differ from the newest snapshot. Reverting leaves saved snapshots intact. `--reset-checkpoint` squashes the local history: it copies the current article into `input/`, removes review cards from the rendered article, and clears revisions and the review log.

Select a project when more than one exists:

```sh
npm start -- --project <slug>
npm run build -- --project <slug>
```

`BLOG_PROJECT=<slug>` works in place of the flag. With exactly one project, no selection is needed. `scripts/`, `pipeline/`, `templates/`, and `public/` are shared by every project.

## Paths

Every path can be overridden by a CLI flag, an environment variable, or both. Flags win over environment variables, and the defaults below reproduce the normal layout.

| Flag | Environment variable | Default |
| --- | --- | --- |
| `--project` | `BLOG_PROJECT` | the only project |
| `--projects-dir` | `BLOG_PROJECTS_DIR` | `projects` |
| `--workspace` | `BLOG_WORKSPACE` | this repository |
| `--input-dir` | `BLOG_INPUT_DIR` | `input` |
| `--current-dir` | `BLOG_CURRENT_DIR` | `current` |
| `--dist-dir` | `BLOG_DIST_DIR` | `current/dist` |
| `--cache-dir` | `BLOG_CACHE_DIR` | `ai-cache` |
| `--revisions-dir` | `BLOG_REVISIONS_DIR` | `revisions` |
| `--finalized-dir` | `BLOG_FINALIZED_DIR` | `finalized` |
| `--templates-dir` | `BLOG_TEMPLATES_DIR` | `templates` |
| `--public-dir` | `BLOG_PUBLIC_DIR` | `public` |
| `--site-dir` | `BLOG_SITE_DIR` | `site` |
| `--host` | `HOST` | `127.0.0.1` |
| `--port` | `PORT` | `3000` |

Host and port apply to the preview server. Directory flags are relative to the project root, except the workspace-level ones. Site export replaces the whole output directory, so point `--site-dir` at a dedicated folder.

## More

- [AI programs](pipeline/ai-blocks.md) — fence syntax for generated components.
- [Visual defect checks](pipeline/visual-checks.md) — mandatory layout-shift, overflow, stress-state, measurement and design-conflict checks.
- [Rebuild workflow](pipeline/workflow.md) — staged component rebuild and finalize.
- [Reset checkpoint](pipeline/04_reset_checkpoint.md) — review the log, squash the current article into `input/`, and clear local history.
- [Build instructions](AGENTS.md) — protected paths, confirmation/guard rules, operation guide routing, stop-when-verified and project memory.

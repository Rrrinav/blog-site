# Edit, rebuild, and finalize a post

Read only the section for the requested operation. Shared rules (protected paths, confirmation, presentation, memory, stop-when-verified) are in `AGENTS.md`. Check the per-post contract in `targets.md` before reusing or rebuilding components; Hosted fingerprints track host capabilities and API version.

## Rebuild one component

For `--build --block ID`. Run `node scripts/check-ai-blocks.js --emit --block ID` to validate the draft and return only that component's compiled contract. Read only the fence, nearby prose, matching output and dependencies; read the project's `memory.md` if present.

Replace `ID` with the structured fence's ID and prepare a temporary candidate:

```sh
node scripts/workflow.js --build --block ID --prepare > candidate.html
```

Edit `candidate.html`. Keep the wrapper ID and any IDs targeted by review cards. Scope styles to the wrapper. Submit only that component:

```sh
node scripts/workflow.js --build --block ID --candidate candidate.html
```

A project can register a builder for the ID under `blocks` in `project.config.js`; then `--build --block ID` rebuilds without `--candidate`.

The workflow stages the replacement and runs Chromium checks with the post's assets before saving. A failed check leaves the saved fragment in place. Use `--browser PATH` to select Chromium or `--static-only` to skip browser checks. Full builds and finalization refuse stale components; `--build --block ID --candidate FILE` refreshes the fingerprint. The workflow carries review cards and decisions forward by ID; cards whose target changed are marked for rechecking. Select a project with `--project SLUG` or `BLOG_PROJECT`.

## Finalize

```sh
node scripts/workflow.js --finalize
```

Hosted posts print `finalized/<id>/article.html` for delivery with its sibling assets. Standalone posts print `finalized/<id>/index.html` and its folder. The export contains current prose, components and used assets, strips suggestion cards and review tooling, and does not modify the draft or review history. Apply accepted reviews before finalizing; the editable draft and review history remain in the workspace.

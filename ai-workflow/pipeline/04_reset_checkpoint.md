# Reset the local checkpoint

Use this workflow only when the user invokes `--reset-checkpoint`.

The reset makes the current article the committed baseline in `input/blog.md`, removes the local revisions, and clears the review log. It is a destructive squash, so verify the review state first.

## Inspect

Read `current/blog.md`, `current/dist/article.html`, `ai-cache/conversations.md`, and the project's `memory.md`. Run the dry run:

```sh
node scripts/checkpoint.js
```

The command verifies that the rendered article is fresh, then prints the revisions, annotations, every review decision and request, and any unresolved items. A nonzero exit means the reset is blocked.

Review the output yourself; do not rely only on the exit code. Confirm that:

- No accepted suggestion or element request is still waiting to be applied.
- Every annotation card has a decision or request.
- Every `suggest` decision has produced a newer annotation revision.
- No card is marked for rechecking.
- Important requirements and feedback are already reflected in `current/blog.md` or another durable project document.

Do not copy review records into `memory.md`. Project memory is for durable lessons, not review history. If an important point is missing from the article or documentation, stop and report it instead of resetting.

## Reset

After confirming the log and the dry-run summary, run:

```sh
node scripts/checkpoint.js --confirm
```

The command copies `current/blog.md` to `input/blog.md`, leaves `current/blog.md` unchanged, strips review cards from `current/dist/article.html` while preserving build fingerprints, deletes the numbered revisions, and removes `ai-cache/conversations.md`. It still refuses to proceed if any unresolved review item remains.

Report the old checkpoint number, the number of revisions removed, whether the rendered article changed, and any point you had to preserve or flag before the reset.

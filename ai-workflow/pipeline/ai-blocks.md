# AI programs

Put an `ai-program` fence at the spot where the component should appear. The first line names the component and gives it an ID. Each following line supplies data, visible copy, or an action. Text after a directive can contain spaces.

## Core syntax

Start with `table ID`, `details ID`, or `interactive ID`.

- Tables use `caption`, `columns`, `row`, and `code-columns`. Self-checks use `question` and `answer`.
- Interactives use `title`, `render`, `controls`, `duration`, `headings`, and `note`. Supply ordered `step` sequences or select a registered trace with `trace NAME`.
- The core parser recognizes `values`, `target`, `expect-probes`, `expect-index`, and `label`. The selected trace computes the states.

## Example consumer — the Unicode post

The example post registers two extra directives, `ascii` and `utf8`, and the `binary-search` trace in `projects/<slug>/project.config.js`. These entries are specific to this post. The following excerpt shows the registration shape.

```js
const { ascii, utf8 } = require('./pipeline/unicode');
const binarySearch = require('./pipeline/binary-search');

module.exports = {
  directives: { ascii, utf8 },
  traces: { 'binary-search': binarySearch },
};
```

### Tables and self-checks

````markdown
```ai-program
table code-point-examples
caption Characters and their UTF-8 bytes
columns Character | Code point | UTF-8 bytes
row A | U+0041 | 41
row ė | U+0117 | C4 97
code-columns 2 3
```
````

Columns and rows use `|` separators. `code-columns` counts from 1. For the ASCII grid, use `ascii 0..127` in place of the explicit columns and rows. It supplies the range for the existing 16-column hex grid.

````markdown
```ai-program
details code-point-check
question What is the code point for ė?
answer U+0117.
```
````

### An interactive with ordered actions

````markdown
```ai-program
interactive utf8-interactive
title Unicode underlying machinery
render canvas
controls ← Prev | Next →
duration 600
utf8 C4/3 97/2

step bytes
  caption UTF-8 stores {character} as {hexBytes}.
  show bytes character-tile
step assemble 1000
  caption {payloadGroups} gives {decimal} in decimal.
  dim prefixes
  move payload -> combined-row
  reveal decimal codePoint
step lookup 750
  caption Look up {codePoint} to find {character}.
  fade bytes combined-row
  show lookup.frame
  move decimal -> lookup.decimal
  move codePoint -> lookup.code-point
  reveal lookup.character
```
````

- `utf8 C4/3 97/2` gives each byte and the width of its leading prefix. The example post's `utf8` directive derives `{hexBytes}`, `{payload}`, `{payloadGroups}`, `{decimal}`, `{codePoint}`, and `{character}`. Use `byte-1.prefix` and `byte-2.prefix` to refer to the original prefix cells in the diagram.
- Indent instructions under a `step`. `show`, `keep`, `focus`, `dim`, and `fade` describe the visible state. `move` names a source item and its destination. Consecutive moves share one motion beat. `reveal` waits for those moves to land. Reuse the same items and reverse the path on Prev.
- `duration` is the default in milliseconds. A number after a step ID gives the duration of the transition into that step and back. `headings FIRST | LAST` supplies alternate scene titles. Use `note` for an exception that needs words.

### A computed trace

````markdown
```ai-program
interactive binary-search-trace
title Find 31
render html
trace binary-search
values 3 8 12 17 23 31 44 59 72
target 31
expect-probes 23 44 31
expect-index 5
label found Found {target} at index {mid}.
```
````

The trace computes every range and midpoint. Expected probes and the result index check the calculation. Omit `label` to use the trace’s default wording, or override one state. Use `expect-index none` for an absent result. The label can refer to `{value}`, `{target}`, `{low}`, `{mid}`, or `{high}`. For the reusable DOM version, keep the `data-trace-data`, `data-trace-values`, and navigation hooks.

## HTML instruction blocks

Use a pair of fences to turn a stretch of Markdown into one HTML component.

````markdown
```ai-instruction-html-begin compilation-fold
Collapse the following content under this summary:
"If you want to read what we did above, in detail ."
```

### 1. Compilation

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
```

```ai-instruction-html-end
```
````

The opening fence takes an optional ID matching `[a-z][a-z0-9-]*`. Include it to enable `--build --block ID` for the saved component. Write a nonempty instruction in the opening fence and leave the end fence empty. The Markdown between them can be empty. Fenced examples, including other `ai-*` fences, are content and receive no separate build. Run `node scripts/check-ai-blocks.js --emit` to see the instruction and content.

Render the enclosed Markdown as article prose inside the requested component. Preserve supplied display text verbatim. Give the wrapper a stable ID (use the opening ID when present) and an exact `data-review-source` excerpt from the instruction or content. Without an opening ID, this excerpt identifies the saved component. Set the saved wrapper’s `data-built-source` to the SHA-256 hash of the block’s exact trimmed source, including both fences, so the workflow can detect stale components. `--build --block ID` writes this hash automatically. Give each reviewable inner element a stable ID and an exact `data-review-source` excerpt of its own.

## Validate and build

Run `node scripts/check-ai-blocks.js`. Add `--emit` to inspect the compiled data. For a registered trace, `node scripts/traces.js PATH_TO_BLOG BLOCK_ID` emits the data for the generated component.

For a review edit, change the relevant declaration or action in the source and mirror it in the preview. Keep IDs stable and anchor the picker to an exact source excerpt, such as `interactive utf8-interactive`. Plain-language and legacy JSON fences remain valid in existing drafts and revisions.

# Per-post design targets

Resolve the selected post's input directory with the normal path flags. Read its
`design.json` before generating or changing content. The contract determines
structure and host capabilities. Use `design_sheet.html` for appearance and
interactions. Changing the sheet leaves the contract and snapshot alone.

## Standalone

Omit the contract or use `{"schemaVersion":1,"mode":"standalone"}`. The optional
`output.format` is `html-document`. Keep the normal editable fragment, shared
preview, optional post CSS and JavaScript, and standalone page templates.
Finalize returns `finalized/<id>/index.html` with its supporting files.

## Hosted

See the [complete contract](../examples/hosted/input/design.json) and
[API documentation](../examples/hosted/input/components.md). Store the local
snapshot alongside the sheet in this post's input directory. Use trusted files
because snapshot scripts execute in the local review origin.

| Field | Version 1 rules |
| --- | --- |
| `schemaVersion`, `mode` | Use the number 1 and `"hosted"`. |
| `target`, `apiVersion` | Required strings identifying the host and interface revision. Bump the version when a host change requires component updates. |
| `output.format` | Required `html-fragment`. |
| `output.files` | Optional allowlist. Defaults to `article.html` (required), `article.css`, `article.js`, `assets/`. Disallowed nonempty outputs cause an error. |
| `output.required` | Optional subset of `output.files` that must be present. Always include `article.html`. |
| `preview` | Local HTML path (default `preview.html`) or an object `{shell, slot, scripts}`. `slot` is an HTML comment (default `<!-- ARTICLE -->`) placed once inside one `<article>`; its id may be omitted or `post-content`. Explicit closing `head` and `body` tags are required. `scripts` are local classic deferred scripts merged into `provides.scripts`. |
| `provides.styles`, `provides.scripts` | Ordered arrays of local CSS and classic deferred JS paths. The server inserts these before post assets unless the shell already links them. Do not repeat them in the shell. |
| `provides.resources` | Other local dependencies such as fonts and images. Only listed host assets are served under `/target/`. Use relative URLs inside stylesheets. |
| `provides.components`, `provides.javascript` | Component names and dotted browser globals, respectively. APIs require scripts. The checker verifies loaded styles and the existence of globals. |
| `documentation` | Local nonempty interface guide, required when components or APIs are declared. Describe markup, signatures, initialization order and events. |
| `visual` | Optional local visual reference file, for example the host snapshot's design sheet. |

Capability arrays default to empty. Use relative paths with letters, numbers,
hyphens, underscores and dots, without hidden files, traversal or symlinks.
See [mediaType](../scripts/design-target.js) for supported extensions. Restart
preview after changing the contract or shell.

### Generate and review

1. Read the contract, documentation and applicable sheet examples. Keep the
   Markdown and fence semantics. Reuse documented markup, styles and APIs.
   Never guess methods. Implement missing behavior locally if permitted.
   Respect the host's shell, typography, metadata and navigation. Flag any
   conflict with authored content or the visual sheet before editing.
2. Use the existing build and staged block commands. Markdown produces semantic
   code, tables and links without Standalone decorations or automatic reading
   time. Keep authored headings. Put each generated component in one stable
   wrapper. Use inert JSON for data, scoped `article.css` and `article.js` for
   custom behavior. Keep preview-only step adapters in the shell. See the
   [two-state example](../examples/hosted/input/preview.html).
3. Build each named component with `--build --block ID` using its project builder
   or `--candidate FILE`. First builds can start without a saved fragment.
   Fingerprints cover fence source, target, API version and declared capabilities.
   Rebuild affected components after a contract change. Legacy unnamed blocks
   without fingerprints still need manual review. Add project checks for API
   behavior beyond the existence of a global.
4. Keep only required article-owned files in `current/dist/assets/`. Reference
   them as `assets/name.ext` from HTML and CSS. The folder is included recursively
   in snapshots and exports. Review records and revision history stay local.
   Revisions cover the editable draft and outputs. Maintain the input snapshot
   separately when reverting across API versions.
5. Run the same preview checks, annotation and review commands. Finalize returns
   `finalized/<id>/article.html`. Insert its contents into the host article and
   load any exported CSS and JS after the host dependencies. Supply the expected
   asset base. Empty CSS and JS are omitted. No shell, host snapshot or review UI
   ships. The static site command refuses any selection containing a Hosted post,
   including mixed `--all` runs, before replacing the site.

### Try it locally

Run from the repository root with Node 22+, installed dependencies and Chromium.
The temporary directory keeps the example and your existing posts untouched.

```sh
export BLOG_PROJECTS_DIR="$(mktemp -d)"
cp -R examples/hosted "$BLOG_PROJECTS_DIR/hosted"
export BLOG_PROJECT=hosted
npm run build -- --block signal
npm run build
npm run check:preview -- --project hosted
npm run finalize
npm start
```

Open http://127.0.0.1:3000/ and try Next, Prev and Select element. The
[project hook](../examples/hosted/project.config.js) generates captions and
controls from the compiled fence. The [article script](../examples/hosted/current/dist/article.js)
uses the snapshot's `Blog.createCanvas`. The browser check samples the painted
pixels and caption color in both states. In a fresh shell run
`BLOG_BROWSER_TESTS=1 npm test` to include the two browser review tests.

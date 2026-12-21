# How to write a blog post

This is the complete authoring reference for this site: the post package, the manifest API, every shared component and CSS class, the theme tokens, and the browser APIs available to an article. The implementation lives in `build.py`, `theme.css`, `style.css`, `main.js`, `canvas.js`, `templates/`, `SPEC.md`, `reference/components.md` and `reference/design_sheet.html`.

A post is **one trusted HTML fragment** in `posts/<path>/article.html` plus **one metadata entry** in `blog-entries.json`. The host supplies the document shell, title, summary, byline, dates, reading time, outline, theme controls, header, footer, previous/next navigation and correction link. The build does not convert Markdown.

Run all commands from the repository root with Python 3.10 or newer. No npm install is needed.

## Contents

1. [Quick start](#1-quick-start)
2. [Post package](#2-post-package)
3. [Manifest reference](#3-manifest-reference)
4. [Article HTML contract and validation](#4-article-html-contract-and-validation)
5. [Headings, IDs and table of contents](#5-headings-ids-and-table-of-contents)
6. [Components and markup](#6-components-and-markup)
7. [Complete CSS class reference](#7-complete-css-class-reference)
8. [Theme, tokens and custom properties](#8-theme-tokens-and-custom-properties)
9. [JavaScript API and runtime](#9-javascript-api-and-runtime)
10. [Search, reading time, navigation and outputs](#10-search-reading-time-navigation-and-outputs)
11. [Custom styles and scripts](#11-custom-styles-and-scripts)
12. [Build, preview, target snapshot and publishing](#12-build-preview-target-snapshot-and-publishing)
13. [Troubleshooting](#13-troubleshooting)

## 1. Quick start

Pick a short stable folder name. It becomes part of the public URL.

```sh
mkdir -p posts/byte-order
```

Create `posts/byte-order/article.html`:

```html
<p>A sensor sends two bytes, <code>12</code> and <code>34</code> in hex.
Should the program report <code>0x1234</code> or <code>0x3412</code>?</p>

<h2 id="wire-order">Which byte arrives first?</h2>
<p>The sensor sends the most significant byte first. That makes
<code>0x12</code> the high byte and <code>0x34</code> the low byte.</p>

<h3 id="combine">Combine the bytes</h3>
<p>Shift the high byte left by eight bits, then fill the empty bits
with the low byte.</p>

<div class="code">
  <div class="bar">
    <span>decode.py</span><span>Python</span><button class="copy">Copy</button>
  </div>
  <pre tabindex="0"><code>high, low = 0x12, 0x34
value = (high &lt;&lt; 8) | low
print(hex(value))</code></pre>
</div>

<h2 id="check">Check the result</h2>
<p>The program prints <code>0x1234</code>. Python can also decode the
same bytes with <code>int.from_bytes</code> <a href="#ref-python">[1]</a>.</p>

<div class="callout note"><b>Note</b>Check the sensor’s data sheet
before choosing a byte order.</div>

<details class="fold references" id="references">
  <summary>References</summary>
  <ol class="refs">
    <li id="ref-python"><a href="https://docs.python.org/3/library/stdtypes.html#int.from_bytes">Python — int.from_bytes</a></li>
  </ol>
</details>
```

Add this object to the existing `items` array in `blog-entries.json` (keep a comma between objects):

```json
{
  "type": "blog",
  "id": "byte-order",
  "path": "posts/byte-order",
  "title": "Reading two bytes from a sensor",
  "excerpt": "Combine two bytes into a single reading and verify the result in Python.",
  "tags": ["Python", "Firmware"],
  "published": "2026-12-18",
  "status": "unlisted"
}
```

Build and preview:

```sh
python3 build.py --check
python3 build.py --serve
```

Open `http://127.0.0.1:8000/posts/byte-order/`. The example is `unlisted`, so it is absent from the homepage. Stop the server with Ctrl+C and run `python3 build.py --serve` again after editing; `--serve` builds once at startup.

Why the example does **not** include `html`, `head`, `body`, `article`, `main`, `header`, `footer`, `nav`, `style`: the builder rejects those elements inside a post fragment. An `<h1>` in the fragment is discarded and logged; the host supplies the title from the manifest. See [section 4](#4-article-html-contract-and-validation).

## 2. Post package

```text
posts/<path>/
├── article.html     required for every published or unlisted post
├── article.css      optional; linked after style.css
├── article.js       optional; deferred after main.js and canvas.js
└── assets/          optional; copied recursively beside the generated page
```

- **`article.html`** is an HTML fragment only. It is rendered into `templates/post.html` inside `<article class="post">`; the source file is not copied into `dist/`. Links to other sites (`http://`, `https://` or `//` on another host) are emitted with `target="_blank"` and `rel="noopener noreferrer"`, preserving any existing `rel` tokens.
- **`article.css`** is emitted as `<link rel="stylesheet" href="article.css">` after the shared styles, so it can override `style.css` for this post. Scope selectors to a unique ID or class and reuse theme variables.
- **`article.js`** is emitted as `<script defer src="article.js"></script>` after `main.js` plus `canvas.js` when required. Use an IIFE or module-style closure to avoid leaking globals. Deferred scripts execute in document order after parsing.
- **`assets/`** is copied recursively into `dist/posts/<path>/assets/`. Reference it with relative URLs such as `assets/trace.png` or `assets/data.json`. Hidden names (starting with `.`) are skipped by the copy helper; symlinks are rejected as unsafe.
- Only `article.css`, `article.js` and `assets/` are copied from the post folder. Other files next to `article.html` are not part of the built site unless referenced through a copied asset (or copied manually by the shell). The fragment itself must reference only paths that exist in the built output; see validation below.
- The build does not sanitise article HTML. Trusted HTML, SVG, WebGL, Web Components, custom renderers and inline HTML structure are allowed. Do not submit untrusted HTML to this pipeline.

The shell around `article.html` provides:

- document `html[lang]`, `data-theme="dark"` default plus persisted `light` preference, and a `js` class added before CSS paints;
- `header.site-head` with wordmark, main nav, theme button and mobile menu;
- `main.reading` containing `<article class="post">`, its `<header>` with the one and only `<h1>`, `.lead`, `.meta`, optional notice, a `<hr>`, optional series navigation, your fragment, `.end-mark`, `.post-nav` and `.correction`;
- `aside.outline` with the generated table of contents, reading progress, copy-link and back-to-top controls, plus the mobile `.up` button;
- `footer.site-foot`, stylesheets, fonts, scripts, RSS link, canonical URL and robots meta.

## 3. Manifest reference

### `site.json`

The global site configuration is validated on every build:

| Key | Required | Rules / use |
| --- | --- | --- |
| `title` | yes | Non-empty site title, used in titles, wordmark, footer and RSS. |
| `author` | yes | Non-empty byline and footer author. |
| `location` | yes | Non-empty location used on the homepage, about page and footer. |
| `url` | yes | Valid `http(s)` URL with a host and no query/fragment. Trailing slash is normalised. Overridden by `SITE_URL` when set. |
| `github` | yes | Valid `http(s)` URL with a host and no query/fragment. Used for header/footer links. |
| `repository` | yes | Non-empty `owner/repo` string used to construct the correction issue URL. Overridden by `GITHUB_REPOSITORY` when set. |
| `description` | yes | Site description for the footer, RSS and preview. Also the fallback for home and About metadata. |
| `homeTitle` | no | Homepage title before the blog name. Defaults to `Writings`. |
| `homeDescription` | no | Homepage description for search, social previews and structured data. |
| `aboutDescription` | no | About page description for search, social previews and structured data. |
| `language` | yes | Non-empty language code used as `<html lang>` and RSS language. |
| `readingWpm` | yes | Positive integer reading speed in words per minute. |

### `blog-entries.json`

The root object is `{ "items": [...] }`. Each top-level item is either a standalone blog object or a series object. Nested series are unsupported.

#### Blog object

| Key | Required | Rules / behaviour |
| --- | --- | --- |
| `type` | yes | Must be `"blog"`. |
| `id` | yes | Non-empty string, globally unique across series IDs and all article IDs. |
| `title` | yes | Non-empty string; escaped in the page title, listing, series nav, RSS and meta text. |
| `path` | yes | Must match `posts/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*`. It is the folder path and URL segment (`posts/foo` → `/posts/foo/index.html`). Paths may not equal or overlap another item's path (no parent/child paths), including drafts. |
| `excerpt` | yes for non-draft | Non-empty string; shown under the title in the article header and on the homepage, and used as the RSS description. Escaped. |
| `published` | yes for non-draft | `YYYY-MM-DD` valid calendar date. Sorts listings and feeds. Future dates do **not** schedule publication. |
| `updated` | no | `YYYY-MM-DD` valid calendar date, on or after `published`. If present, displayed beside the byline as a revision date, used as `lastmod` in the sitemap and included when computing the footer year. RSS uses `published`, not `updated`. |
| `tags` | no | Array of non-empty strings. Defaults to `[]`. Deduplicated after inheriting series tags. |
| `status` | no | `"published"` (default), `"ongoing"`, `"draft"`, `"unlisted"` or `"planned"`. `"ongoing"` is public like `"published"` and automatically adds a WIP notice unless a custom `notice` is supplied. `"planned"` is an alias for `"draft"`: the entry is validated for identity/path/tags but no page is generated until it is ready. Invalid values fail the build. |
| `requires` | no | Defaults to `[]`. Must be exactly `[]` or `["canvas"]`. Canvas elements also enable the helper automatically. |
| `notice` | no | `""` (default), `"Outdated"`, `"WIP"` or `"Archived"` (case-sensitive). Rendered as a warning callout beneath the byline; does not affect visibility. |
| `noticeText` | no | Optional string rendered inside the notice callout; escaped. Only used when `notice` is set, otherwise ignored. |
| `tags` inheritance | — | On a series member the effective tags are `series.tags + blog.tags`, in that order, deduplicated while preserving first occurrence. The member's own `tags` remain in the manifest; the build computes the combined list. |

Unknown extra keys are ignored. Invalid field types or empty required strings stop the build with a `ValueError` message from `build.py`.

#### Series object

```json
{
  "type": "series",
  "id": "packet-path",
  "title": "Inside the Linux packet path",
  "description": "Follow a packet from the network interface to an eBPF program counting in the kernel.",
  "tags": ["eBPF", "Linux"],
  "status": "published",
  "blogs": [
    {
      "type": "blog",
      "id": "headers",
      "path": "posts/headers",
      "title": "Reading an Ethernet header",
      "excerpt": "How much of a packet can an XDP program safely read?",
      "tags": ["C"],
      "published": "2026-12-12"
    }
  ]
}
```

| Key | Required | Rules / behaviour |
| --- | --- | --- |
| `type` | yes | Must be `"series"`. |
| `id` | yes | Globally unique, same rules as blog IDs. |
| `title` | yes | Series title, shown as the group heading and the member article's series navigation summary. |
| `description` / `excerpt` | no | If present, must be a non-empty string. The homepage summary shows `description`, falling back to `excerpt`; both are escaped. This text is display-only and is not part of the search index. |
| `tags` | no | Array of non-empty strings. Shown on the series summary and inherited by every member article (series tags first). |
| `status` | no | `"published"` (default), `"draft"`, `"unlisted"` or `"ongoing"`. `"ongoing"` is public like `"published"` and useful while more parts are being written. A series status is combined with each member status: `draft`/`planned` suppresses the member entirely; `unlisted` makes it direct-only and `noindex`; public listing needs both series and member to be public. |
| `blogs` | yes | Array of blog objects in **reading order**. Nested series are rejected (`Expected blog`). Must be a list; if it produces no public members after filtering, the series itself is omitted from public listings. |
| Nested requirements | — | `requires`, `notice` and dates belong on each member blog object. Series-level values for those keys are not inherited. |

**Visibility matrix**

| Effective status | Direct page at `/<path>/index.html` | Homepage listings | Adjacent nav / series nav | RSS and sitemap | `meta robots` |
| --- | --- | --- | --- | --- | --- |
| `published` | yes | yes | yes | yes | none |
| `unlisted` | yes | no | no | no | `noindex` |
| `draft` | no page generated | no | no | no | — |

A `draft`/`planned` member or a member inside a `draft` series is skipped before required publication checks (`excerpt`, dates, `requires` and article file existence are not checked for it), but its ID, title, tags, status and path are still validated and its path is still reserved/checked for conflicts. Unlisted pages are still generated in full and accessible to anyone with the URL; they are only excluded from discovery outputs. A public source repository still exposes committed drafts. `ongoing` is public and automatically displays a WIP notice unless `notice` is set. `planned` is valid only on blog objects (normalized to `draft`).

**Series member navigation**

- Listed members of a series get a `<nav class="tree series-nav">` block before the article body, with the series title as `<summary>` and links in manifest reading order, numbered with `.ordinal` (`01 ·`, `02 ·`, ...) and a `.current-label` on the current article.
- Previous/next links use the series reading order. Independent (non-series) listed posts navigate chronologically among independent listed posts: `posts` are sorted newest first, then reversed for `prev`/`next`, so previous is older and next is newer.
- Unlisted posts render without adjacent or series navigation.

## 4. Article HTML contract and validation

### Allowed structure

`article.html` is a **fragment**. The builder rejects document declarations (`<!doctype ...>`) and these tags inside the fragment:

`html`, `head`, `body`, `article`, `main`, `header`, `footer`, `nav`, `style`, `link`, `base`

Use semantic fragment markup from `h2` downward (`h2`–`h6`), paragraphs, lists, tables, figures, `details`, `svg`, `math`, `canvas`, etc. An `<h1>` in the fragment is discarded and logged during the build; the host supplies the page title from the manifest. `title` and `meta` are not part of the documented fragment contract either. Author valid lowercase HTML.

The builder preserves script tags in place, including JSON data blocks and executable JavaScript. Classic inline scripts run during parsing, before the deferred site scripts. Use `article.js` for code that needs the Blog API or the complete DOM. The builder loads it automatically, so avoid including it again in the fragment. Put post styles in `article.css`.

### Build checks

The build walks the final generated HTML and the article fragment and fails with an error message when:

1. **Duplicate or empty IDs** exist in a fragment or generated page (`Duplicate or empty HTML id ...`). IDs are compared by exact case, so use lowercase IDs as recommended by `SPEC.md`. The host already uses IDs such as `top`, `theme`, `blog-links`, `tawi`, `writings`, `filters`, `tag-toggle`, `tag-panel`, `series`, `pct`; avoid colliding with them in your fragment.
2. **A local link or resource is missing.** For every `href`, `src` and `poster` in generated HTML:
   - `http://`, `https://` and other URLs with a scheme or host are skipped (remote destinations are not fetched or validated);
   - otherwise the path is resolved relative to the page containing it (or the current page for empty paths); a directory resolves to `index.html`;
   - the target must resolve inside the generated output directory and exist as a file (`...: missing ...`).
3. **A local fragment points at a missing ID.** When a local link contains `#fragment` and the target file is a generated HTML page, the percent-decoded fragment must exist as an ID in that page (`...: broken reference ...`). This covers heading links, citations `#ref-id`, footnotes `#fn1`, `#references`, in-page links and cross-page links.
4. **Manifest rules fail:** duplicate IDs, invalid path patterns or conflicts, unknown `requires`, invalid statuses, missing or invalid fields, invalid dates, `updated` before `published`, invalid `notice`, or invalid series `description`/`excerpt`.
5. **An article fragment includes a forbidden tag**, a doctype, duplicate or empty IDs, or a required file (`article.html`) is missing for a non-draft post.

The checker does not validate remote URLs, arbitrary CSS `url(...)` values, `srcset` or dynamically constructed requests; verify those yourself. `assets/` references in article HTML and `article.css` should use relative paths that exist after the copy.

### Reading time and search extraction

At build time `Inspect` walks the article HTML (after `wrap_references`) to collect headings, prose and word count, and `entry()` embeds escaped `data-headings` and `data-prose` attributes on each homepage entry for offline search.

Excluded from prose/word count and search:

- elements and subtrees: `pre`, `code`, `table`, `figure`, `canvas`, `button`, `figcaption`, `math`, `svg`, `script`, `style`, `output`, `summary`, plus anything inside `#references`;
- class subtrees: `.bar`, `.file-tree`, `.nodes`, `.endnotes`, `.step-text`, `.canvas-buttons`, `.annotation`;
- every `<b>` inside a `.callout` (the short callout label).

Headings `h2`–`h6` are collected separately as heading text (except headings inside `#references` or excluded subtrees). Reading time is `ceil(words / site.readingWpm)`, minimum 1 minute, shown as `<n> min read`.

## 5. Headings, IDs and table of contents

### Writing headings

- Use `h2` for main sections, `h3` for subsections, `h4`–`h6` for deeper levels. The shell owns the only `h1`.
- Heading styles: `h2` uses `--section-size` with a 600 weight and a bottom rule; `h3` uses `--subsection-size` at weight 500; `h4` uses `--minor-size`; `h5` and `h6` use 500 `18px/1.4` Space Grotesk with `16px 0 6px` margins. `h2`–`h4`, `details` and `li` get a `25px` scroll margin for anchor jumps.
- Heading permalink anchors are positioned in the left margin of `h2`–`h4` and revealed on hover or keyboard focus; they become visible inline controls on coarse pointers and at `max-width: 720px`. They are generated by `main.js`, not authored.
- Use stable, unique, double-quoted IDs on headings you expect readers to bookmark or cite:

```html
<h2 id="wire-order">Which byte arrives first?</h2>
<h3 id="combine">Combine the bytes</h3>
```

- If a heading has no `id`, the build generates one from its label by lowercasing, replacing runs of non-word/non-hyphen characters with `-`, trimming hyphens and falling back to `section`, then disambiguating with `-2`, `-3`, etc. Explicit IDs are preserved.
- The outline tree is derived from `h2`–`h6` in document order by heading level. A heading without a matching parent level becomes a root; levels cannot skip the stack logic to create nested nodes beyond the heading order. `References` is always treated as a level-2 entry.

### References heading and `#references`

Two equivalent forms work:

**Explicit disclosure (recommended):**

```html
<details id="references" class="fold references">
  <summary>References</summary>
  <ol class="refs">
    <li id="r1"><a href="https://example.com/source">Source title</a></li>
  </ol>
</details>
```

**Automatic wrapper:** if the fragment contains an `h2` or `h3` whose entire text is `References` immediately followed by an `<ol>`, `wrap_references()` rewrites it to:

```html
<details class="fold references" id="references">
  <summary>References</summary>
  <ol>...</ol>
</details>
```

The build then adds a level-2 `References` node to the outline if an element with `id="references"` exists in the fragment (the explicit disclosure or the automatically wrapped one). The host also opens ancestor `<details>` and scrolls to the target when a citation or local hash link is clicked; `main.js` includes `reveal()` for this.

### `table_of_contents()` and the outline

The host renders the outline server-side so it works without JavaScript. On article pages and the target preview, `main.js` also builds the outline from the live DOM on load and exposes:

```js
const nav = table_of_contents();       // global alias
const same = Blog.table_of_contents(); // identical function/element
```

Details:

- It scans the `.post` element for `h2`, `h3`, `h4`, `h5`, `h6` and `#references`.
- Headings inside `nav`, inside `[hidden]`, or inside `#references` (except the `#references` node itself) are ignored.
- Labels are text content with `.anchor` links removed. Empty labels are skipped.
- Missing heading IDs are generated live using Unicode-aware lowercasing and `-2`, `-3` disambiguation.
- Existing expanded branches are retained by heading ID across refreshes. Calling `table_of_contents()` rebuilds the single tree in `nav`, restores open branches, refreshes anchors and scroll state, and returns the `<nav class="tree">` element.
- Ancestor branches expand to reveal the current section, while branches outside the current section collapse automatically. Long outline labels truncate with an ellipsis, and the outline tree has a thin styled scrollbar.
- It also hides the `.outline` when there are no headings, and installs `window.table_of_contents` and `Blog.table_of_contents`.
- If a post has no `.outline > details`, the host does not install `table_of_contents()`; on normal generated article pages the template always includes `.outline`.
- Dynamic headings added by `article.js` only affect the live outline and client-side anchors; they are not added to the build-time search index or reading-time calculation. Keep essential content and headings in `article.html` when no-JS reading and search indexing matter.

Outlines collapse above the article at `max-width: 980px`; desktop articles show it sticky in the right column. Branch toggles use `aria-expanded` and `.branch-body[inert]`, with animation disabled under `prefers-reduced-motion: reduce`. Current section links get `aria-current="location"`. When focus is inside the outline, `j`/`k` move between visible entries, `gg`/`G` jump to the first/last entry, and `h`/`l` collapse or expand the current branch. See [keyboard shortcuts](#keyboard-shortcuts).

## 6. Components and markup

The following examples are all valid inside `article.html`. They are ordinary HTML plus classes in `style.css`. Components that are excluded from prose/search are noted.

### Prose, inline elements and lists

```html
<p>Read the <a href="https://docs.kernel.org/bpf/">kernel documentation</a> before changing
<code>max_entries</code>. A map stores <strong>key–value pairs</strong>.
Each key identifies <em>one</em> value. Press <kbd>Ctrl</kbd> + <kbd>C</kbd>.</p>

<ul>
  <li>Load the program.</li>
  <li>Attach it to an interface.
    <ul><li>Check the interface name.</li></ul>
  </li>
</ul>

<dl>
  <dt>Term</dt>
  <dd>Definition.</dd>
</dl>
```

Styling:

- `p` has `text-wrap: pretty` in `.post`; consecutive paragraphs get a 12px top margin.
- `a` uses `--teal` with a thin underline and thicker hover underline. Global `:focus-visible` is a 2px teal outline with 3px offset.
- Inline `<code>` and `<kbd>` use `--mono`, `.86em`, `--surface` background, 1px `--border`, 4px radius and compact padding; inline code breaks across lines safely. `<kbd>` has 2px radius and a 2px bottom border.
- `ul`/`ol` have 1.45em left padding, 12px block margins; `li + li` gets 4px top margin; markers are `--gold`; nested `ul` has 4px block margin.
- `dt` is 600 weight; `dd` has 10px bottom margin.
- `<small>` is globally styled monospace at 13px/1.55 with a muted mix of `--muted`/`--text`.
- `strong` is 600 weight; `em` is browser italic.
- `hr` is a 1px `--border` rule with 24px vertical margins.
- `.lead` is a larger muted paragraph (16px/18px margins and an 80% text / 20% muted color mix); inside `.post > header` the lead is `19px/1.5` (`17px` at `max-width: 700px`). `.display` has the display heading typography. `.meta` is a flex metadata row in mono 13px; inside `.post > header` it switches to body type at `--meta-size`, uses `4px 0` gaps, and inserts `·` separators between non-revision spans. `.by` is text-colored 500-weight body type in the article byline; `.revision` has a 9px left margin, 1px word spacing, and moves onto its own line at `max-width: 700px`.

### Callouts and blockquotes

```html
<blockquote>A short quotation gets the neutral callout treatment.</blockquote>

<div class="callout note"><b>Note</b>The reader and the XDP program share a map.</div>
<div class="callout info"><b>Info</b>The values below are cumulative.</div>
<div class="callout success"><b>Success</b>The program attached to the interface.</div>
<div class="callout warning"><b>Warning</b>Resetting the map clears the current count.</div>
<div class="callout error"><b>Error</b>The verifier could not prove the read was in bounds.</div>
```

- `.callout` and `blockquote` share: 14px block margins, 3px left border in `--tone`, 9px/14px padding, `--surface` background, 16px/1.55 body font. The default tone is `--muted`.
- Tone modifiers set the `--tone` custom property: `.note` → `--note` (which equals `--muted` in both themes), `.info` → `--info`, `.success` → `--success`, `.warning` → `--warning`, `.error` → `--error`.
- `.callout b` is a small mono label in the tone color with 10px right margin. It is excluded from reading-time word count and search prose.
- `.callout.status` is the compact notice variant (`padding: 10px 14px; font-size: 13px`) and `.status > b` uppercases the label. Manifest `notice`/`noticeText` generates this markup automatically:

```html
<div class="callout warning status"><b>WIP</b>Draft text</div>
```

### Code blocks, syntax spans and copy behaviour

Minimal code block:

```html
<div class="code">
  <div class="bar">
    <span>decode.cpp</span><span>C++</span><button class="copy">Copy</button>
  </div>
  <pre tabindex="0"><code><span class="kw">constexpr</span> unsigned first = 0xC4;
<span class="fn">static_assert</span>(first == 0xC4);</code></pre>
</div>
```

- `.code` shares the bordered, 4px-rounded, 16px-margin container with `.canvas` and `.fold`; code blocks use `--surface` background.
- `.bar` is a flex toolbar (`padding: 5px 8px 0 18px`; mono 13px). The first child span gets `margin-right: auto`, is the filename/label, is truncated with ellipsis if needed, and its text is used to set the copy button's `aria-label` (`Copy <filename>`). The last span is typically the language.
- `.code pre` has `overflow: auto`, `tab-size: 4`, no wrapping by default and `padding: 10px 18px 18px` (`6px` top padding inside `.post`; `12px` inline padding at `max-width: 700px`). Add `tabindex="0"` so keyboard users can scroll it.
- Add `.wrap` to the `.code` container (e.g. `<div class="code wrap">`) for `white-space: pre-wrap; overflow-wrap: anywhere` and full-width line states. Long lines otherwise scroll locally.
- `.bar .copy` is a no-border teal button with a copy icon pseudo-element; it gets `.done` for 1.8 seconds after copying, hiding `.bar .copy.done::before`; button text switches to `Copied` and then back to `Copy`. `.copy` is hidden without JavaScript by `html:not(.js) .code .copy`.

Syntax classes:

| Class | Meaning / color token |
| --- | --- |
| `.kw` | Keyword — `--kw` |
| `.type` | Type — `--type` |
| `.str` | String — `--str` |
| `.num` | Number — `--num` |
| `.fn` | Function — `--fn` |
| `.comment` | Comment — `--comment` |
| `.ty` | Alias for type color — `--type` |
| `.com` | Alias for comment color — `--comment` |
| `.nm` | Alias for number color — `--num` |

Syntax highlight colors apply to spans inside code blocks. Inside inline `<code>` (outside `<pre>`), these classes inherit the inline code color instead of adding syntax color.

Additional code treatments:

| Class / attribute | Effect and copy behaviour |
| --- | --- |
| `.annot` | Inline highlighted annotation: teal 12% background and dotted teal bottom border. Kept when copying. |
| `.linehi` | Block-level highlighted line with a subtle background using `--highlight` (defaults to `--text`). |
| `.add`, `.diffadd` | Block-level added line with `--success` tinted background. `+` signs remain part of the line; copy adds a newline after the line when needed. |
| `.del`, `.diffremove` | Block-level removed line with `--error` tinted background. `-` signs remain; copy adds a newline after the line when needed. |
| `.annotation` | Block-level explanatory note under code: normal white-space, muted 14px/1.55 body font, 6px block padding; optional `<b>` label in gold mono. Removed from copied text and excluded from search/prose/reading time. |
| `.prompt` | Shell prompt span: teal, `user-select: none`; removed from copied text. |
| `.command` | Marks a shell command span. When any `.command` exists in the copied code, the copy button copies only the `.command` elements joined by newlines. Styling is inherited; the class is the copy hook. |
| `[data-no-copy]` | Any element with this attribute is removed from the copied clone. |
| `.wrap` | Applied to the `.code` ancestor to enable soft wrapping. |

Copy algorithm in detail: `main.js` clones `<pre>`'s `<code>` (or `<pre>` if no `<code>`), removes `.annotation`, `.prompt` and `[data-no-copy]`, inserts newlines after `.linehi`, `.add`, `.del`, `.diffadd`, `.diffremove` when the next sibling exists and neither side already has a newline, then if `.command` spans exist copies only their text joined by `\n`; otherwise copies the cleaned text content. Clipboard failure falls back to selecting the code when the copied text matches the source code (with the button label changing to `Selected`) or prompting with the text otherwise. Diff/terminal example:

```html
<div class="code">
  <div class="bar"><span>Terminal</span><span>Shell</span><button class="copy">Copy</button></div>
  <pre><code><span class="prompt" aria-hidden="true">$ </span><span class="command">ls -1 main.bpf.*</span>
<span class="comment">main.bpf.c
main.bpf.o</span></code></pre>
</div>

<div class="code">
  <div class="bar"><span>reader.c</span><span>Diff</span><button class="copy">Copy</button></div>
  <pre><code>@@ -8 +8 @@
<span class="del">-    sleep(5);</span><span class="add">+    sleep(1);</span></code></pre>
</div>
```

### Tables

```html
<div class="scroll" tabindex="0">
  <table>
    <caption>Table 1 · Ethernet II header without a VLAN tag.</caption>
    <thead>
      <tr><th scope="col">Field</th><th scope="col">Meaning</th>
          <th scope="col" class="numeric">Offset</th><th scope="col" class="numeric">Bytes</th></tr>
    </thead>
    <tbody>
      <tr><td><code>h_dest</code></td><td>Destination MAC</td>
          <td class="numeric">0</td><td class="numeric">6</td></tr>
    </tbody>
  </table>
</div>
```

- Wrap wide tables in `.scroll` (`overflow: auto; margin: 16px 0`) and add `tabindex="0"` for keyboard scrolling. The table itself has `--bg` background, collapsed borders, `width: 100%` and body 15px/1.5.
- `th`/`td` have 1px `--border`, 10px/14px padding, top vertical alignment. `th` uses `--surface` and 600 weight.
- `.numeric` right-aligns cells and enables tabular numbers; use it on numeric `th` and `td`.
- `caption` is styled below the table (`caption-side: bottom`), left aligned, mono 13px/1.55 with a 9px top margin. Tables and captions are excluded from prose/search/reading time.

### Figures, images and captions

```html
<figure>
  <img class="screenshot" src="assets/trace.png"
       alt="Logic analyzer showing byte 12 followed by byte 34 in hex">
  <figcaption>The sensor sends the high byte first.</figcaption>
</figure>

<figure>
  <svg class="illustration" viewBox="0 0 680 95" role="img"
       aria-label="An Ethernet header split into fields of six, six and two bytes">
    <rect x="4" y="15" width="288" height="58" rx="4"
          fill="var(--surface)" stroke="var(--border)"></rect>
  </svg>
  <figcaption>Borderless illustration drawn with theme tokens.</figcaption>
</figure>
```

- `.post figure` has 16px block margins. `.post figure img` is `max-width: 100%; height: auto`.
- `.screenshot` adds a 1px `--border` frame and 4px radius. `.illustration` is borderless; both are `width: 100%; display: block` when applied to `img` or `svg`.
- Captions: only a `figcaption` that is a direct child of `figure` increments the automatic figure counter. Its `::before` content is `Fig. N · ` in gold mono. Do not type the figure number yourself. Figures/captions are excluded from prose/search/reading time. Provide descriptive `alt`/`aria-label` and equivalent prose.

### Disclosures (`details.fold`)

```html
<details class="fold">
  <summary>Why use a map?</summary>
  <div>A map keeps state across separate invocations of the program.</div>
</details>
```

- `.fold` is a bordered, 4px-rounded disclosure container with a transparent background and a `10px 0` block margin.
- `.fold summary` has 12px/16px padding and 500 16px/1.5 body type; `.fold > div` gets `padding: 0 16px 16px`. Put body content in a direct `<div>` to get that padding.
- `summary::marker` is teal; the native disclosure triangle is hidden by the host's `.fold summary` flex/list-style rules and replaced with `+`/`−` via `.fold summary::after` and `.fold[open] > summary::after` (teal mono).
- Native disclosure open/close is animated in supporting browsers via `::details-content` (`block-size`, `opacity`, `content-visibility`) using `--ui-duration`; under `prefers-reduced-motion: reduce` transitions are off.
- Links to an ID inside a closed `<details>` (including references) open ancestor disclosures and scroll to the target when `main.js` handles the click or hash.
- `.fold.references` is the references-specific variant (see below). `details` works without JavaScript.

### References, citations and footnotes

**References**

```html
<p>For background see <a href="#r1">[1]</a> and <a href="#r2">[2]</a>.</p>

<details id="references" class="fold references">
  <summary>References</summary>
  <ol class="refs">
    <li id="r1"><a href="https://docs.kernel.org/bpf/">Linux BPF documentation</a></li>
    <li id="r2"><a href="https://docs.kernel.org/bpf/verifier.html">Verifier</a></li>
  </ol>
</details>
```

- The references disclosure has base `margin-top: 32px`; inside `.post` it is `margin: 34px 0 16px`. Its summary is Space Grotesk `500 18px` with `min-height: 48px` and `12px 16px` padding.
- `.refs` or a direct `<ol>` child of `.references` is a two-column grid (`1fr 1fr`, gap `10px 36px`, 15px font), becoming one column at `max-width: 680px`. It gets `padding: 0 20px 16px 38px; margin: 0`; a direct child `ol` in `.post .fold.references` gets 6px top padding.
- `li::marker` in references is gold mono 13px. `li:target` gets a 15% teal background highlight.
- Build-time validation requires every citation's `href="#..."` target to exist as an ID, and `#references` is included in the outline as a level-2 node. `wrap_references` can auto-wrap an `h2`/`h3` "References" followed immediately by an `<ol>`, but explicit markup gives you control.

**Footnotes / endnotes**

```html
<p>Counters start at zero.<sup><a class="footnote" href="#fn1">1</a></sup></p>

<ol class="endnotes">
  <li id="fn1">Counters start at zero and are reset only by userspace.</li>
</ol>
```

- Put `.footnote` on a link to a local `#id` inside `<sup>`. The `.endnotes` list (or an element with class `.endnote`) keeps numbered fallback notes visible.
- In browsers with native Popover API support, `main.js` replaces each `.post sup a.footnote[href^="#"]` with a `.plain` button that opens a popover containing the target endnote's text, positioned beside the citation and clamped to the viewport. The fallback link remains without scripting or when the target is missing.
- `.endnotes` and `.endnote` are muted 15px/1.6 body text. `:target` highlights the note with text color and a 1px teal outline. `sup button.plain` is compact (min-height 24px, 5px padding, 12px font).
- Popovers match `[popover]` styling (`--surface`, border, 4px radius, 14px padding, soft shadow, max-width `min(340px, 90vw)`, 15px font); `.post [popover]` is capped to `min(320px, 70vh)` and scrolls.

### Static node diagrams (`.nodes`)

```html
<figure>
  <div class="nodes">
    <span class="node">Packet</span>
    <span class="arrow active">→</span>
    <span class="node active">XDP hook</span>
    <span class="arrow">→</span>
    <span class="node">Map</span>
  </div>
  <figcaption>The XDP hook runs before the counter changes.</figcaption>
</figure>
```

- `.nodes` is a centered flex row with 12px gaps, 16px vertical padding and 14px/1.5 mono type. At `max-width: 600px` it becomes a column and rotates arrows 90°.
- `.node` is a bordered rounded box (`10px 14px` padding) with animated border/background/shadow transitions using `--diagram-duration`; `.node.active` gets a 6% accent background, accent border and an inset 3px left accent bar.
- `.arrow` is muted; `.arrow.active` is teal and 600 weight.
- `.nodes` is excluded from reading-time/search text extraction. Supply an accessible caption and equivalent prose.

### File trees (`.file-tree`)

```html
<ul class="file-tree">
  <li>src
    <ul>
      <li>main.bpf.c</li>
      <li>reader.c</li>
    </ul>
  </li>
  <li>Makefile</li>
</ul>
```

- `.file-tree` and nested `ul` have no list markers/padding/margins and use mono 14px/1.7; nested lists get 22px left padding.
- `li::before` draws a small file outline in muted border color; `li:has(> ul)::before` draws a gold folder tab shape for folders.
- `.file-tree` is excluded from prose/search/reading-time extraction.

### Equations (MathML)

```html
<div class="equation">
  <math display="block" aria-label="Rate equals change in packet count divided by elapsed time">
    <mi>r</mi><mo>=</mo>
    <mfrac>
      <mrow><msub><mi>N</mi><mn>2</mn></msub><mo>−</mo><msub><mi>N</mi><mn>1</mn></msub></mrow>
      <mrow><msub><mi>t</mi><mn>2</mn></msub><mo>−</mo><msub><mi>t</mi><mn>1</mn></msub></mrow>
    </mfrac>
  </math>
  <small>(1)</small>
</div>
```

- `.equation` is a flex row with 16px gap, 24px block margins, horizontal overflow and centered `math` at 1.2em. Inside `.post` it adds 40px inline padding for the equation number; `.post .equation small` is absolutely positioned at the right edge.
- Use native MathML where possible, give `math` an accessible label, and number only equations referenced in the text. Math is excluded from prose/search/reading time.

### Interactive canvas diagrams

The builder loads `canvas.js` automatically for articles containing `<canvas>`. Use `"requires": ["canvas"]` if JavaScript creates all canvases dynamically. The target preview always includes `canvas.js`.

Markup:

```html
<figure>
  <div class="canvas">
    <canvas id="bits" aria-label="Decoding C4 97 to U+0117">
      Remove the prefixes 110 and 10. Join 00100 and 010111 to get 279.
    </canvas>
    <div class="step-text" aria-live="polite">Start with the two bytes in hexadecimal.</div>
    <div class="canvas-buttons">
      <output aria-live="polite">1 / 5 · Input bytes</output>
      <div class="cluster">
        <button type="button" data-step="0">Restart</button>
        <button type="button" data-step="-1">Previous</button>
        <button type="button" data-step="1">Next</button>
      </div>
    </div>
  </div>
  <figcaption>Decode a valid two-byte sequence one step at a time.</figcaption>
</figure>
```

Classes and hooks:

| Class / element | Styling and runtime behaviour |
| --- | --- |
| `.canvas` | Bordered, 4px-rounded, 16px-margin container with `--bg` background. Use one canvas per `.canvas` container; its controls/output/description are found inside this closest ancestor. |
| `canvas` | Inside `.canvas` it is a full-width block (`width: 100%`); `Blog.createCanvas` sets `style.aspectRatio` from `ratio`. Give it an `aria-label` and useful fallback text between the tags; because browsers that support `<canvas>` do not display fallback content, also provide equivalent prose outside the figure. When `.step-text` is a direct child, `.canvas:has(>.step-text) canvas` gets a subtle 4% teal tint over `--bg`. |
| `.step-text` | 12px/16px padding, 16px text, min-height 3em and 1.5 line-height; updated from `descriptions[state.step]` when initialised with a `descriptions` array. Excluded from prose/search. |
| `.canvas-buttons` | Flex footer row with top border, 10px/14px padding, 8px gap and space-between; hidden when JavaScript is unavailable (`html:not(.js)`). |
| `output` | Styled by `.canvas-buttons` as part of the mono metadata row; tabular numbers (`font-variant-numeric: tabular-nums`). `canvas.js` writes `Step n / total · Label` using `labels[state.step]`. |
| `.cluster` | Flex row for grouped buttons. Buttons join with shared edges (`button + button { border-left: 0 }`), rounded only at first/last ends; buttons are 44px touch targets on coarse pointers. |
| `.controls` | General flex control group with 8px gap and wrapping (useful for play/pause or custom controls). |
| `[data-step]` | Buttons inside the closest `.canvas` are wired by `canvas.js`: `0` → `restart()`, positive (`1`) → `next()`, negative (`-1`) → `previous()`. Disabled state follows current step. |

Read [section 9](#9-javascript-api-and-runtime) for every `Blog.createCanvas` option, state field and controller method.

### Buttons, inputs and utility controls

The shared button/input baseline applies to `button`, `select` and `input`: inherit color, 500 14px body font, `--bg` background, 1px `--border`, `var(--radius)` (4px), `0 12px` padding, min-height 40px, max-width 100%. Buttons have hover border/color teal, active 1px Y translate, disabled opacity .45 and a default cursor. At `max-width: 680px`, buttons get min-height 44px; coarse pointers also expand touch targets for cluster/copy/anchor/tag controls to 44px.

Utility classes:

- `.plain`: transparent, borderless control with teal text; hover background `--surface` and text color. Used for copy-link/footnote buttons.
- `.ghost`: same borderless/transparent treatment; pair with `aria-pressed="true"` for a persistent toggle. The shared `button[aria-pressed=true]` rule sets accent color (and accent border for bordered buttons), and `#tag-toggle[aria-expanded=true]` gets accent border/color.
- `.bar button` and `.plot button`: same borderless teal treatment as `.plain`/`.ghost`. Only the button descendant of `.plot` is styled; there is no shared `.plot` layout class.
- `[hidden]`: global `display: none !important`; use the native `hidden` attribute for behavior-driven visibility.
- `html:not(.js)` rules hide `.canvas-buttons`, `.code .copy`, `#theme` and `.site-head .menu`, and keep the main header nav visible without scripting.
- `.js` is added to `<html>` by inline head script before CSS paints. Do not add/remove it in article code.

## 7. Complete CSS class reference

This is the complete class inventory from the shared `style.css` (plus runtime/theme hooks). Classes marked **author** are intended for article fragments; **generated/host** classes are emitted by `build.py`, `templates/` or `main.js` and should not be authored inside `article.html` unless you are intentionally extending the host. `style.css` is loaded on every page; `article.css` is loaded last for a single post.

### 7.1 Author-facing classes

| Class | Typical markup | What the shared stylesheet does |
| --- | --- | --- |
| `.lead` | `<p class="lead">` | Intro paragraph styling: 16px block margins, 80% text mixed with muted color. |
| `.display` | `<div class="display" role="heading" aria-level="1">` (design sheet specimen; shell normally owns the title) | Display typography (`--head`, 600, `--title-size`, 1.1 line-height, tight tracking, balanced wrapping). |
| `.meta` | `<div class="meta">` (host header byline) | Flex row with 8px gap, wrapping, mono 13px/1.55 metadata color; inside `.post > header` it uses body type at `--meta-size` with 4px vertical gaps and `·` separators. |
| `.by` | `<span class="by">` inside `.post > header .meta` | Text color and 500 weight for the author name. |
| `.revision` | `<span class="revision">` inside `.post > header .meta` | Left margin 9px and word spacing; updated date styling. |
| `.callout` | `<div class="callout note"><b>Note</b>Text</div>` | Left-border callout box with tone variable, surface background, padding and 16px/1.55 typography. |
| `.note`, `.info`, `.success`, `.warning`, `.error` | Modifier alongside `.callout` | Set `--tone` to `--note` (muted), `--info`, `--success`, `--warning` or `--error`. |
| `.status` | `callout warning status` (manifest notice; manual use possible) | Compact callout padding/font; uppercase label via `.status > b`. |
| `.code` | `<div class="code">` | Code container shared with `.canvas`/`.fold`: 1px border, 4px radius, 16px margins, `--surface` background, overflow hidden. |
| `.bar` | `<div class="bar"><span>file</span><span>lang</span><button class="copy">Copy</button></div>` | Flex toolbar with 8px gap, wrapping, mono metadata; first span auto margin/truncation; code copy icon rules. |
| `.copy` | `<button class="copy">Copy</button>` | Inside `.code .bar`: inline-flex, copy icon via `::before`, `aria-label` set by JS; `.done` hides the icon. |
| `.done` | Added by JS to `.bar .copy` | Hides the copy icon while showing `Copied`. |
| `.wrap` | `<div class="code wrap">` | Allows code line wrapping (`white-space: pre-wrap`, `overflow-wrap: anywhere`) and makes line-state spans width auto. |
| `.kw`, `.type`, `.str`, `.num`, `.fn`, `.comment` | `<span class="kw">` inside code | Syntax highlighting colors from `--kw`, `--type`, `--str`, `--num`, `--fn`, `--comment`. |
| `.ty`, `.com`, `.nm` | `<span class="ty">` etc. inside code | Short aliases for `--type`, `--comment`, `--num`. |
| `.annot` | `<span class="annot">expr</span>` | Inline teal 12% background with dotted teal bottom border; kept on copy. |
| `.linehi` | `<span class="linehi">line</span>` | Block-level highlighted line using `--highlight` (defaults to text color 9% tint). |
| `.add`, `.diffadd` | `<span class="add">+ line</span>` | Block-level added line with success 9% tint; copy inserts line break when needed. |
| `.del`, `.diffremove` | `<span class="del">- line</span>` | Block-level removed line with error 9% tint; copy inserts line break when needed. |
| `.annotation` | `<span class="annotation"><b>Label</b>Text</span>` | Block explanation below code, muted 14px/1.55 body font, 6px block padding; optional `<b>` gold mono; excluded from copy/search/prose. |
| `.prompt` | `<span class="prompt" aria-hidden="true">$ </span>` | Teal, `user-select: none`; removed from copied text. |
| `.command` | `<span class="command">ls</span>` | No direct CSS; copy hook that restricts copy output to command spans joined by newline. |
| `[data-no-copy]` | Any element attribute | Removed from copied clone; no styling. |
| `.plain` | `<button class="plain">` | Borderless transparent teal button; hover surface background/text color; compact variants via descendant rules. |
| `.ghost` | `<button class="ghost" aria-pressed="false">` | Borderless transparent teal control; pair with `aria-pressed` for accent-colored pressed state (shared rule also sets border-color on bordered buttons). |
| `.plot` | `<div class="plot"><button>…</button></div>` | Only `.plot button` gets the borderless teal control treatment; no `.plot` container layout is defined. |
| `.scroll` | `<div class="scroll" tabindex="0">` | Horizontal overflow auto wrapper with 16px block margin for tables/wide content. |
| `.numeric` | `<td class="numeric">` / `<th class="numeric">` | Right alignment and tabular numerals. |
| `.screenshot` | `<img class="screenshot">` | Full-width block with 1px border and 4px radius for captured screenshots. |
| `.illustration` | `<img class="illustration">` / `<svg class="illustration">` | Full-width block without a border for drawn art/SVG. |
| `.fold` | `<details class="fold">` | Transparent-background disclosure container with border, 4px radius, 10px block margin, summary and `> div` padding; +/− indicator and `::details-content` animation. |
| `.references` | `<details id="references" class="fold references">` | References disclosure: base `margin-top: 32px` (`34px 0 16px` inside `.post`), larger summary, list padding and `li:target` highlight. |
| `.refs` | `<ol class="refs">` | Two-column reference grid (one column ≤680px), 15px text, gap 10px/36px, no list item margins. |
| `.footnote` | `<sup><a class="footnote" href="#fn1">1</a></sup>` | JS enhancement hook that converts the link into a popover button; no standalone CSS class rule, falls back to the normal link. |
| `.endnotes` | `<ol class="endnotes">` | Muted 15px/1.6 body text for endnote lists; `:target`/`li:target` highlight. |
| `.endnote` | `<div class="endnote" id="fn1">` | Muted 15px/1.6 body text; `:target` highlight with text color and 1px teal outline. |
| `.nodes` | `<div class="nodes">` | Centered flex diagram row, 12px gaps, 16px block padding, 14px/1.5 mono; stacks vertically at ≤600px. |
| `.node` | `<span class="node">` | Bordered rounded diagram box with 10px/14px padding and `--diagram-duration` transitions. |
| `.arrow` | `<span class="arrow">→</span>` | Muted connector text inside `.nodes`; rotates 90° in the mobile column layout. |
| `.active` | `.node.active` / `.arrow.active` inside `.nodes` | Active node: accent border/background/inset left bar; active arrow: teal, 600 weight. |
| `.file-tree` | `<ul class="file-tree">` | Borderless mono file tree with folder/file pseudo-icons via `:has(>ul)`, nested `ul` indentation. |
| `.equation` | `<div class="equation">` | Flex-centered MathML row with overflow, 16px gap, 24px margins; post adds 40px inline padding and positions `small` at right. |
| `.canvas` | `<div class="canvas">` | Bordered rounded container with `--bg` background; wraps canvas, `.step-text` and `.canvas-buttons`. |
| `.canvas-buttons` | `<div class="canvas-buttons">` | Flex footer for output and controls; top border, padding, space-between; hidden without JS. |
| `.cluster` | `<div class="cluster">` | Joined button group with shared borders and rounded ends; touch target sizing on coarse pointers. |
| `.controls` | `<div class="controls">` | Flexible wrapping control row with 8px gap. |
| `.step-text` | `<div class="step-text" aria-live="polite">` | Canvas step explanation block, 12px/16px padding, 16px text, min-height 3em and 1.5 line height inside `.canvas`; updated by `descriptions`. |
| `[hidden]` | attribute | Force `display: none !important`; native HTML behavior. |

### 7.2 Host, generated and runtime classes

| Class | Where it comes from | Styling / purpose |
| --- | --- | --- |
| `.frame` | `templates/base.html` wrapper | Centered page column; `min(1170px, 91%, 100% - 32px)` normally, and on desktop ≥981px `min(measure + outline-gap + outline-width, 100% - 80px)`. |
| `.site-head`, `.site-foot` | header/footer templates | Flex header and footer bars with borders, links, wordmark, nav. |
| `.wordmark` | header | 600 Space Grotesk site name with auto right margin; 21px on desktop, 19px at ≤700px; nested span is teal. |
| `.brand-mark` | header | 17px mono `[r]` mark with 8px right margin; wordmark span is teal. |
| `.menu` | header mobile menu button | Hidden by default; grid at ≤700px; toggles nav via `aria-expanded`; hidden without JS. |
| `.reading` | post template | Article grid: `minmax(0, var(--measure))` plus `var(--outline-width)` at desktop, collapsing to column at ≤980px; a lone `.post` centers in the measure. |
| `.post` | post template | Article body scope: typography hooks, anchors, figures, code, links, canvas tint, references. |
| `.anchor` | `main.js addAnchors()` | Injected `#` heading permalink link; positioned left of `h2`–`h4`, hidden until hover/focus, visible on coarse pointers, static inline on screens ≤720px or coarse pointers. |
| `.post-nav` | post template | Adjacent article navigation flex row with previous/next arrows, uppercase small labels and 48%-max links (100% stacked at ≤700px); hidden when empty. |
| `.correction` | post template | Right-aligned 14px correction link block. |
| `.end-mark` | post template | Gold ∎ end-of-article mark, 32px top margin. |
| `.series-nav` | `build.py post_page()` | Tree-style series member navigation block (`margin-block: 20px; font-size: 15px`) with junction/indent variables, summary toggle and links. |
| `.outline` | `templates/outline.html` | Sticky desktop right column (top 30px, max-height 90vh, overflow auto), static/bordered above article at ≤980px. |
| `.reading-tools` | `templates/outline.html` | Wrapper for progress bar and bottom `.pair`; progress track is 3px with teal fill. |
| `.pair` | `templates/outline.html` | Flex row with 8px gap, space-between and wrapping; in `.outline` it uses 6px gap and mono 12px. Holds progress percentage, `.copy-link` and back-to-top link. |
| `.copy-link` | `templates/post.html` and `outline.html` | 13px mono 32px-min-height button; `main.js` unhides and binds it to copy the page URL; hidden in the article byline on desktop (shown ≤980px) and hidden in the outline at ≤980px. |
| `.up` | `templates/outline.html` | Back-to-top fixed button; `.up.show` appears after 400px scroll on ≤980px. |
| `.show` | `main.js sync()` toggles on `.up` | Shows the mobile back-to-top button. |
| `.tree` | home `#series`, `.outline`, `.series-nav` | Shared tree/disclosure base for listings, outline and series nav. |
| `.branches` | generated tree children container | Tree child wrapper with indentation/spine rules; `#series` uses 9px/25px indentation, outline uses junction column system. |
| `.branch` | generated outline branch | Grid row for a heading with children: toggle button in junction column, link in second column, `.branch-body` spanning both. |
| `.branch-body` | generated outline branch body | Grid wrapper for nested `.branches`; collapsed via `[inert]` (0fr row, opacity 0, visibility hidden) with transition on `.tree.ready`. |
| `.ready` | `main.js` adds to `.outline .tree` | Enables `.branch-body` grid transition after initial render. |
| `.toc-row` | `build.py`/`main.js outline renderer` | Heading row grid: stem/elbow column + link/branch. |
| `.toc-stem` | generated outline row | Vertical tree spine + elbow pseudo-element; last row stops halfway down. |
| `.ordinal` | generated listings/series nav | Muted mono 13px `01 · ` number; no wrapping in series nav. |
| `.current-label` | generated series nav | Small mono `(current)` marker shown in text column for the current series article. |
| `.entry` | generated homepage listing | Homepage entry grid: text column + right-aligned date column; mobile block layout at ≤700px. |
| `.row` | generated homepage listing | Listing row wrapper with bottom border, removing the last visible border when filters hide trailing rows. |
| `.title` | generated homepage listing | Title link typography in listing/series summary (24px, 20px inside series branches, hover teal). |
| `.tags` | generated homepage tags | Flex tag row with `#` prefix pseudo-element; used by series summary and entries. |
| `.series-summary` | generated series summary | Flex block wrapper inside summary. |
| `.series-head` | generated series summary | Flex row wrapping series title and `[series]` badge; small badge gold mono 12px. |
| `.series-desc` | generated series summary | Block description/excerpt text, max 72ch, 16px/1.55, muted text mix. |
| `.demo-switcher` | homepage | Homepage scene switcher flex buttons/span; responsive sizing, teal buttons, translate hover. |
| `.hero` | homepage | Homepage hero two-column grid (44%/52%), stacking at ≤700px; text/figure spacing. |
| `.about` | about page | 740px max-width centered About content block with 72px vertical margins. |
| `.search-status` | homepage | Flex filter result status row: mono 13px, muted, bottom border, clear-filters button. |
| `.js` | base template inline script | Root class indicating scripting is available; drives no-JS hiding rules. |
| `.find-bar` | `main.js` local find | Fixed search bar used by `/` on article and about pages; holds the query input, match count and previous/next/close controls. |
| `.find-count` | `main.js` local find | Mono match counter such as `2/7`; live-updates as the query or current match changes. |
| `.link-hints`, `.link-hint` | `main.js` link hints | Non-interactive overlay and fixed-position keyboard labels shown by `f`; labels carry `data-target` when the target has an ID. |
| `.keys-help` | `main.js` help dialog | Native modal dialog listing keyboard shortcuts, opened with `?` and closed with `Escape` or its Close button. |
| `.sheet`, `.label`, `.guide`, `.spec`, `.samples`, `.source` | `reference/design_sheet.html` inline `<style>` only | Local design-sheet demo styles; not part of `style.css` and not available in posts. |
| `.xml` (not a class) | `.site-foot nav a[href$=".xml"]:before` selector | Footer RSS link icon mask; do not confuse with a class. |
| `.org`, `.w3` (not classes) | SVG data URL text | Not selectors. |

### 7.3 Host-owned IDs and state attributes

| ID / attribute | Purpose |
| --- | --- |
| `#top` | `<body id="top">` anchor for back-to-top. |
| `#theme` | Theme toggle button (hidden without JS). |
| `#blog-links` | Main header nav; mobile menu controls it via `aria-expanded`. |
| `#tawi` | Homepage landscape canvas. |
| `#writings`, `#filters`, `#tag-toggle`, `#tag-panel`, `#series`, `#pct` | Homepage listing/search/tag filter and outline reading progress. |
| `#references` | Special article references ID/outline node; also auto-wrapped by the build. |
| `data-theme` | On `<html>`: `dark` default or `light` persisted by `main.js`. |
| `data-step` | Canvas control button hook (`0`, `-1`, `1`; any positive step uses `next()`). |
| `data-no-copy` | Exclude an element from code copy. |
| `data-headings`, `data-prose` | Build-generated search-index data attributes on homepage `.entry` elements. |
| `aria-current` | `"location"` on the current outline or header nav link; `"page"` on the current series nav link. |
| `aria-expanded` | State on outline branch toggle buttons, the mobile menu button and `#tag-toggle`; `<details>` elements use their native `open` attribute/state. |
| `aria-pressed` | Persistent toggle state styled by `[aria-pressed=true]`. |
| `inert` | Applied to collapsed `.branch-body` by `main.js`; CSS collapses it and blocks focus. |
| `hidden` | Global `display: none !important`; used for no-JS controls, filters, status, outline branches without JS, etc. |
| `popover`, `popovertarget` | Native popover API for footnote previews; created by `main.js`. |
| `tabindex="0"` | Recommended on `<pre>` and `.scroll` wrappers for keyboard scrolling. |

## 8. Theme, tokens and custom properties

### Cascade and themes

The base template loads in this order:

1. `theme.css` — local fonts, semantic color tokens, aliases, type scale and durations.
2. `style.css` — shared layout and component presentation.
3. `article.css` (optional) — per-post overrides, loaded last.

`<html data-theme="dark">` is the default in the HTML. An inline head script adds `js` to `<html>` and restores `light` from `localStorage.theme` before CSS applies. `main.js` binds `#theme` to toggle `data-theme` between `dark`/`light` and persist it. `theme.css` uses `[data-theme=dark]` overrides for dark values; light values live on `:root`. `color-scheme` is set to `light`/`dark` accordingly.

Fonts are local woff2 files in `assets/fonts/` with `@font-face` for Inter (100–900 variable), Space Grotesk (300–700 variable) and Commit Mono (400). The font families are exposed as `--body`, `--head`, `--mono` and aliases `--font-body`, `--font-head`, `--font-code`.

### Color tokens

| Token | Light (default `:root`) | Dark (`[data-theme=dark]`) | Notes |
| --- | --- | --- | --- |
| `--bg` | `#F3F2EC` | `#0C0E0D` | Page/canvas background |
| `--surface` | `#E8E9E1` | `#201E1B` | Raised panels, code, table headers, popovers |
| `--text` | `#252B27` | `#F3E5D0` | Primary text; alias `--ink` |
| `--muted` | `#687168` | `#9C948B` | Secondary/meta text |
| `--teal` | `#367A69` | `#6EAA9C` | Links, interactive accents; alias `--accent` |
| `--gold` | `#8C6D42` | `#C9A77C` | Secondary accents, markers, figure/table details |
| `--border` | `#CED3C9` | `#39352F` | Hairlines and borders; `--line` is `1px solid var(--border)` |
| `--note` | `var(--muted)` | `var(--muted)` | Note callout tone |
| `--info` | `#326C8C` | `#86AFC6` | Info tone |
| `--success` | `#387343` | `#8FBD91` | Success tone / additions |
| `--warning` | `#916313` | `#D7B477` | Warning tone |
| `--error` | `#A7463D` | `#D88B83` | Error tone / deletions |
| `--kw` | `#87558C` | `#C7A6C9` | Keyword syntax color |
| `--type` | `#347E78` | `#8BB9B2` | Type syntax color |
| `--str` | `#667A34` | `#B7C58B` | String syntax color |
| `--num` | `#9A6136` | `#D2AB80` | Number syntax color |
| `--fn` | `#80643B` | `#D8C7A0` | Function syntax color |
| `--comment` | `#74796D` | `#8F9187` | Comment syntax color |
| `--far` | `#779689` | `#55847B` | Homepage landscape palette (available globally) |
| `--near` | `#367A69` | `#83BCAD` | Homepage landscape palette |
| `--sun` | `#98662E` | `#E4BD86` | Homepage landscape palette |

### Type, layout and motion tokens

| Token | Value / responsive behavior | Use |
| --- | --- | --- |
| `--radius` | `4px` | Corners |
| `--measure` | `1008px` | Article reading column maximum; alias `--article-measure` |
| `--outline-width` | `280px` | Desktop outline column at ≥981px |
| `--outline-gap` | `40px` | Gap between reading column and outline |
| `--title-size` | `clamp(38px, 5vw, 56px)` | Display/title scale |
| `--section-size` | `clamp(29px, 4vw, 36px)` | `h2` scale |
| `--subsection-size` | `clamp(23px, 3vw, 27px)` | `h3` scale |
| `--minor-size` | `21px`, `19px` at ≤700px | `h4` scale |
| `--prose-size` | `18px`, `17px` at ≤700px | Body copy |
| `--code-size` | `14px` | Code, preformatted text |
| `--meta-size` | `13px`, `12px` at ≤700px | Metadata |
| `--ui-duration` | `200ms` | Shared UI/disclosure transitions |
| `--diagram-duration` | `220ms` | Node diagram transitions and default canvas duration |

Aliases defined in `theme.css`:

```css
--ink: var(--text);
--accent: var(--teal);
--line: 1px solid var(--border);
--font-body: var(--body);
--font-head: var(--head);
--font-code: var(--mono);
--article-measure: var(--measure);
```

All of these are available in `article.css` and inline SVG/canvas via `getComputedStyle` and `Blog.tokens()`. `style.css` also uses internal custom properties that you can override for custom components: `--tone` (callout), `--highlight` (line/diff states), and the tree geometry variables `--junction`, `--indent`, `--row-height`, `--stem`, `--elbow`, `--tree-line` on `.series-nav`/`.outline .tree`. Series navigation uses `--junction: 44px`, `--indent: 35px`, `--row-height: 44px` at `max-width: 980px` and pointer-coarse (desktop defaults 34px/30px/40px). The outline is tighter: tree type is 13px with `--junction: 24px`, `--indent: 1.5em` and `--row-height: 36px` on desktop, growing to `--junction: 30px` and `--row-height: 44px` on smaller or coarse-pointer screens.

### Responsive breakpoints

| Breakpoint / media query | Shared behavior |
| --- | --- |
| `max-width: 700px` | Mobile header nav switches to `.menu` button; smaller type tokens; homepage hero stacks; entry rows become block; series/filters/footer adjustments; post lead/meta adjustments. |
| `max-width: 980px` | `.reading` becomes a column; `.outline` moves above the article (`.outline` details collapse via JS); mobile back-to-top `.up.show` appears after scroll; tree geometry grows to 44px touch targets; copy-link moves between meta/outline. |
| `max-width: 720px`, `pointer: coarse` | Heading `.anchor` links become visible inline buttons instead of hover-only. |
| `max-width: 680px` | Reference grid becomes one column; buttons get 44px min-height; `.canvas-buttons` padding becomes 10px and `.cluster button` padding `0 9px`; `h2` top margin becomes 24px. |
| `max-width: 600px` | `.nodes` stacks vertically and arrows rotate. |
| `pointer: coarse` | Heading anchors visible; cluster/controls/copy-link/code copy/anchors/tag controls get 44px touch targets; outline tree geometry uses larger targets. |
| `prefers-reduced-motion: reduce` | Disables smooth scrolling, button hover transforms, node transitions, disclosure height/opacity transitions and outline branch body transitions. |
| `prefers-reduced-motion: no-preference` | Enables smooth scroll, button/link/summary color transitions, theme icon rotation, outline tree rail transitions, disclosure and branch animations. |

## 9. JavaScript API and runtime

### Script loading and globals

The shell loads scripts in this order:

1. `main.js` (every page, deferred) creates `window.Blog = { tokens }`, theme/menu/nav behavior, search/filter, copy-link/anchors, footnotes, citations, outline and progress. On article pages it adds `Blog.table_of_contents` and `window.table_of_contents`.
2. `canvas.js` (article pages with `<canvas>` or `requires: ["canvas"]`, and the target preview, deferred) adds `Blog.createCanvas`.
3. `article.js` (optional, deferred, last) can rely on `Blog`, `table_of_contents` and (if declared) `Blog.createCanvas` being ready.

There are no ES modules or imports; use an IIFE:

```js
(() => {
  // Runs after the document is parsed and after shared deferred scripts.
})();
```

### `Blog.tokens()`

```js
const getToken = Blog.tokens();
const teal = getToken("teal");          // "#367A69" or "#6EAA9C"
const duration = getToken("diagram-duration"); // "220ms"
```

- `Blog.tokens()` takes no arguments and returns a getter function `key => string`.
- The key is the CSS custom property name **without** the leading `--` (`"bg"`, `"surface"`, `"text"`, `"muted"`, `"teal"`, `"gold"`, `"border"`, `"note"`, `"info"`, `"success"`, `"warning"`, `"error"`, `"kw"`, `"type"`, `"str"`, `"num"`, `"fn"`, `"comment"`, `"far"`, `"near"`, `"sun"`, `"accent"`, `"line"`, font/layout/type/motion tokens, etc.).
- Values are read from `getComputedStyle(document.documentElement).getPropertyValue("--" + key).trim()`.
- Call it again after a theme change if you need a fresh snapshot, or use the `state.tokens` getter passed into canvas draw callbacks.

### `Blog.table_of_contents()` / `table_of_contents()`

See [section 5](#5-headings-ids-and-table-of-contents). Summary:

- Installed on article pages and target preview when `.outline > details` exists; not on the homepage/about/design sheet.
- Returns the `<nav class="tree" aria-label="On this page">` element after rebuilding it from live headings.
- Automatically called once on page load.
- Preserves open branches by heading ID (`aria-expanded="true"`), adds heading `.anchor` links, updates current-section tracking and progress, and keeps one outline.
- Call it again after `article.js` adds, removes, renames or changes heading levels.
- Does not add browser-history routing; URLs remain normal static HTML anchors.
- Works alongside the server-rendered no-JS outline; without JS the static outline and article links still work.

### `Blog.createCanvas(target, options)`

`canvas.js` exposes `Blog.createCanvas(selectorOrElement, options)`. The target must be a selector string resolving to an `HTMLCanvasElement`, or the canvas element itself; otherwise it throws `TypeError("Expected a canvas")`. Pass an `options` object containing `draw`; invalid options throw `TypeError("Invalid canvas mode, steps, draw, duration or ratio")` (omitting `options` entirely produces the engine's own `TypeError`). A missing 2D context throws `Error("2D context unavailable")`.

#### Options

| Option | Default | Rules / meaning |
| --- | --- | --- |
| `draw` | required | Function `(ctx, state) => void`. Called on each paint with a fresh `{...state}` object. `ctx` is already scaled to CSS pixels, cleared and saved/restored around the call. |
| `mode` | `steps > 1 ? "stepped" : "static"` | One of `"static"`, `"stepped"`, `"continuous"`. |
| `steps` | `labels.length || 1` | Positive integer. Must be `1` unless mode is `"stepped"`. |
| `labels` | `[]` | Array of labels indexed by zero-based step; used in `output` text. |
| `descriptions` | none | Optional array indexed by step; if present and `.step-text` exists in the closest `.canvas`, its `textContent` is replaced on every state change. |
| `ratio` | `3` | Positive finite width/height ratio; sets `canvas.style.aspectRatio = String(ratio)`. |
| `duration` | `parseFloat(Blog.tokens()("diagram-duration")) \|\| 220` | Finite number ≥ 0 in milliseconds for step transitions. `0` skips transitions (progress immediately 1). |
| `autoplay` | `false` | Only continuous mode starts playing at creation when `autoplay === true` and `prefers-reduced-motion` is not reduced. |

#### State passed to `draw(ctx, state)`

| Field | Meaning |
| --- | --- |
| `width`, `height` | CSS pixel dimensions of the canvas at paint time. |
| `dpr` | Backing pixel scale. Static and stepped diagrams use at least 2×. Continuous animations use the device scale with a 1× minimum. Draw in CSS pixels. |
| `tokens` | Getter function from `Blog.tokens()`, refreshed when the root theme/class changes. |
| `step` | Current zero-based step. |
| `previousStep` | Step from which the current transition started. |
| `totalSteps` | Number of steps. |
| `direction` | `-1`, `0` or `1` for the current transition. |
| `transitionProgress` | `0`→`1` during a transition; `1` when settled or reduced motion/`duration: 0`. |
| `elapsed` | Active elapsed time in milliseconds, accumulated while drawing; reset by `restart()`. |
| `deltaTime` | Milliseconds since previous active paint (`0` on first paint/reset). |
| `reducedMotion` | Current `prefers-reduced-motion: reduce` state. |

#### Returned controller

| Method | Behaviour |
| --- | --- |
| `next()` | Advances one step, clamped at `steps - 1`. |
| `previous()` | Goes back one step, clamped at `0`. |
| `goTo(index)` | Moves to an explicit zero-based integer step. Invalid/non-integer/out-of-range values throw `RangeError("Invalid step")`. Same-step call is a no-op. `previousStep` becomes the old step, `direction` is `Math.sign(index - oldStep)`, and `transitionProgress` resets to `0` unless reduced motion or duration 0. Interrupting starts from the most recently requested step. |
| `restart()` | Resets `step`, `previousStep`, `direction`, `transitionProgress`, `elapsed`, `deltaTime` to initial values (`0` step, `1` progress), updates controls and redraws. Does not change continuous play state. |
| `redraw()` | Requests one coalesced animation frame if not destroyed, visible and the tab is not hidden. |
| `play()` | Continuous mode only: starts playback and schedules frames. No-op when destroyed or other modes. Explicit playback remains available under reduced motion. |
| `pause()` | Continuous mode only: stops playback and cancels the pending frame. |
| `destroy()` | Marks destroyed, cancels the pending frame, aborts event listeners and disconnects Resize/Intersection/Mutation observers. Call when removing a diagram. |

#### Scheduling and wiring

- **`static`**: draws once when visible and on invalidation (redraw/resize/theme/font), then runs no frame loop; `play()` is a no-op.
- **`stepped`**: draws during transitions/progress and stops requesting frames once settled. `steps` must be 1 or more.
- **`continuous`**: schedules frames only while visible and playing; starts paused unless `autoplay: true` and reduced motion is off. Explicit `play()`/`pause()` should be offered for continuous demos.
- Frames are suspended offscreen (`IntersectionObserver`) and in hidden tabs (`visibilitychange`); a `ResizeObserver` triggers a redraw on size changes. No idle frame loop runs.
- Controls inside the closest `.canvas`: every `[data-step]` gets a click listener (`0` → `restart`, `>0` → `next`, negative → `previous`); `output` text becomes `Step n / total · label` (filtering empty labels); `.step-text` text is updated from `descriptions`; buttons are disabled based on step (non-positive step buttons at step 0; positive step buttons at the final step).
- `canvas` monitor: theme/class attribute mutations on `<html>` refresh `state.tokens` and redraw; `document.fonts.ready`, `resize`, `visibilitychange` and media-query changes also trigger redraw. Reduced-motion change updates `state.reducedMotion`, stops continuous play and finishes transitions immediately.
- Call `destroy()` when tearing down a canvas; old listeners and observers are aborted/disconnected.

#### Examples

Minimal stepped diagram:

```js
Blog.createCanvas("#bits", {
  mode: "stepped",
  steps: 2,
  labels: ["Start", "End"],
  descriptions: ["A packet arrives.", "The hook increments the counter."],
  ratio: 3,
  draw(ctx, s) {
    const x = s.previousStep + (s.step - s.previousStep) * s.transitionProgress;
    ctx.fillStyle = s.tokens("teal");
    ctx.fillRect(12 + x * (s.width - 40), s.height / 2 - 8, 16, 16);
  }
});
```

Continuous diagram with explicit controls:

```js
const player = Blog.createCanvas("#waves", {
  mode: "continuous",
  ratio: 2,
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.width, s.height);
    ctx.fillStyle = s.tokens("surface");
    ctx.fillRect(0, 0, s.width, s.height);
    ctx.fillStyle = s.tokens("teal");
    const x = (s.elapsed / 8) % (s.width + 40) - 40;
    ctx.fillRect(x, s.height / 2 - 10, 40, 20);
  }
});
document.querySelector("#play").onclick = () => player.play();
document.querySelector("#pause").onclick = () => player.pause();
```

### `main.js` runtime behaviour that affects articles

- **Theme**: fills and binds `#theme`; toggles `<html data-theme="dark|light">`, persists `localStorage.theme`; restores `light` in the inline head script before paint.
- **Mobile menu**: binds `.site-head .menu` and `#blog-links`; toggles `aria-expanded`; handles Escape, outside click, focus leaving, breakpoint change; marks current nav destination with `aria-current="location"`.
- **Search and tag filters** (homepage): builds tag checkboxes from the `.tags span` values on `.entry` elements in `#series` (including tags inherited from series), filters the tag list with the tag-panel search input, opens/closes the tag panel, filters/excerpts/marks matches, ranks rows, and updates counts and empty status; see [section 10](#10-search-reading-time-navigation-and-outputs).
- **Footnotes**: converts `.post sup a.footnote[href^="#"]` links into native popover buttons when `showPopover` exists; positions popovers beside citations on scroll/resize; fallback links remain otherwise.
- **Code copy**: binds `.code .copy` buttons and sets `aria-label` from the first `.bar` child; also `.copy-link` buttons and heading `.anchor` links copy URLs with clipboard fallback prompts.
- **Citation/hash reveal**: clicking any local `a[href^="#"]` or hashchange opens ancestor `details` and scrolls the target into view on the next frame (`reveal`).
- **Table of contents**: builds and syncs the outline, expands ancestor branches, collapses branches outside the current section, current-link highlighting in collapsed branches, mobile collapse/close behavior, reading progress (`progress.value` and `#pct` text), back-to-top `.up.show` after 400px, `window.table_of_contents` / `Blog.table_of_contents`.
- **Keyboard shortcuts**: `j`/`k` scroll, `d`/`u` move half a page, `gg`/`G` jump to the top/bottom, `f` shows clickable link hints, `/` focuses the writings search on the homepage or opens local find elsewhere, `?` shows help, and `Escape` closes hints/search. Keys are ignored while typing in form controls. Inside the outline, `j`/`k`, `gg`/`G`, and `h`/`l` navigate and expand/collapse the tree. Local find uses the CSS Custom Highlight API and does not modify article markup.
- **No-JS**: host template leaves `hidden` controls/scripts hidden via `html:not(.js)`; article content, outline, code, references, series listing and links remain readable; `<details>` works natively.

### Keyboard shortcuts

`main.js` installs Vim-style navigation on every page, except while focus is in an input, textarea, select or contenteditable element:

| Key | Action |
| --- | --- |
| `j` / `k` | Scroll down / up. Inside the outline, move focus to the next / previous visible TOC entry. |
| `d` / `u` | Scroll half a page down / up. |
| `gg` / `G` | Jump to the top / bottom. Inside the outline, focus the first / last visible TOC entry. |
| `h` / `l` | Inside the outline, collapse the current branch or move to its parent / expand or enter the current branch. |
| `f` | Show link hints over visible controls. Type a label to activate that link, button, summary or field; `Escape` cancels. |
| `/` | Focus the homepage writings search on the homepage; open local page find on article and about pages. |
| `Enter` / `n`, `Shift+Enter` / `N` | In local find, jump to the next / previous match. |
| `?` | Open the keyboard shortcut help dialog. |
| `Escape` | Close link hints, local find or help. |

Local find searches the visible article (or About page) content, skips the outline and site chrome, highlights matches with `::highlight(find-match)` / `::highlight(find-current)`, and leaves article markup unchanged.

## 10. Search, reading time, navigation and outputs

### Homepage search and filters

The build embeds `data-headings` and `data-prose` on each homepage `.entry` so search works offline with no manifest fetch in the browser. `main.js` ranks each article entry by the strongest matching field:

| Field | Score |
| --- | --- |
| Exact title match (`title.toLowerCase() === query`) | 100 |
| Partial title match | 70 |
| Series title (for series members) | 60 |
| Tags (including inherited series tags) | 50 |
| Excerpt (`.entry p`) | 35 |
| Headings (`data-headings`) | 25 |
| Prose (`data-prose`) | 10 |

- Matching is case-insensitive substring matching (`toLowerCase().includes(query)`), checked in field order: title, series title, tags joined by space, excerpt, headings, prose. An empty query counts as visible with score 1 and restores original excerpts.
- Selected tag filters are **OR**: an entry stays visible when any selected tag is present in its effective tags (inherited series tags included). A query must match one of the indexed fields alongside the tag filter. When no query/tag is active, all rows are shown.
- Series `<details>` open automatically while a query/tag filter is active and a matching member exists; rows/entries not matching are `hidden`; matching entries are sorted by descending score (stable order for ties); excerpt text is replaced with a `<mark>`-highlighted surrounding snippet when the query is found in excerpt/prose/headings (or original excerpt when not). `mark` uses a 25% `--gold` background tint with inherited text color.
- The tag-panel search input filters the visible tag checkboxes by case-insensitive substring. Result status shows the matching article count and clear-filters resets the query, tag search, tag checkboxes and restores focus. An empty result shows the `#writings [role=status]` message.
- Pressing `/` on the homepage focuses the writings search input. On article and about pages the same key opens local page find instead; `Enter`/`n` and `Shift+Enter`/`N` move between matches and `Escape` closes it.
- **Series descriptions** rendered in `.series-desc` are display-only in the current runtime; they are **not** searched by `main.js`, although series tags and series titles are. If you need a concept to be searchable, include it in the article title, excerpt, headings or prose (or series title/tags).

### Reading time

`build.py` counts words in article HTML prose using `Inspect` exclusions in [section 4](#4-article-html-contract-and-validation), divides by `site.json`'s `readingWpm`, rounds up with `math.ceil`, and enforces a minimum of 1 minute. The result is rendered in the article header (`<n> min read`). Headings, code, tables, figures, captions, math, SVG, canvas, controls, callout labels, `.nodes`, `.file-tree`, `.endnotes`, `.step-text`, `.annotation` and references are excluded. Dynamic content added by `article.js` is not reflected in reading time.

### Homepage listing and series

- Homepage items are ordered by newest public publication date (series use their latest listed member's published date), preserving manifest order on ties. Visible series are expandable `<details>` rows showing the series title, series description/excerpt, series-level tags, `[series]` marker and latest date; their children are rendered in manifest reading order with `01 ·`–style ordinals and inherited + own tags.
- Standalone entries show date, title, excerpt and effective tags; series member entries show inherited + own tags.
- Unlisted and draft articles never appear in listings, RSS or sitemap; direct pages are built for published and unlisted posts, but not for drafts. Unlisted pages carry `<meta name="robots" content="noindex">`; listed pages have no robots meta.
- Adjacent navigation: series members use reading order; independent posts use chronological order among independent listed posts (previous older, next newer). Unlisted articles get no adjacent/series nav. Series navigation block is omitted on unlisted member pages.

### Feeds and site outputs

`python3 build.py` writes into `dist/`:

- `index.html`, `about.html`;
- `posts/<path>/index.html` for every non-draft post plus copied `article.css`, `article.js`, `assets/`;
- `theme.css`, `style.css`, `main.js`, `canvas.js`, `landscape.js` (if present), `assets/`, `codes/` (if present), `.nojekyll`;
- `rss.xml` and `sitemap.xml`.

RSS contains site title/description/language/link and listed post items with title, description (excerpt), link, guid (canonical article URL) and RFC 2822 pubDate from `published`. Sitemap includes home, about and each listed article (canonical URL + `lastmod` = `updated` or `published`). Both XML files are parsed during the build as a sanity check. Footer year is the maximum of `updated`/`published` year among listed posts. Canonical URLs use `site.url` plus `posts/<path>/` (or about.html). `SITE_URL` and `GITHUB_REPOSITORY` env vars override `site.json` values.

## 11. Custom styles and scripts

Optional `article.css` and `article.js` live beside `article.html` and are loaded automatically. Scope every custom selector to a unique post element so other articles and host components are unaffected. Reuse theme variables rather than hard-coding colors.

```css
/* posts/byte-order/article.css */
#byte-order-demo {
    color: var(--text);
    background: var(--surface);
    border: var(--line);
    border-radius: var(--radius);
    padding: 16px;
    font-family: var(--body);
}
#byte-order-demo strong {
    color: var(--accent);
}
@media (prefers-reduced-motion: reduce) {
    #byte-order-demo * { transition: none !important; animation: none !important; }
}
```

Custom JS (IIFE, deferred, no bundler):

```js
/* posts/byte-order/article.js */
(() => {
  const box = document.querySelector("#byte-order-demo");
  if (!box) return;
  // Use Blog.tokens(), Blog.createCanvas(), table_of_contents(), etc.
})();
```

Guidance:

- Use the shared CSS custom properties in `theme.css` (`--bg`, `--surface`, `--text`, `--muted`, `--teal`, `--gold`, `--border`, semantic tones, syntax colors, `--mono`, `--body`, `--head`, `--radius`, `--line`, `--ui-duration`, `--diagram-duration`, `--measure`, etc.) so custom components follow both themes.
- In SVG, use `fill="var(--surface)"`, `stroke="var(--border)"`, `fill="var(--teal)"`, etc.; in canvas use `Blog.tokens()` / `state.tokens("teal")`. Theme changes are observed by `canvas.js` and trigger redraw.
- Respect the shared responsive breakpoints (700px mobile nav/type, 980px outline, 680px references, 600px nodes), and honor `prefers-reduced-motion`.
- Custom `<details>` elements automatically receive the shared disclosure animation; custom expandable controls should toggle `hidden`/`inert`/`aria-expanded` and guard animation with reduced-motion where appropriate.
- Do not rely on `[hidden]` CSS overrides or `html:not(.js)` controls for essential content; keep prose/fallback text readable without JS.
- Keep essential content in `article.html`, not generated only by `article.js`, so no-JS readers and the build-time search/reading-time index can see it.
- Custom styles loaded after `style.css` can override global rules only within your scoped element; avoid modifying host selectors like `.site-head`, `.outline` or IDs outside your content.

## 12. Build, preview, target snapshot and publishing

### Commands

| Command | Result |
| --- | --- |
| `python3 build.py` | Rebuilds `dist/` (pages, scripts, styles, public resources, `rss.xml`, `sitemap.xml`) in a temporary directory, validates it, then atomically swaps it into place. A failed build keeps the previous successful output. |
| `python3 build.py --check` | Builds and validates both the site and target snapshot in temporary storage; leaves `dist/` and `target/` untouched. Use in CI and before committing. |
| `python3 build.py --serve` | Builds `dist/` once and serves it on `http://127.0.0.1:8000/` (`SimpleHTTPRequestHandler`); restart after editing. |
| `python3 build.py --target` | Rebuilds `target/` independently: `theme.css`, `style.css`, `main.js`, `canvas.js`, `assets/`, `design.json`, `components.md`, `design_sheet.html`, and `preview.html`. No posts or public site pages. |
| `python3 -m unittest discover -s tests` | Runs build correctness tests (determinism, visibility, article assets, outline stems, prose filtering, fragment validation, target snapshot). |
| `python3 tests/browser.py` | Optional Playwright/Chromium checks (requires Playwright for Python and Chromium; set `CHROMIUM` if needed). Checks responsive nav, theme, copy, filters, outline, no-JS reading, diagrams and hosted insertion. |

Source builds are deterministic: given identical sources/interpreter/environment, repeated builds produce identical file content. `build.py --check` and `build.py` leave source files unchanged; never edit `dist/` or `target/` by hand (both are gitignored).

### Target snapshot (`--target`)

`target/` is the hosted preview/handoff bundle. It contains:

- shared `theme.css`, `style.css`, `main.js`, `canvas.js`, `assets/`;
- `preview.html`, a rendered article shell with one insertion point `<!-- ARTICLE -->` inside `<article class="post">` and an empty outline; links to home/about/rss are rewritten to `#`; `canvas.js` is included;
- `design.json` (schema version 1, hosted mode, output format `html-fragment`, required `article.html`, files `article.html`, `article.css`, `article.js`, `assets/`, provides styles/components/JS APIs, preview slot/scripts/documentation);
- `components.md` and `design_sheet.html` with relative `../` links rewritten for the snapshot.

To preview a fragment in the snapshot, copy the generated `target/` folder, replace `<!-- ARTICLE -->` in `preview.html` with `article.html`, add `<link rel="stylesheet" href="article.css">` in `<head>` and `<script defer src="article.js"></script>` after shared scripts when present, and copy the article's `article.css`, `article.js` and `assets/` beside the preview. See `tests/browser.py` for an executable example. The snapshot assumes the example version-1 contract in `SPEC.md`; verify external generator schema before importing.

### Publishing

1. Set `status` to `published` and verify dates/excerpt/tags; for series, place the blog object in the series `blogs` array in reading order exactly once. Keep paths stable once shared.
2. Run `python3 build.py --check`, preview both themes and mobile, check no-JS reading (lists, series, article, outline, code, references), and run unittest/browser checks when available.
3. Configure `site.json` (title, author, location, URL, GitHub, repository, description, language, readingWpm). Enable GitHub Issues if using the correction link; configure Pages for GitHub Actions.
4. Commit source changes (post folder and `blog-entries.json`) and push to `master`; `.github/workflows/pages.yml` validates `python3 build.py --check`, builds with `SITE_URL` from Pages, and uploads/deploys `dist/` only. For branch hosting, build with the right URL/repository and publish the contents of `dist/` alone — never publish the source tree or drafts.

The root `index.html` is a source template with `$rows` placeholders. Open `dist/index.html` for a file preview (the root source template also has a small inline redirect to `dist/index.html` when opened directly with placeholder content). Do not edit generated files.

## 13. Troubleshooting

| Symptom / build error | Cause and fix |
| --- | --- |
| `Unexpected <html> in fragment` (or `header`, `nav`, etc.) | Remove document/wrapper tags from `article.html`; keep only fragment content from `h2` onward. An `<h1>` is discarded and logged automatically. |
| `Unexpected document declaration` | Remove `<!doctype ...>` from `article.html`. |
| `Duplicate or empty HTML id ...` | Make all IDs unique and non-empty across the fragment and the generated page (including host ID names such as `top`, `theme`, `blog-links`). |
| `...: missing ...` | A local `href`, `src` or `poster` does not resolve to an existing generated file. Check relative paths, file capitalization, and whether the file is inside `posts/<path>/assets/` (or another copied folder). |
| `...: broken reference ...` | A local `#fragment` link points to a missing ID in the target page. Match citation `href` to the list item/heading `id`, and ensure explicit IDs are present. |
| `Duplicate ID ...` | Manifest `id` values must be globally unique across all series and blog objects, including drafts. |
| `Invalid path ...` / `Conflicting path ...` | Path must match `posts/<segment>/...` with letters, digits, `_` or `-`; it must not equal or overlap another path. Match the actual folder. |
| `Missing or invalid ...` | A required manifest/site field is absent, empty or the wrong type. Check `site.json` and the blog object; drafts skip some publication checks but still need id/title/tags/status/path. |
| `updated precedes published` / invalid date | Use `YYYY-MM-DD` valid calendar dates with `updated >= published`. |
| `unknown dependency` | `requires` must be `[]` or exactly `["canvas"]`. |
| `Invalid article notice` | On a generated (non-draft) post, `notice` must be empty or one of `Outdated`, `WIP`, `Archived` (case-sensitive). |
| `Expected blog` | A series `blogs` array contains a nested series or non-blog entry; flatten it to blog objects. |
| `Blog.createCanvas is not a function` / diagram does not initialize | Run initialization in `article.js` after deferred scripts load. The builder loads `canvas.js` automatically for articles containing `<canvas>`. Use `"requires": ["canvas"]` if JavaScript creates all canvases dynamically. |
| Canvas constructor errors | Ensure the selector resolves to an `<canvas>`; pass an `options` object with `draw`; `steps` positive integer; non-stepped modes use `steps: 1`; `ratio > 0`; `duration >= 0`; `mode` one of `static`/`stepped`/`continuous`. `goTo` out-of-range throws `RangeError("Invalid step")`. |
| `Blog.table_of_contents is not a function` | It is installed only on generated article pages/target preview with `.outline > details`. If testing dynamically, ensure the shell includes the outline template. |
| Copy text includes unwanted prompt/labels or misses commands | `.annotation`, `.prompt` and `[data-no-copy]` elements are removed from copied text; `.comment` code is kept. When any `.command` span exists, only `.command` spans are copied, joined by newlines. Wrap each shell command in `.command` and each prompt in `.prompt`. |
| Search does not match series description | Series descriptions are display-only; put searchable terms in article title/excerpt/headings/prose or series title/tags. |
| Direct URL returns 404 | Confirm path/filename, status (draft not generated; unlisted generated), parent series status, and restart `--serve` after edits (server builds once at startup). |
| Build fails after editing | The previous successful `dist/` remains in place; read the error from `python3 build.py --check`, fix the source, and rebuild. |

For the full publishing contract, see [SPEC.md](SPEC.md); for the visual reference open [reference/design_sheet.html](reference/design_sheet.html); for the hosted component contract see [reference/components.md](reference/components.md).

# static publishing specification

Version 1.0 · Rinav’s blog

## 1. Ownership

The writing workflow owns Markdown, AI instructions, interactive content generation, caching, review history, approval and finalization. This repository accepts its finalized Hosted export. The website owns the page shell, metadata, design tokens, shared controls, routes, discovery and deployment. Neither project imports implementation code from the other.

The website accepts trusted HTML. It does not sanitize untrusted submissions. An author can use WebGL, SVG, Web Components or a custom renderer. The shared 2D canvas helper is optional.

## 2. Build inputs and outputs

| Source | Responsibility |
| --- | --- |
| site.json | Display identity, public URL, GitHub profile, repository, language, location and reading speed |
| blog-entries.json | Ordered series and editorial metadata, paths and publication state |
| index.html and about.html | Authored page bodies with Python string.Template slots |
| templates/ | Shared base document, header, footer and post wrapper |
| posts/path/ | Finalized fragments and article-owned resources |
| theme.css, style.css | Local fonts, semantic tokens and shared presentation |
| main.js, canvas.js, landscape.js | Progressive enhancement, optional visualization runtime and homepage illustration |
| assets/ and codes/ | Public global resources. Keep private and draft resources outside these folders. |
| reference/ | Hosted metadata, visual reference and component contracts |
| tests/ | Build regressions and optional Chromium checks |

The build renders into a temporary location, validates the result and replaces the selected generated directory. Failures leave the previous successful build available. Source files remain unchanged. Generated directories are ignored by Git and should contain no hand edits.

| Command | Result |
| --- | --- |
| python3 build.py | Rebuild dist/ including pages, scripts, styles, public resources, rss.xml and sitemap.xml |
| python3 build.py --check | Build and validate site and target in temporary storage. Leave dist/ and target/ untouched. |
| python3 build.py --serve | Build once and serve dist/ on 127.0.0.1 port 8000 |
| python3 build.py --target | Rebuild target/ independently of dist/ |

Given identical source, interpreter and environment overrides, repeated builds produce identical file content. The footer year comes from the most recent public publication or revision. The deployment environment may supply SITE_URL and GITHUB_REPOSITORY. Relative navigation supports project subdirectories. Never fetch the publication manifest in the browser.

## 3. Publication model

The root object has an items array. A blog object represents one article.

```json
{
  "type": "blog",
  "id": "unicode",
  "title": "How two bytes become ė",
  "excerpt": "Trace the bits in a UTF-8 string.",
  "path": "posts/unicode",
  "tags": ["Unicode", "C++"],
  "published": "2026-12-10",
  "updated": "2026-12-18",
  "status": "published",
  "requires": ["canvas"]
}
```

A series uses type series, a unique id, title, optional tags and status, and a blogs array of blog objects in reading order. Nested series are unsupported. Article tags inherit series tags first, with stable deduplication. IDs are globally unique across series and articles. Paths are independent of IDs, start with posts/ and use letters, digits, underscores or hyphens in each segment. Duplicate and overlapping paths fail the build.

Published and unlisted posts require an ISO calendar date, title, excerpt, ID, path and article.html. Optional updated must be on or after published. Missing status means published. A future date does not schedule a post. Use draft or planned until ready. An enclosing series can restrict publication further.

| Status | Direct page | Listings, adjacent links, RSS and sitemap |
| --- | --- | --- |
| published | Yes | Yes |
| unlisted | Yes, with noindex | No |
| draft | No | No |
| planned (blog alias for draft) | No | No |
| ongoing (series alias for published) | Same as published | Same as published |

Unlisted URLs are accessible to anyone with the link. Public deployment includes only generated pages and allowed public files. A public source repository still exposes committed draft sources.

## 4. Article contract

The minimum input is posts/my-topic/article.html containing a paragraph. Place optional article.css and article.js beside it. Keep article-owned images, data and downloads in assets/ and use relative URLs. These resources are discovered automatically. The builder loads `canvas.js` automatically for articles containing `<canvas>`. Use `"requires": ["canvas"]` if JavaScript creates all canvases dynamically. A custom script can work without it.

A blog entry may supply `notice` as `Outdated`, `WIP` or `Archived` with optional `noticeText` beneath the byline. Publication visibility still uses `status`.

The shell supplies one h1, summary, author, dates, estimated reading time, outline, correction URL and previous/next links. Use semantic headings from h2 onward; an h1 in a fragment is discarded and logged. Prefer stable double-quoted IDs. The build derives IDs for ordinary headings lacking them, disambiguates repeated labels and builds a hierarchy in document order. A References heading immediately followed by an ordered list becomes a disclosure. Explicit details with id references and a list with class refs give authors precise control. Numbered citations link to list-item IDs. JavaScript opens enclosing disclosures and scrolls to the citation target.

The fragment excludes document wrappers, shared article, header, footer, navigation and styles. Script tags remain in place, including JSON and executable JavaScript. The builder loads article.js separately with defer. Author valid lowercase HTML. Anchors whose remote destination is on another host open in a new tab with `target="_blank"` and `rel="noopener noreferrer"`; local links, same-host URLs and `mailto:` links keep normal navigation. The build supports conventional markup and checks local href, src, poster and HTML fragment targets, duplicate IDs and publication settings. It does not validate remote destinations, arbitrary CSS URLs, dynamically constructed requests or full HTML conformance.

Reading time is the word count of prose divided by readingWpm, rounded up with a minimum of one minute. Exclude headings, code, tables, figures, captions, diagrams, controls, callout labels and references. Preserve upstream syntax spans, indentation and escaping. Plain code remains readable without automatic tokenization.

## 5. Discovery and runtime

Order groups by newest public publication, preserving manifest order on ties. Series use their own previous and next links. Independent posts navigate chronologically among independent posts. The homepage exposes descriptions and inherited tags, with expandable series. Search ranks each article by its strongest match. Exact titles score 100, partial titles 70, series titles 60, tags 50, excerpts 35, headings 25 and prose 10. The query must match alongside any one selected tag. The build embeds headings and prose for listed posts in the page so local previews work offline. Stable ordering preserves chronology for equal scores.

| Script | Loading rule |
| --- | --- |
| main.js | Every page. Theme preference, mobile navigation, filters, section anchors, code copying, outline, citations, progress, keyboard navigation, link hints and local search |
| landscape.js | Homepage only. Tawi in Jammu and Waves with pointer and keyboard input |
| canvas.js | Articles with canvas elements, explicit requests and the target preview |
| article.js | Only the owning article, deferred after shared dependencies |

The host calls `Blog.table_of_contents()` on article and preview load. Posts may call it again after changing headings. The global alias `table_of_contents()` returns the same navigation element. The renderer maintains a single tree and retains open branches by heading ID.

Without JavaScript, the homepage list, series, article text, links, outline, code and references remain available. Each visualization needs useful equivalent prose. The site must not depend on client-side routing. Optional controls may be absent.

With JavaScript, `main.js` provides Vim-style keyboard shortcuts: `j`/`k` and `d`/`u` scroll, `gg`/`G` jump to the top or bottom, `f` shows clickable link hints, `/` focuses the writings search on the homepage or opens local page find elsewhere, `?` opens shortcut help, and `Escape` dismisses overlays. Keys are ignored in editable fields. When focus is inside the outline, `j`/`k`, `gg`/`G` and `h`/`l` navigate and expand or collapse TOC branches.

## 6. Presentation

The cascade is theme.css, style.css, then optional scoped article.css. Keep Inter for prose, Space Grotesk for headings and Commit Mono for code. Fonts and licenses live in assets/fonts/. Use Carbon Espresso by default and Stone & Linen for light mode. Keep the solid canvas, restrained teal and gold, flat surfaces, selective hairlines and 4 px corners.

The reading column caps at 1008 px. Code, tables and figures share its width. Desktop pairs it with a 280 px sticky outline. At 980 px and below the outline moves above the article and collapses when scripting is available. Mobile navigation switches at 700 px. Keep progress in the outline. References use two columns when space permits. The visual guide loads the real shared assets. Consult reference/components.md for reusable markup.

## 7. Canvas contract

Blog.createCanvas(selectorOrElement, options) requires draw(ctx, state). Supply a positive width-to-height ratio, default 3. Mode defaults to static for one step and stepped for multiple steps. Steps must be a positive integer. Labels can supply the step count. Duration defaults to the shared --diagram-duration token (220 ms) and may be zero.

| Mode | Scheduling |
| --- | --- |
| static | Draw once when visible and redraw on invalidation |
| stepped | Draw during a transition, then stop requesting frames |
| continuous | Schedule frames only while visible and playing. Start paused. Only an explicit autoplay setting of true can start playback automatically, and reduced motion disables autoplay. |

The controller provides next(), previous(), restart(), goTo(index), redraw(), play(), pause() and destroy(). Navigation clamps at endpoints. Invalid explicit indices raise RangeError. Restart resets the active clock and returns to zero immediately. Play and pause apply to continuous mode. Destroy cancels pending frames and disconnects observers and listeners.

The renderer receives a fresh state object with CSS-pixel width and height, dpr, reducedMotion, tokens(name), elapsed and deltaTime in active milliseconds, zero-based step, previousStep, totalSteps, direction and transitionProgress. Direction is −1, 0 or 1. Progress interpolates from 0 to 1 for the current transition. An interrupted move starts from the most recently requested destination. For example, pressing Previous halfway from 0 to 1 starts a new 1 to 0 transition. It may jump visually. Reduced motion skips transitions. Explicit play remains available.

The helper clears the backing store and applies device scaling. It suspends offscreen and in hidden tabs, coalesces invalidations and repaints on theme, font and size changes. No frame loop runs for stationary diagrams. Authors supply the drawing logic and describe the content outside the canvas.

## 8. Hosted handoff

The target snapshot carries design.json, design_sheet.html, components.md, preview.html, theme.css, style.css, main.js, canvas.js and local assets. The build adapts relative links in the generated copy. The preview shell contains one insertion point. This token is consumed in memory during preview and never used to edit article source. Append article styles after shared styles and defer article scripts after shared scripts.

The snapshot uses the example version-1 contract. The external workflow validator was unavailable during implementation. Confirm schema field names, resource layout and slot handling against its design-target.js before claiming integration. Local tests exercise insertion, the actual host runtime and fragment assets. They do not exercise external review endpoints or finalization.

## 9. Release checks

Run the unit and browser checks in README.md. Include no-JS reading, theme changes, mobile layouts, draft and unlisted isolation, deterministic rebuilds, failure recovery, local citations, the live diagram and lifecycle tests. Generated XML must parse. Test idle canvas scheduling by counting requested frames.

GitHub Actions validates on pushes to main or manual dispatch, builds using the Pages URL, uploads dist/ and deploys it. The target snapshot, source manifest, templates, tests and authoring fragments stay outside the deployed artifact. Repository Pages permissions, issue availability and real deployment are external checks.

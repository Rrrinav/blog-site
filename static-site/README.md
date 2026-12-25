# Rinav’s blog

See the [publishing contract](reference/SPEC.md) and [design sheet](reference/design_sheet.html). The site builds with Python 3.10+ and the standard library. No npm install is required.

## Run locally

```sh
python3 build.py --check
python3 build.py --serve
```

Open http://127.0.0.1:8000/ and stop with Ctrl+C. Restart after editing. The root index.html is a source template. For a file preview, run python3 build.py and open dist/index.html.

Keyboard shortcuts: `j`/`k` scroll, `d`/`u` move half a page, `gg`/`G` jump top/bottom, `f` shows link hints, `/` searches (writings on home, the current page elsewhere), `?` opens help, and `Escape` closes overlays. Inside the table of contents, `j`/`k` move between entries and `h`/`l` collapse or expand branches.

## Publish a post

See [How to write a blog post](reference/how_to_write_a_post.md) for a complete example, local preview instructions and the table of contents API.

1. Put the trusted Hosted export under posts/my-topic/. Keep article.html, optional article.css, article.js and assets/. No page wrapper or title is needed.
2. Add a blog object to blog-entries.json. Copy the Unicode example for a diagram or the I²C example for text. Keep the path stable. Remove requires when the canvas helper is unnecessary.
3. Run python3 build.py --check. Review the site locally. Check the four demonstration posts, dates and profile details before your first push.
4. Configure site.json. The example uses rrrinav/rrrinav.github.io. Enable Issues for corrections. In the repository’s Pages settings select GitHub Actions. Commit the source, including .github/workflows/pages.yml, and push to master. The workflow builds and deploys dist/ only.

To use a prebuilt site with branch hosting, set the correct URL and repository before building. Publish the contents of dist/ alone. Never publish the source tree, especially when it contains drafts.

## Blog entry specification

`blog-entries.json` is the site’s publication manifest. Its root object contains an `items` array. Each item is either a standalone blog or a `series` containing blog objects in reading order.

A blog entry requires `type`, `id`, `title`, and `path`. Non-draft entries also require `excerpt` and `published`. Optional fields include `updated`, `tags`, `requires`, `notice`, and `noticeText`.

```json
{
  "type": "blog",
  "id": "part-one-eBPF",
  "title": "Basic of eBPF and eBPF programming",
  "excerpt": "Does Linux support callbacks? Let us find out.",
  "path": "posts/basics_of_ebpf",
  "tags": ["Linux", "eBPF"],
  "status": "ongoing",
  "published": "2026-12-08",
  "updated": "2026-12-19"
}
```

The status values are `published`, `ongoing`, `unlisted`, `draft`, and `planned`. `published` makes an article public. `ongoing` also makes it public, with an automatic WIP notice so readers know the article is still being written. `unlisted` generates a direct page but excludes it from listings, RSS, and the sitemap. `draft` and `planned` keep the page out of the generated site while retaining metadata for validation.

Use `notice` and `noticeText` for a custom `WIP`, `Outdated`, or `Archived` callout. A custom notice overrides the automatic notice for an `ongoing` entry. Series entries use the same statuses and contain their member blogs in reading order. See [the authoring reference](reference/how_to_write_a_post.md) for complete validation and visibility rules.

## Export the workflow contract

From the repository root, run `python3 static-site/build.py --contract`.
Copy the **contents** of `static-site/contract/` into
`ai-workflow/projects/<project>/input/` so `design.json` sits directly inside
`input/`. For a new project you can also copy the folder and rename it to `input`.

The bundle includes all of `reference/`, the preview shell, shared CSS and
JavaScript, and assets. Edit the sources and rerun the command to refresh it.
The command rebuilds only `contract/`. The existing `--target` option produces
the same bundle in `target/`.

Keep article Markdown separate. The workflow reads `current/blog.md` and
finalization saves the complete Markdown, including AI instructions, to
`blogs/<project>.md` at the repository root.

## Comments and reactions

Enable Discussions under **Settings → General → Features** in the public GitHub repository.
Install [Giscus](https://github.com/apps/giscus) for that repository, then enter its name at
[giscus.app](https://giscus.app/) and select **Announcements**. Copy the generated
`data-repo-id`, `data-category` and `data-category-id` values into `giscus.repoId`,
`giscus.category` and `giscus.categoryId` in `site.json`. These identifiers are public.

Both IDs must be present for the widget to appear on listed posts. Keep each blog's
`id` stable because it identifies the discussion even if you change the title or URL.
After deployment, leave a reaction to create the first thread and check it on GitHub.

## Tests

```sh
python3 -m unittest discover -s tests
python3 build.py
python3 build.py --target
python3 tests/browser.py
```

Only the final command needs Playwright for Python and its Chromium browser. Set CHROMIUM to a local browser executable if needed. The browser test injects an article into a temporary snapshot without the destination repository or workflow server.

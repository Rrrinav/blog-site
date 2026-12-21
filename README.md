# Blog-site

Source articles, companion code and publishing tools for my blog.

Heavily used AI in making this except the blog, they are written by me.

## Repository structure

- `blogs/` holds finalized Markdown, including AI instructions and component definitions.
- `codes/` holds companion source code for articles.
- [static-site/](static-site/README.md) owns the website, shared assets and publishing contract. Edit the contract in `reference/` and keep published article fragments in `posts/`.
- [ai-workflow/](ai-workflow/README.md) provides the writing and review tools. Each article has a workspace under `projects/`. Git ignores drafts, revisions, caches and exports but keeps project configuration, design inputs and memory.

## Write and publish an article

Run these commands from the repository root. Replace `<project>` with the project directory name.

1. Run `python3 static-site/build.py --contract`. Copy the contents of `static-site/contract/` into `ai-workflow/projects/<project>/input/` so `design.json` sits directly inside `input/`.
2. Write the article in `ai-workflow/projects/<project>/current/blog.md`. Use the [workflow guide](ai-workflow/README.md) to build and review it.
3. Run `node ai-workflow/scripts/workflow.js --project <project> --finalize`. This updates `blogs/<project>.md` and prints the exported article path.
4. Copy the Hosted export folder’s contents into `static-site/posts/<post-path>/` and add or update the entry in `static-site/blog-entries.json`. See the [post guide](static-site/reference/how_to_write_a_post.md).
5. Run `python3 static-site/build.py --check`, then `python3 static-site/build.py --serve` to preview at [localhost](http://127.0.0.1:8000/). Commit the Markdown, companion code and site changes together.

## GitHub Pages

In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source. Check that the URL and repository in [site.json](static-site/site.json) match the Pages destination.

The [Pages workflow](.github/workflows/pages.yml) runs when a push to `master` changes `static-site/` or the workflow itself. You can also run it manually from **Actions** on `master`. It validates the site and contract, builds the website and publishes only `static-site/dist/`. Both `dist/` and `contract/` are generated locally and ignored by Git.

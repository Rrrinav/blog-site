"""Run with python3 -m unittest discover -s tests."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def digest(folder):
    return {str(f.relative_to(folder)): hashlib.sha256(f.read_bytes()).hexdigest()
            for f in folder.rglob("*") if f.is_file()}


class Builds(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.src = Path(tmp.name) / "blog"
        shutil.copytree(ROOT, self.src, ignore=shutil.ignore_patterns("contract", "target", "dist", ".git", "__pycache__"))
        self.out = self.src / "dist"
        self.manifest = self.src / "blog-entries.json"
        self.write_post("posts/series-one", "<h2>Series one</h2><h3>Child section</h3><p>First article.</p>")
        self.write_post("posts/series-two", "<h2>Series two</h2><p>Second article.</p>")
        self.write_post("posts/unicode", "<h2>Unicode</h2><p>Unicode article.</p>",
                        {"article.css": ".post {}", "article.js": "void 0"})
        self.write_post("posts/i2c", "<h2>I2C</h2><p>Bus article.</p>")
        self.write_post("posts/headers", "<h2>Headers</h2><p>Header article.</p>")
        self.data = {"items": [
            {"type": "series", "id": "series-test", "title": "Test series",
             "description": "Fixture series", "tags": ["Test"], "status": "published",
             "published": "2026-12-01", "blogs": [
                 {"type": "blog", "id": "series-one", "title": "Series one",
                  "excerpt": "First series article", "path": "posts/series-one",
                  "tags": ["Series"], "status": "published", "published": "2026-12-08"},
                 {"type": "blog", "id": "series-two", "title": "Series two",
                  "excerpt": "Second series article", "path": "posts/series-two",
                  "tags": ["Series"], "status": "published", "published": "2026-12-09"},
             ]},
            {"type": "blog", "id": "unicode", "title": "Unicode",
             "excerpt": "Unicode fixture", "path": "posts/unicode",
             "tags": ["Unicode"], "status": "published", "published": "2026-12-05"},
            {"type": "blog", "id": "i2c", "title": "I2C",
             "excerpt": "I2C fixture", "path": "posts/i2c",
             "tags": ["Hardware"], "status": "published", "published": "2026-12-04"},
            {"type": "blog", "id": "headers", "title": "Headers",
             "excerpt": "Headers fixture", "path": "posts/headers",
             "tags": ["HTTP"], "status": "published", "published": "2026-12-03"},
        ]}
        self.manifest.write_text(json.dumps(self.data))
        self.items = self.data["items"]

    def write_post(self, path, html, extra=None):
        folder = self.src / path
        folder.mkdir(parents=True, exist_ok=True)
        (folder/"article.html").write_text(html)
        for name, text in (extra or {}).items():
            (folder/name).write_text(text)

    def build(self, *args, error=None):
        result = subprocess.run([sys.executable, "build.py", *args], cwd=self.src,
                                text=True, capture_output=True)
        if error:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
        return result

    def save(self):
        self.manifest.write_text(json.dumps(self.data))

    def test_determinism(self):
        before = digest(self.src)
        self.build("--check")
        self.assertEqual(before, digest(self.src))
        self.build()
        expected = digest(self.out)
        self.build()
        self.assertEqual(expected, digest(self.out))
        self.assertEqual(before, {k:v for k,v in digest(self.src).items() if not k.startswith("dist/")})

    def test_article_scripts(self):
        post = self.items[0]["blogs"][0]
        folder = self.src/post["path"]
        scripts = (
            '<script type="application/json">{"label":"<h2>Hidden JSON</h2>"}</script>\n'
            '<script>\nconst markup = "<h2>References</h2><ol><li>Hidden JS</li></ol>";\n</script>'
        )
        (folder/"article.html").write_text(scripts + '<h2>Visible heading</h2>')
        (folder/"article.js").write_text('console.log("deferred")')
        self.build()
        page = (self.out/post["path"]/"index.html").read_text()
        self.assertIn(scripts + '<h2 id="visible-heading">', page)
        self.assertEqual(page.count('src="article.js"'), 1)
        self.assertEqual(page.count("Hidden JSON"), 1)
        home = (self.out/"index.html").read_text()
        self.assertNotIn("Hidden JSON", home)
        self.assertNotIn("Hidden JS", home)

    def test_h1_discarded_and_logged(self):
        post = self.items[0]["blogs"][0]
        path = self.src/post["path"]/"article.html"
        path.write_text('<h1 id="page-title">Duplicate title</h1>'
                        '<script>const keep = "<h1>inside script</h1>";</script>'
                        '<h2>Visible heading</h2><p>Body</p>')
        result = self.build("--check")
        self.assertIn(f"{post['path']}: discarded <h1> from fragment: Duplicate title",
                      result.stderr)
        self.build()
        page = (self.out/post["path"]/"index.html").read_text()
        self.assertNotIn('id="page-title"', page)
        self.assertNotIn("Duplicate title", page)
        self.assertIn('const keep = "<h1>inside script</h1>";', page)
        home = (self.out/"index.html").read_text()
        self.assertNotIn("Duplicate title", home)

    def test_shared_article_features(self):
        post = self.items[0]["blogs"][0]
        post.update(notice="WIP", noticeText="Draft <example>")
        self.save()
        path = self.src/post["path"]/"article.html"
        path.write_text(path.read_text() + '<h2>Lookup heading</h2><p>Index me</p><pre>Skip me</pre>')
        self.build()
        home = (self.out/"index.html").read_text()
        self.assertIn("Lookup heading", home)
        self.assertIn("Index me", home)
        self.assertNotIn("Skip me", home)
        page = (self.out/post["path"]/"index.html").read_text()
        self.assertIn("<b>WIP</b>Draft &lt;example&gt;", page)
        self.assertIn('class="tree series-nav"', page)
        self.assertIn('aria-current="page"', page)
        self.assertEqual(page.count('class="current-label"'), 1)
        self.assertIn('aria-hidden="true">(current)</span></span></a>', page)
        self.assertIn('<div class="branch-body"><div class="branches">', page)

    def test_latest_writing_and_ongoing_labels(self):
        first, second = self.items[0]["blogs"]
        second["status"] = "unlisted"
        first["status"] = "ongoing"
        self.items[1].update(status="planned", published="2026-12-12")
        self.save()
        self.build()
        home = (self.out/"index.html").read_text()
        latest, listings = home.split('<section id="writings">')
        self.assertIn("Latest writing", latest)
        self.assertIn('href="posts/series-one/index.html"', latest)
        self.assertNotIn("data-prose=", latest)
        self.assertEqual(latest.count("[ongoing]"), 1)
        self.assertEqual(listings.count("[ongoing]"), 1)
        self.assertNotIn("posts/series-two", home)
        self.assertNotIn("posts/unicode", home)

        self.items[1]["status"] = "published"
        self.save()
        self.build()
        latest = (self.out/"index.html").read_text().split('<section id="writings">')[0]
        self.assertIn('href="posts/unicode/index.html"', latest)
        self.assertNotIn("[ongoing]", latest)

    @patch.dict(os.environ, SITE_URL="https://example.org/blog", GITHUB_REPOSITORY="writer/source")
    def test_metadata_and_footer(self):
        post = self.items[0]["blogs"][0]
        post.update(updated="2026-12-12", excerpt='Read "C" & </script> safely')
        self.save()
        self.build()
        descriptions = set()
        for file, suffix, schema in (("index.html", "", "WebSite"),
                                     ("about.html", "about.html", "ProfilePage"),
                                     ("posts/series-one/index.html", "posts/series-one/", "BlogPosting")):
            html = (self.out/file).read_text()
            url = "https://example.org/blog/" + suffix
            self.assertIn(f'<link rel="canonical" href="{url}">', html)
            self.assertIn(f'<meta property="og:url" content="{url}">', html)
            self.assertIn('href="https://github.com/writer/source"', html.split('<footer')[1])
            data = json.loads(html.split('<script type="application/ld+json">')[1].split('</script>')[0])
            self.assertEqual(data["@type"], schema)
            self.assertEqual(data["url"], url)
            descriptions.add(data["description"])
        self.assertEqual(len(descriptions), 3)
        self.assertEqual(data["dateModified"], post["updated"])
        self.assertEqual(data["datePublished"], post["published"])
        self.assertEqual(data["description"], post["excerpt"])
        self.assertEqual(data["keywords"], ["Test", "Series"])

    def test_giscus(self):
        post = self.out/"posts/series-two/index.html"
        site = self.src/"site.json"
        config = json.loads(site.read_text())
        config.pop("giscus", None)
        site.write_text(json.dumps(config))
        self.build()
        self.assertNotIn('class="giscus"', post.read_text())
        config["giscus"] = dict(repoId="repo-id", category="Announcements", categoryId="category-id")
        site.write_text(json.dumps(config))
        self.items[1]["status"] = "unlisted"
        self.save()
        self.build()
        self.assertIn('data-term="series-two"', post.read_text())
        self.assertIn('data-reactions-enabled="1"', post.read_text())
        for path in ("index.html", "about.html", "posts/unicode/index.html"):
            self.assertNotIn('class="giscus"', (self.out/path).read_text())

    def test_visibility(self):
        self.build()
        self.items[1]["status"] = "draft"
        self.items[0]["blogs"][0]["status"] = "unlisted"
        self.save()
        self.build()
        self.assertFalse((self.out/"posts/unicode").exists())
        private = self.out/"posts/series-one/index.html"
        self.assertIn("noindex", private.read_text())
        self.assertNotIn("application/ld+json", private.read_text())
        for f in [self.out/a for a in ("rss.xml","sitemap.xml","index.html","posts/series-two/index.html")]:
            self.assertNotIn("posts/series-one", f.read_text())
            self.assertNotIn("posts/unicode", f.read_text())

    def test_bad_metadata(self):
        for prop, value, expected in (("updated","1999-01-01","precedes"),("published","","published"),
                                       ("id",self.items[0]["id"],"Duplicate"),("requires",["unknown"],"dependency"),
                                       ("path","../temp","Invalid path")):
            self.data["items"][1] = dict(self.items[1])
            original = self.items[1].copy()
            self.items[1][prop] = value
            self.save()
            self.build("--check", error=expected)
            self.items[1] = original

    def test_broken_citation(self):
        self.build()
        before = digest(self.out)
        (self.src/"posts/i2c/article.html").write_text('<p><a href="#absent">[1]</a></p>')
        self.build(error="broken reference")
        self.assertEqual(before, digest(self.out))

    def test_canvas_auto_detection(self):
        post = self.items[0]["blogs"][0]
        post.pop("requires", None)
        self.save()
        folder = self.src/post["path"]
        (folder/"article.html").write_text('<canvas></canvas><canvas></canvas>')
        (folder/"article.js").write_text('void Blog.createCanvas')
        self.build()
        page = (self.out/post["path"]/"index.html").read_text()
        self.assertEqual(page.count('canvas.js"'), 1)
        self.assertLess(page.index('canvas.js"'), page.index('article.js"'))

    def test_article_assets(self):
        self.build()
        for name in ("article.js","article.css"):
            self.assertTrue((self.out/"posts/unicode"/name).exists())
        self.assertNotIn("canvas.js",(self.out/"posts/headers/index.html").read_text())
        self.assertFalse(list(self.out.rglob("article.html")))
        self.assertFalse((self.out/"blog-entries.json").exists())

    def test_outline_stems(self):
        path = self.src/"posts/i2c/article.html"
        path.write_text("<h2>First</h2><h3>Child</h3><h4>Nested</h4><h2>Last</h2>")
        self.build()
        tree = (self.out/"posts/i2c/index.html").read_text().split('<aside class="outline">')[1].split('</nav>')[0]
        self.assertEqual(tree.count('<div class="toc-row"><span class="toc-stem" aria-hidden="true"></span>'), 4)
        self.assertEqual(tree.count('class="branch-body"'), 2)

    def test_prose_excludes_component_labels(self):
        path = self.src/"posts/i2c/article.html"
        path.write_text('<h2>Indexed heading</h2><div class="nodes"><div>Start</div>'
                        '<div>HiddenNode</div></div><div class="callout info">'
                        '<b>HiddenLabel</b>' + 'word ' * 220 + '</div>')
        self.build()
        home = (self.out/"index.html").read_text()
        self.assertIn('data-headings="Indexed heading"', home)
        self.assertNotIn('HiddenNode', home)
        self.assertNotIn('HiddenLabel', home)
        self.assertIn('1 min read', (self.out/"posts/i2c/index.html").read_text())

    def test_contract(self):
        self.build("--contract")
        bundle = self.src/"contract"
        for source in (self.src/"reference").iterdir():
            self.assertTrue((bundle/source.name).exists())
        for name in json.loads((bundle/"design.json").read_text())["provides"]["resources"]:
            self.assertEqual((bundle/name).read_bytes(), (self.src/name).read_bytes())
        self.assertFalse((bundle/"blog.md").exists())
        self.assertFalse(self.out.exists())
        self.build("--target")
        self.assertEqual(digest(bundle), digest(self.src/"target"))

    def test_snapshot(self):
        self.build("--target")
        target = self.src/"target"
        for name in ("theme.css","style.css","canvas.js","main.js"):
            self.assertEqual((self.src/name).read_bytes(),(target/name).read_bytes())
        self.assertEqual((target/"preview.html").read_text().count("<!-- ARTICLE -->"),1)
        self.assertFalse((target/"posts").exists())

    def test_fragment(self):
        (self.src/"posts/i2c/article.html").write_text('<p>Intro</p><h2>One</h2><h2>One</h2><h2>References</h2><ol><li>Source</li></ol>')
        self.build()
        page=(self.out/"posts/i2c/index.html").read_text()
        for snippet in ('id="one"', 'id="one-2"', 'href="#one-2"', '<summary>References</summary>'):
            self.assertIn(snippet,page)

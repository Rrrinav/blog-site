"""Build the static blog or an independent Hosted preview bundle."""
import argparse
import calendar
import json
import math
import os
import re
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
from datetime import date
from email.utils import formatdate
from functools import partial
from html import escape, unescape
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from string import Template
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return Path(path).read_text(encoding="utf-8")


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def template(path, **values):
    return Template(read(path)).substitute(values)


def text(obj, key):
    value = obj.get(key)
    require(isinstance(value, str) and value.strip(), f"Missing or invalid {
            key} in {obj.get('id', 'configuration')}")
    return value


def load():
    site = json.loads(read("site.json"))
    for key in ("title", "author", "url", "github", "language", "description", "location", "repository"):
        text(site, key)
    site["url"] = (os.getenv("SITE_URL") or site["url"]).rstrip("/") + "/"
    site["repository"] = os.getenv("GITHUB_REPOSITORY") or site["repository"]
    for key in ("url", "github"):
        u = urlsplit(site[key])
        require(u.scheme in ("https", "http")
                and u.netloc and not u.query and not u.fragment, f"Invalid {key}")
    require(type(site.get("readingWpm"))
            is int and site["readingWpm"] > 0, "Invalid readingWpm")
    items = json.loads(read("blog-entries.json"))["items"]
    require(isinstance(items, list), "items must be a list")
    ids, paths, posts, public = set(), set(), [], []

    def identify(item):
        key = text(item, "id")
        require(key not in ids, f"Duplicate ID {key}")
        ids.add(key)
        text(item, "title")
        labels = item.get("tags", [])
        require(isinstance(labels, list) and all(isinstance(t, str)
                and t.strip() for t in labels), f"{key}: invalid tags")
        series = item.get("type") == "series"
        allowed = (("published", "draft", "unlisted", "ongoing") if series else
                   ("published", "draft", "unlisted", "ongoing", "planned"))
        require(item.get("status", "published") in allowed,
                f"{key}: invalid status")

    def effective_status(value):
        return {"ongoing": "published", "planned": "draft"}.get(value, value or "published")

    for item in items:
        series = item["type"] == "series"
        if series:
            identify(item)
            require(isinstance(item.get("blogs"), list),
                    "Missing series blogs")
            for key in ("description", "excerpt"):
                if key in item:
                    require(isinstance(item[key], str) and item[key].strip(), f"{
                            item['id']}: invalid {key}")
        members = []
        for p in item["blogs"] if series else [item]:
            identify(p)
            require(p["type"] == "blog", "Expected blog")
            path = text(p, "path")
            require(re.fullmatch(
                r"posts/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*", path), f"Invalid path {path}")
            require(not any(path == q or path.startswith(
                q + "/") or q.startswith(path + "/") for q in paths), f"Conflicting path {path}")
            paths.add(path)
            states = (effective_status(item.get("status")),
                      effective_status(p.get("status")))
            if "draft" in states:
                continue
            p["listed"] = "unlisted" not in states
            text(p, "excerpt")
            for key in ("published", "updated"):
                if key == "updated" and key not in p:
                    continue
                value = text(p, key)
                require(re.fullmatch(r"\d{4}-\d\d-\d\d",
                        value), f"{path}: invalid {key}")
                date.fromisoformat(value)
            require(p.get("updated", p["published"]) >= p["published"], f"{
                    path}: updated precedes published")
            require(p.get("requires", []) in ([], ["canvas"]),
                    f"{path}: unknown dependency")
            p["tags"] = list(dict.fromkeys(
                item.get("tags", []) + p.get("tags", [])))
            posts.append(p)
            if p["listed"]:
                members.append(p)
        if members:
            if series:
                item["blogs"] = members
                for member in members:
                    member["siblings"] = members
                    member["series_title"] = item["title"]
            public.append(item)
    posts.sort(key=lambda p: p["published"], reverse=True)
    public.sort(key=lambda i: max(p["published"]
                for p in i.get("blogs", [i])), reverse=True)
    return site, public, posts


def stamp(d):
    year, month, day = d.split("-")
    return f'<time datetime="{d}">{day} {MONTHS[int(month)-1]} {year}</time>'


def ordinal(index):
    return f'<span class="ordinal">{index:02} · </span>'


def article_link(p):
    status = ' <small class="ongoing">[ongoing]</small>' if p.get("status") == "ongoing" else ""
    return f'<a class="title" href="{p["path"]}/index.html">{escape(p["title"])}</a>{status}'


def latest_writing(posts):
    post = next((p for p in posts if p["listed"]), None)
    if not post:
        return ""
    return (f'<section class="latest"><h2>Latest writing</h2>'
            f'<div class="entry">{stamp(post["published"])}<div>{article_link(post)}'
            f'<p>{escape(post["excerpt"])}</p></div></div></section>')


def entry(p, index=None):
    tags = "".join(f"<span>{escape(t)}</span>" for t in p["tags"])
    body, _ = article_markup(read(Path(p["path"]) / "article.html"))
    info = Inspect(body)
    headings = escape(" ".join(" ".join(info.headings).split()))
    prose = escape(" ".join(" ".join(info.prose).split()))
    return (f'<div class="entry" data-headings="{headings}" data-prose="{prose}">{stamp(p["published"])}<div>'
            f'{ordinal(index) if index else ""}{article_link(p)}'
        f'<p>{escape(p["excerpt"])}</p><div class="tags">{tags}</div></div></div>')


def listing(items):
    for item in items:
        if "blogs" in item:
            parts = "".join(entry(post, i)
                            for i, post in enumerate(item["blogs"], 1))
            desc = item.get("description") or item.get("excerpt") or ""
            tags = "".join(
                f"<span>{escape(t)}</span>" for t in item.get("tags", []))
            details = f'<span class="series-desc">{
                escape(desc)}</span>' if desc else ""
            tag_row = f'<span class="tags">{tags}</span>' if tags else ""
            body = (f'<span class="series-summary"><span class="series-head">'
                    f'<span class="title">{
                        escape(item["title"])}</span><small>[series]</small></span>'
                    f'{details}{tag_row}</span>')
            latest = max(p["published"] for p in item["blogs"])
            row = (f'<details><summary>{body}{stamp(latest)}</summary>'
                   f'<div class="branches">{parts}</div></details>')
        else:
            row = entry(item)
        yield f'<div class="row">{row}</div>'


class Inspect(HTMLParser):
    """Collect local destinations and prose without serializing the source again."""
    excluded_classes = {"bar", "file-tree", "nodes",
                        "endnotes", "step-text", "canvas-buttons", "annotation"}
    excluded_tags = set(
        "pre code table figure canvas button figcaption math svg script style output summary".split())
    void_tags = set(
        "area base br col embed hr img input link meta param source track wbr".split())

    def __init__(self, html, fragment=False):
        super().__init__()
        self.ids, self.links, self.words = set(), [], 0
        self.has_canvas = False
        self.skip, self.fragment, self.callouts = [], fragment, []
        self.headings, self.prose, self.in_heading = [], [], False
        self.feed(html)
        self.close()

    def handle_decl(self, decl):
        require(not self.fragment, "Unexpected document declaration")

    def handle_starttag(self, tag, pairs):
        if tag == "canvas":
            self.has_canvas = True
        a = dict(pairs)
        if self.fragment:
            require(tag not in "html head body header footer nav main article h1 style link base".split(
            ), f"Unexpected <{tag}> in fragment")
        if "id" in a:
            require(a["id"] and a["id"] not in self.ids,
                    f'Duplicate or empty HTML id {a["id"]}')
            self.ids.add(a["id"])
        for key in ("href", "src", "poster"):
            if key in a:
                self.links.append(a[key])
        if tag in self.void_tags:
            return
        classes = (a.get("class") or "").split()
        if "callout" in classes or (self.callouts and self.callouts[-1] == tag):
            self.callouts.append(tag)
        if tag in ("h2", "h3", "h4", "h5", "h6"):
            self.in_heading = True
        if (tag in self.excluded_tags or self.excluded_classes.intersection(classes)
                or a.get("id") == "references" or (tag == "b" and self.callouts)
                or (self.skip and self.skip[-1] == tag)):
            self.skip.append(tag)

    def handle_endtag(self, tag):
        if tag in ("h2", "h3", "h4", "h5", "h6"):
            self.in_heading = False
        if self.callouts and self.callouts[-1] == tag:
            self.callouts.pop()
        if self.skip and self.skip[-1] == tag:
            self.skip.pop()

    def handle_data(self, data):
        if not self.skip:
            (self.headings if self.in_heading else self.prose).append(data)
            if not self.in_heading:
                self.words += len(data.split())


def wrap_references(source):
    return re.sub(r'<h[23][^>]*>References</h[23]>\s*(<ol[^>]*>.*?</ol>)',
                  r'<details class="fold references" id="references"><summary>References</summary>\1</details>', source, flags=re.S | re.I)


class ScriptBodies(HTMLParser):
    """Keep script text out of the heading and reference substitutions."""

    def __init__(self, source):
        super().__init__()
        self.lines = [0] + [m.end() for m in re.finditer("\n", source)]
        self.parts, self.scripts, self.cursor = [], [], 0
        self.source = source
        self.feed(source)
        self.close()
        require(self.cdata_elem is None,
                "Unclosed script or style in fragment")
        self.parts.append(source[self.cursor:])

    def handle_data(self, data):
        if self.cdata_elem == "script":
            line, column = self.getpos()
            start = self.lines[line - 1] + column
            self.parts.append(self.source[self.cursor:start])
            self.scripts.append(data)
            self.cursor = start + len(data)


def strip_h1(body, label=None):
    pattern = re.compile(r"<h1\b[^>]*>.*?</h1\s*>", re.I | re.S)
    matches = list(pattern.finditer(body))
    if not matches:
        return body
    if label is not None:
        where = f"{label}: " if label else ""
        for match in matches:
            text = " ".join(
                unescape(re.sub(r"<[^>]+>", " ", match.group(0))).split())
            print(f"{where}discarded <h1> from fragment: {
                  text}", file=sys.stderr)
    return pattern.sub("", body)


def article_markup(source, label=None):
    require("\0" not in source, "Unexpected null character in fragment")
    parsed = ScriptBodies(source)
    body = strip_h1("\0".join(parsed.parts), label)
    return wrap_references(body), parsed.scripts


def prepare(source, label=""):
    body, scripts = article_markup(source, label)
    info = Inspect(body, True)
    tree, stack = [], []

    def heading(m):
        level, attrs, content = m.groups()
        label = unescape(re.sub("<[^>]+>", "", content)).strip()
        found = re.search(r"""(?:^|\s)id\s*=\s*["']([^"']+)["']""", attrs)
        if found:
            key = found[1]
        else:
            base = re.sub(r"[^\w-]+", "-", label.lower()
                          ).strip("-") or "section"
            key, n = base, 1
            while key in info.ids:
                n += 1
                key = f"{base}-{n}"
            info.ids.add(key)
            attrs += f' id="{key}"'
        while stack and stack[-1][0] >= level:
            stack.pop()
        node = (level, escape(key), escape(label), [])
        (stack[-1][3] if stack else tree).append(node)
        stack.append(node)
        return f"<h{level}{attrs}>{content}</h{level}>"

    body = re.sub(r"<h([2-6])\b([^>]*)>(.*?)</h\1>", heading, body, flags=re.S)
    if "references" in info.ids:
        tree.append(("2", "references", "References", []))

    def links(nodes):
        result = []
        for _, key, label, children in nodes:
            a = f'<a href="#{key}">{label}</a>'
            if children:
                a = (f'<div class="branch"><button type="button" hidden aria-label="Toggle subsections of {label}" aria-expanded="true"></button>'
                     f'{a}<div class="branch-body"><div class="branches">{links(children)}</div></div></div>')
            result.append(
                f'<div class="toc-row"><span class="toc-stem" aria-hidden="true"></span>{a}</div>')
        return "".join(result)

    contents = iter(scripts)
    body = re.sub("\0", lambda _: next(contents), body)
    return body, links(tree), info.words, info.has_canvas


EXTERNAL_LINK = re.compile(
    r"<!--.*?-->|<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>|<a\b[^>]*>",
    re.I | re.S)
HREF = re.compile(
    r"""\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))""", re.I)
TARGET = re.compile(
    r"""\btarget\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""", re.I)
REL = re.compile(
    r"""\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", re.I)


def external_link_attrs(markup, site_url):
    own = urlsplit(site_url).netloc.lower()

    def replace(match):
        tag = match.group(0)
        if not tag.lower().startswith("<a"):
            return tag
        href = HREF.search(tag)
        if not href:
            return tag
        value = unescape(
            next(group for group in href.groups() if group is not None))
        parts = urlsplit(value)
        if value.startswith("//"):
            host = parts.netloc.lower()
        elif parts.scheme.lower() in ("http", "https"):
            host = parts.netloc.lower()
        else:
            return tag
        if not host or host == own:
            return tag
        if TARGET.search(tag):
            tag = TARGET.sub('target="_blank"', tag, count=1)
        else:
            tag = tag[:-1] + ' target="_blank">'
        rel = REL.search(tag)
        if rel:
            tokens = unescape(next(group for group in rel.groups()
                                   if group is not None)).split()
            for token in ("noopener", "noreferrer"):
                if token not in tokens:
                    tokens.append(token)
            tag = tag[:rel.start()] + 'rel="' + " ".join(tokens) + \
                '"' + tag[rel.end():]
        else:
            tag = tag[:-1] + ' rel="noopener noreferrer">'
        return tag
    return EXTERNAL_LINK.sub(replace, markup)


def structured_data(site, kind, heading, desc, canonical, post):
    author = {"@type": "Person", "name": site["author"],
              "url": site["url"] + "about.html", "sameAs": site["github"]}
    data = {"@context": "https://schema.org", "url": canonical,
            "description": desc, "inLanguage": site["language"]}
    if post:
        data.update({"@type": "BlogPosting", "headline": heading, "author": author,
                     "mainEntityOfPage": canonical, "datePublished": post["published"],
                     "keywords": post["tags"]})
        if "updated" in post:
            data["dateModified"] = post["updated"]
    elif kind == "about-page":
        data.update({"@type": "ProfilePage", "name": heading, "mainEntity": author})
    else:
        data.update({"@type": "WebSite", "name": site["title"], "author": author})
    # Prevent article text from closing the script element.
    payload = json.dumps(data, ensure_ascii=False).replace("<", r"\u003c")
    return f'<script type="application/ld+json">{payload}</script>'


def render(site, kind, heading, desc, content, path="", extra="", listed=True, post=None):
    root = "../" * len(Path(path).parts)
    canonical = site["url"] + (path + "/" if path else "about.html" if kind == "about-page" else "")
    values = {k: escape(str(v)) for k, v in site.items()}
    values.update(root=root, home=root+"index.html", heading=escape(heading), desc=escape(desc),
                  canonical=escape(canonical), og_type="article" if post else "website",
                  structured_data=structured_data(site, kind, heading, desc, canonical, post) if listed else "",
                  robots="" if listed else '<meta name="robots" content="noindex">', kind=kind,
                  content=content, extra=extra)
    for piece in ("header", "footer"):
        values[piece] = template(f"templates/{piece}.html", **values)
    return external_link_attrs(template("templates/base.html", **values), site["url"])


def copy(src, dest):
    src = Path(src)
    require(not src.is_symlink() and src.resolve(
    ).is_relative_to(ROOT), f"Unsafe asset {src}")
    if src.is_dir():
        for f in sorted(src.iterdir()):
            if not f.name.startswith("."):
                copy(f, dest / f.name)
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)


def post_page(site, p, out, standalone):
    path = Path(p["path"])
    dest = out / path
    root = "../" * len(path.parts)
    body, toc, words, has_canvas = prepare(
        read(path / "article.html"), p["path"])
    extra = ""
    if has_canvas or "canvas" in p.get("requires", []):
        extra += f'<script defer src="{root}canvas.js"></script>'
    for name in ("article.css", "article.js", "assets"):
        if (path / name).exists():
            copy(path / name, dest / name)
            if name.endswith(".css"):
                extra += '<link rel="stylesheet" href="article.css">'
            elif name.endswith(".js"):
                extra += '<script defer src="article.js"></script>'
    nav = ""
    if p["listed"]:
        order = p.get("siblings", standalone)
        k = next(i for i, q in enumerate(order) if q is p)
        for offset, rel in ((-1, "prev"), (1, "next")):
            if 0 <= k+offset < len(order):
                q = order[k+offset]
                label = escape(q["title"])
                direction = "Previous" if offset < 0 else "Next"
                nav += (f'<a rel="{rel}" href="{root}{q["path"]}/index.html">'
                        f'<small>{direction}</small><span>{label}</span></a>')
    issue = ("https://github.com/" + site["repository"] + "/issues/new?title=" + quote("Correction · "+p["title"])
             + "&body=" + quote(site["url"] + p["path"] + "/"))
    series = ""
    if "siblings" in p:
        links = ""
        for i, q in enumerate(p["siblings"], 1):
            current = ' aria-current="page"' if q is p else ''
            marker = ' <span class="current-label" aria-hidden="true">(current)</span>' if q is p else ''
            links += (f'<a href="{root}{q["path"]}/index.html"{current}>{ordinal(i)}'
                      f'<span>{escape(q["title"])}{marker}</span></a>')
        series = (f'<nav class="tree series-nav" aria-label="Series"><details open>'
                  f'<summary>{escape(p["series_title"])}</summary><div class="branches">{links}</div></details></nav>')
    notice = p.get("notice", "")
    notice_text = p.get("noticeText", "")
    if p.get("status") == "ongoing" and not notice:
        notice = "WIP"
        notice_text = notice_text or "This article is still being written."
    require(notice in ("", "Outdated", "WIP", "Archived"),
            "Invalid article notice")
    if notice:
        notice = f'<div class="callout warning status"><b>{
            notice}</b>{escape(notice_text)}</div>'
    comments = ""
    giscus = site.get("giscus", {})
    if p["listed"] and giscus.get("repoId") and giscus.get("categoryId"):
        comments = template("templates/comments.html", repo=escape(site["repository"]),
                            repo_id=escape(giscus["repoId"]), category=escape(text(giscus, "category")),
                            category_id=escape(giscus["categoryId"]), term=escape(p["id"]))
    content = template("templates/post.html", comments=comments, notice=notice, series=series, heading=escape(p["title"]), desc=escape(p["excerpt"]),
                       author=escape(site["author"]), stamp=stamp(p["published"]), mins=max(1, math.ceil(words/site["readingWpm"])),
                       edit=" · Updated " +
                       stamp(p["updated"]) if p.get("updated") else "",
                       body=body, outline=template("templates/outline.html", toc=toc), nav=nav, issue=escape(issue))
    write(dest / "index.html", render(site, "article",
          p["title"], p["excerpt"], content, str(path), extra, p["listed"], post=p))


def feeds(site, posts, out):
    rss = ET.Element("rss", version="2.0")
    channel = ET.SubElement(rss, "channel")
    for key in ("title", "description", "language"):
        ET.SubElement(channel, key).text = site[key]
    ET.SubElement(channel, "link").text = site["url"]
    urls = ET.Element(
        "urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for suffix in ("", "about.html"):
        ET.SubElement(ET.SubElement(urls, "url"),
                      "loc").text = site["url"] + suffix
    for p in posts:
        if not p["listed"]:
            continue
        href = site["url"] + p["path"] + "/"
        node = ET.SubElement(urls, "url")
        ET.SubElement(node, "loc").text = href
        ET.SubElement(node, "lastmod").text = p.get("updated", p["published"])
        item = ET.SubElement(channel, "item")
        dt = date.fromisoformat(p["published"])
        for key, value in dict(title=p["title"], description=p["excerpt"], link=href, guid=href,
                               pubDate=formatdate(calendar.timegm(dt.timetuple()), usegmt=True)).items():
            ET.SubElement(item, key).text = value
    for name, root in (("rss.xml", rss), ("sitemap.xml", urls)):
        ET.ElementTree(root).write(
            out/name, encoding="utf-8", xml_declaration=True)
        ET.parse(out/name)


def validate(out):
    pages = {f: Inspect(read(f)) for f in out.rglob("*.html")}
    for page, info in pages.items():
        for ref in info.links:
            u = urlsplit(ref)
            if u.scheme or u.netloc:
                continue
            dest = (page.parent / unquote(u.path)
                    ).resolve() if u.path else page
            if dest.is_dir():
                dest /= "index.html"
            require(dest.is_relative_to(out) and dest.is_file(),
                    f"{page.name}: missing {ref}")
            if u.fragment and dest in pages:
                require(unquote(u.fragment) in pages[dest].ids, f"{
                        page.name}: broken reference {ref}")


def generate(out, target=False):
    site, items, posts = load()
    site["year"] = max((p.get("updated", p["published"])[:4]
                       for p in posts if p["listed"]), default="")
    for name in ("theme.css", "style.css", "main.js", "canvas.js", "assets"):
        copy(name, out/name)
    if target:
        copy("reference", out)
        sheet = out/"design_sheet.html"
        write(sheet, read(sheet).replace('href="../',
              'href="').replace('src="../', 'src="'))
        shell = render(site, "article", "Article preview", site["description"],
                       '<main class="reading"><article class="post"><!-- ARTICLE --></article>' +
                       template("templates/outline.html", toc=""),
                       extra='<script defer src="canvas.js"></script>', listed=False)
        write(out/"preview.html", shell.replace('href="index.html#writings"', 'href="#"').replace('href="index.html"',
              'href="#"').replace('href="about.html"', 'href="#"').replace('href="rss.xml"', 'href="#"'))
        contract = json.loads(read(out/"design.json"))
        require(contract["schemaVersion"] == 1 and contract["mode"]
                == "hosted", "Invalid Hosted mode or schema version")
        require(contract["output"]["format"] == "html-fragment" and contract["output"]
                ["required"] == ["article.html"], "Invalid Hosted output")
        require(shell.count(contract["preview"]["slot"])
                == 1, "Expected one preview slot")
        require(set(contract["provides"]["javascript"]) == {
                "Blog.createCanvas", "Blog.tokens", "Blog.table_of_contents"}, "Snapshot API mismatch")
        for resource in (contract["provides"]["styles"] + contract["provides"].get("resources", [])
                         + contract["preview"]["scripts"] + [contract["preview"]["shell"],
                                                            contract["documentation"], contract["visual"]]):
            require((out/resource).is_file(),
                    "Missing snapshot resource "+resource)
    else:
        for name in ("landscape.js", "codes", ".nojekyll"):
            if Path(name).exists():
                copy(name, out/name)
        values = dict(author=escape(site["author"]), location=escape(
            site["location"]), github=escape(site["github"]))
        home = template("index.html", latest=latest_writing(posts),
                        rows="\n".join(listing(items)), **values)
        write(out/"index.html", render(site, "home", site.get("homeTitle", "Writings"),
              site.get("homeDescription", site["description"]),
              home, extra='<script defer src="landscape.js"></script>'))
        write(out/"about.html", render(site, "about-page", "About " + site["author"],
              site.get("aboutDescription", site["description"]), template("about.html", **values)))
        singles = [p for p in reversed(
            posts) if p["listed"] and "siblings" not in p]
        for post in posts:
            try:
                post_page(site, post, out, singles)
            except (ValueError, OSError) as err:
                raise ValueError(f"{post['path']}: {err}") from err
        feeds(site, posts, out)
    validate(out)


def main():
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    for name in ("check", "target", "serve"):
        modes.add_argument("--"+name, action="store_true")
    modes.add_argument("--contract", action="store_true",
                       help="Build contract/ for copying into a workflow project’s input/ directory")
    args = parser.parse_args()
    dest = ROOT / ("contract" if args.contract else "target" if args.target else "dist")
    with tempfile.TemporaryDirectory(dir=None if args.check else ROOT) as tmp:
        stage = Path(tmp).resolve()
        if args.check:
            for name in ("site", "snapshot"):
                generate(stage/name, name == "snapshot")
            print("Site and snapshot validated")
            return
        generate(stage/"publish", args.target or args.contract)
        if dest.exists():
            dest.rename(stage/"previous")
        try:
            (stage/"publish").rename(dest)
        except OSError:
            if (stage/"previous").exists():
                (stage/"previous").rename(dest)
            raise
    print("Built", dest.name)
    if args.serve:
        handler = partial(SimpleHTTPRequestHandler, directory=str(dest))
        with ThreadingHTTPServer(("127.0.0.1", 8000), handler) as server:
            print("http://127.0.0.1:8000/", flush=True)
            server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, AttributeError, OSError) as err:
        raise SystemExit(f"Build failed: {err}") from err

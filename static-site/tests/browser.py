"""Optional browser checks. Run after build.py and build.py --target."""
from base64 import b64encode
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copytree
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    page = browser.new_page()
    page.set_default_timeout(3000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    navbar_bounds = {}
    for file in [dist/"index.html", dist/"about.html", *dist.glob("posts/*/index.html"),
                 root/"reference/design_sheet.html",root/"target/design_sheet.html"]:
        page.goto(file.as_uri())
        for w in [320,390,768,1280,1920]:
            page.set_viewport_size({"width":w, "height":900})
            if dist in file.parents:
                page.evaluate("document.fonts.ready")
                bounds = page.evaluate("""() => ['.site-head', '.wordmark', '#theme'].map(selector => {
                    const {x, y, width, height} = document.querySelector(selector).getBoundingClientRect();
                    return [x, y, width, height];
                })""")
                assert bounds == navbar_bounds.setdefault(w, bounds), (file, w, bounds)
            for _ in range(2):
                page.click("#theme")
                assert page.evaluate("document.documentElement.scrollWidth") == w, (file,w)
    print("Responsive checks passed")
    page.evaluate("""Object.defineProperty(navigator, 'clipboard', {
      value: {writeText: async value => {window.copied=value}}
    })""")
    page.click("#terminal .code:last-child .copy")
    assert "-    sleep(5);\n+    sleep(1);" in page.evaluate("window.copied")
    page.click("#highlight .copy")
    assert page.evaluate("window.copied") == "return 0;"
    page.goto((dist/"index.html").as_uri())
    page.click(".demo-switcher button")
    assert "Waves" in page.inner_text(".demo-switcher")
    page.click("#tag-toggle")
    page.fill("#tag-panel input[type=search]", "Linux")
    page.check("#tag-panel label:visible input")
    page.fill("#tag-panel input[type=search]", "Unicode")
    page.check("#tag-panel label:visible input")
    page.keyboard.press("Escape")
    assert page.inner_text("#tag-toggle") == "Tags · 2"
    page.fill("#filters>label input","count")
    page.wait_for_timeout(300)
    assert "count" in page.inner_text(".entry:visible mark").lower()
    assert page.locator(".entry:visible").count()==1
    page.click(".entry:visible .title")
    page.set_viewport_size({"width":1280, "height":720})
    # The current marker must stay in the text column even on a non-final row.
    page.goto((dist/"posts/headers/index.html").as_uri())
    for width in [1280, 390]:
        page.set_viewport_size({"width":width, "height":800})
        page.locator(".series-nav details").evaluate("d=>d.open=true")
        page.locator(".outline details").evaluate("d=>d.open=true")
        page.click(".outline .branch button")
        page.wait_for_timeout(300)
        assert page.locator(".current-label").evaluate("""label=>{
          const link=label.closest('a'), rect=label.getBoundingClientRect();
          return getComputedStyle(label).position==='static' && rect.width>rect.height &&
            rect.left>=link.lastElementChild.getBoundingClientRect().left &&
            getComputedStyle(link,'::after').content==='""';
        }""")
        assert page.locator(".outline .branch").evaluate("""branch=>{
          const b=branch.querySelector('button');
          const elbow=branch.querySelector('.toc-stem').getBoundingClientRect().left;
          return Math.abs(elbow-b.getBoundingClientRect().left-b.offsetWidth/2)<1;
        }""")
        # Check painted pixels down the parent spine and the child's elbow.
        for selector in [".outline .tree > .toc-row:first-child > .toc-stem", ".outline .branches .toc-stem"]:
            png = page.locator(selector).screenshot(animations="disabled")
            assert page.evaluate("""async data=>{
              const image=new Image();
              image.src='data:image/png;base64,'+data;
              await image.decode();
              const canvas=document.createElement('canvas');
              canvas.width=image.width;canvas.height=image.height;
              const ctx=canvas.getContext('2d');
              ctx.drawImage(image,0,0);
              const pixel=(x,y)=>ctx.getImageData(x,y,1,1).data;
              const bg=pixel(5,2);
              for(let y=1;y<image.height-1;y++){
                if(Math.abs(pixel(0,y)[0]-bg[0])<20)return false;
              }
              return image.height>=18;
            }""", b64encode(png).decode())
        page.click(".outline .branch button")
    page.set_viewport_size({"width":1280, "height":720})
    page.goto((dist/"posts/counter/index.html").as_uri())
    branch = page.locator(".outline .branch button").first
    child = page.locator('.outline a[href="#update"]')
    assert branch.get_attribute("aria-expanded") == "false"
    branch.click()
    child.click()
    page.wait_for_timeout(600)
    assert child.get_attribute("aria-current") == "location"
    branch.click()
    page.wait_for_timeout(250)
    assert not child.is_visible()
    assert page.locator('.outline a[href="#attach"]').get_attribute("aria-current") == "location"
    branch.click()
    assert child.get_attribute("aria-current") == "location"
    page.click('.outline a[href="#rate"]')
    page.wait_for_timeout(600)
    assert branch.get_attribute("aria-expanded") == "false"
    assert page.locator(".outline [aria-current]").get_attribute("href") == "#rate"
    page.set_viewport_size({"width":390, "height":800})
    page.wait_for_function("!document.querySelector('.outline details').open")
    page.click(".outline summary")
    branch.click()
    child.click()
    page.wait_for_timeout(600)
    assert not page.locator(".outline details").evaluate("d=>d.open")
    assert child.get_attribute("aria-current") == "location"
    assert page.locator(".reading-tools progress").is_visible()
    page.emulate_media(reduced_motion="reduce")
    page.click(".outline summary")
    branch.click()
    assert not child.is_visible()
    page.emulate_media(reduced_motion="no-preference")
    page.set_viewport_size({"width":1280, "height":720})
    page.click('a[href="#source-one"]')
    assert page.locator("#references").evaluate("d=>d.open")
    # Vim movement, local search, link hints and help.
    page.goto((dist/"posts/counter/index.html").as_uri())
    page.evaluate("scrollTo(0,0)")
    page.keyboard.press("j")
    assert page.evaluate("scrollY") > 0
    page.keyboard.press("G")
    assert page.evaluate("scrollY") > 100
    page.keyboard.press("g")
    page.keyboard.press("g")
    assert page.evaluate("scrollY") == 0
    page.keyboard.press("/")
    assert page.locator(".find-bar").is_visible()
    assert page.evaluate("document.activeElement===document.querySelector('.find-bar input')")
    page.keyboard.type("counter")
    assert page.locator(".find-count").inner_text() != "0/0"
    assert page.evaluate("CSS.highlights.has('find-match')")
    page.keyboard.press("Escape")
    assert not page.locator(".find-bar").is_visible()
    page.evaluate("scrollTo({top:0,behavior:'instant'})")
    page.keyboard.press("f")
    assert page.locator(".link-hints").is_visible()
    assert page.locator(".link-hint").count() > 0
    theme_label = page.locator('.link-hint[data-target="theme"]').inner_text()
    theme_before = page.evaluate("document.documentElement.dataset.theme")
    page.keyboard.type(theme_label)
    assert page.evaluate("document.documentElement.dataset.theme") != theme_before
    assert page.locator(".link-hints").count() == 0
    page.keyboard.press("Shift+/")
    assert page.locator(".keys-help").evaluate("d=>d.open")
    page.keyboard.press("Escape")
    assert not page.locator(".keys-help").evaluate("d=>d.open")
    # The outline uses the same movement keys without hijacking page scroll.
    page.goto((dist/"posts/counter/index.html").as_uri())
    attach = page.locator('.outline a[href="#attach"]')
    attach.focus()
    page.keyboard.press("l")
    assert branch.get_attribute("aria-expanded") == "true"
    page.wait_for_function("document.activeElement.hash==='#update'")
    page.keyboard.press("h")
    assert branch.get_attribute("aria-expanded") == "false"
    assert page.evaluate("document.activeElement.hash") == "#attach"
    page.keyboard.press("j")
    assert page.evaluate("document.activeElement.hash") == "#rate"
    page.keyboard.press("G")
    assert page.evaluate("document.activeElement.hash") == "#references"
    page.keyboard.press("g")
    page.keyboard.press("g")
    assert page.evaluate("document.activeElement.hash") == "#attach"
    page.goto((dist/"index.html").as_uri())
    page.keyboard.press("/")
    assert page.evaluate("document.activeElement===document.querySelector('#filters input')")
    with TemporaryDirectory() as tmp:
        target = Path(tmp)/"example"
        copytree(root/"target",target)
        src=root/"posts/unicode"
        shell=(target/"preview.html").read_text()
        shell=shell.replace("<!-- ARTICLE -->",(src/"article.html").read_text())
        shell=shell.replace("</head>",'<link rel="stylesheet" href="article.css"><script defer src="article.js"></script></head>')
        for file in ["article.js","article.css"]:
            (target/file).write_bytes((src/file).read_bytes())
        (target/"test.html").write_text(shell)
        page.goto((target/"test.html").as_uri())
        assert page.evaluate("""()=>{
          const heading=document.createElement('h3');
          heading.textContent='Dynamic example';
          document.querySelector('#prefix').after(heading);
          const nav=table_of_contents();
          nav.querySelector('.branch button').click();
          return Blog.table_of_contents()===nav &&
            nav.querySelectorAll('a[href="#dynamic-example"]').length===1 &&
            nav.querySelector('.branch button').getAttribute('aria-expanded')==='true' &&
            heading.querySelectorAll('.anchor').length===1 &&
            document.querySelectorAll('.outline').length===1;
        }""")
        page.click('[data-step="1"]')
        assert "Prefixes" in page.inner_text("output")
        assert page.evaluate("getComputedStyle(document.querySelector('#bits')).backgroundColor!=='rgba(0, 0, 0, 0)'")
        page.wait_for_timeout(500)
        assert page.evaluate("document.querySelector('#bits').getContext('2d').getImageData(0,0,500,270).data.some(v=>v)")
    print("Hosted insertion and diagram passed")
    page.goto((dist/"posts/unicode/index.html").as_uri())
    page.evaluate("""()=>{
      document.body.innerHTML='<canvas style="width:360px"></canvas>';
      window.calls=0;window.frames=0;const native=requestAnimationFrame;
      window.requestAnimationFrame=fn=>{frames++;return native(fn)};
      window.make=(mode)=>{window.d=Blog.createCanvas('canvas',{mode,steps:mode==='stepped'?3:1,
        duration:120,draw(ctx,state){window.s=state;calls++}})};
      make('static')
    }""")
    page.wait_for_function("window.calls>0")
    assert page.evaluate("""() => {
      const canvas = document.querySelector('canvas');
      return s.dpr === Math.max(2, devicePixelRatio) &&
        canvas.width === Math.round(canvas.clientWidth * s.dpr) &&
        canvas.height === Math.round(canvas.clientHeight * s.dpr);
    }""")
    def idle():
        page.wait_for_timeout(250)
        n=page.evaluate("[calls,frames]")
        page.wait_for_timeout(180)
        assert page.evaluate("[calls,frames]")==n
    idle()
    page.evaluate("d.destroy();make('stepped');d.next()")
    page.wait_for_timeout(55)
    page.evaluate("d.previous()")
    idle()
    assert page.evaluate("s.previousStep===1&&s.step===0&&s.transitionProgress===1&&s.direction===-1")
    page.evaluate("d.goTo(2);d.restart();d.redraw()")
    idle()
    assert page.evaluate("s.step===0")
    page.evaluate("d.destroy();make('continuous')")
    idle()
    page.evaluate("d.play()")
    page.wait_for_timeout(120)
    before=page.evaluate("calls")
    page.wait_for_timeout(150)
    assert page.evaluate("calls")>before
    page.evaluate("d.pause()")
    idle()
    page.evaluate("d.play();d.destroy()")
    idle()
    page.emulate_media(reduced_motion="reduce")
    page.evaluate("make('continuous')")
    idle()
    print("Canvas lifecycle passed")
    plain=browser.new_page(java_script_enabled=False,viewport={"width":390,"height":800})
    plain.goto((dist/"index.html").as_uri())
    plain.click("#series summary")
    plain.click('a[href="posts/counter/index.html"]')
    assert plain.locator("article h1").is_visible()
    assert plain.locator(".outline nav a").first.is_visible()
    plain.click("#references summary")
    assert plain.locator(".refs").is_visible()
    assert not errors,errors
    print("No-JS reading passed")

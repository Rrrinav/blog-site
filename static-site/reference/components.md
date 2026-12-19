# Carbon Espresso · Hosted 1.0

Write article.html as trusted HTML inside an existing article element. Start with prose. Use h2–h4 and unique lowercase IDs. The shell supplies h1, byline, reading time, navigation, outline, theme, layout and copy behavior. Never include shared libraries, shell elements, global styles or review data. Use relative assets/ URLs. Optional article.css loads last. Scope it to a unique component ID. Optional article.js runs deferred after shared scripts. Wrap it in a function to isolate globals.

## Table of contents

The host renders the outline on load in articles and in the preview. After adding, removing or renaming headings in article.js, call `table_of_contents()` or `Blog.table_of_contents()`. Both refresh the same navigation element and return it.

```js
const heading = document.createElement("h3");
heading.textContent = "Packet boundaries";
document.querySelector(".post").append(heading);
Blog.table_of_contents();
```

The renderer reads h2 through h6 in document order and includes References. It preserves existing IDs and assigns unique IDs to new headings. Use stable IDs for permanent links. Static headings also appear in the published outline without JavaScript.

## Markup

```html
<p>Use <code>data_end</code> to check the boundary <a href="#r1">[1]</a>.</p>
<blockquote>A short quotation.</blockquote>
<div class="callout note"><b>Note</b>Keep the label short.</div>
<div class="code">
  <div class="bar"><span>main.c</span><span>C</span><button class="copy">Copy</button></div>
  <pre tabindex="0"><code><span class="kw">return</span> <span class="num">0</span>;</code></pre>
</div>
<div class="scroll"><table><caption>Table 1 · Units</caption>
<thead><tr><th scope="col">Name</th><th class="numeric" scope="col">Bytes</th></tr></thead>
<tbody><tr><td>Octet</td><td class="numeric">1</td></tr></tbody></table></div>
<details class="fold"><summary>Optional depth</summary><div>Details.</div></details>
<details id="references" class="fold references"><summary>References</summary>
<ol class="refs"><li id="r1"><a href="https://docs.kernel.org/bpf/">BPF documentation</a></li></ol></details>
```

Callout modifiers are note, info, success, warning and error. Syntax spans are kw, type, str, num, fn and comment. Escape code. Use .code.wrap only when necessary. Mark a shell command with .command inside code to exclude the prompt from copying. Use figure with img.screenshot or img.illustration and figcaption. All content shares the 1008px measure.

## Shared treatments

Use `var(--ink)`, `var(--accent)`, `var(--gold)`, `var(--surface)` and `var(--border)` in custom diagrams. The shared fonts are `--font-body`, `--font-head` and `--font-code`. Leave figure numbers out of captions. The host numbers captioned figures automatically.

Inside a code block, use `.linehi` for a highlighted line or `.add` and `.del` for signed diff lines. Place `<span class="annotation"><b>Note</b> Explanation</span>` directly after the line. Copy excludes annotations, `.prompt` and `[data-no-copy]`. For terminal transcripts, wrap each command in `.command`.

```html
<figure>
  <div class="nodes">
    <span class="node">Packet</span><span class="arrow">→</span>
    <span class="node active">Hook</span>
  </div>
  <figcaption>The packet reaches the hook.</figcaption>
</figure>
<ul class="file-tree"><li>src<ul><li>main.c</li></ul></li></ul>
<p>Read the counter.<sup><a class="footnote" href="#fn1">1</a></sup></p>
<ol class="endnotes"><li id="fn1">Counters start at zero.</li></ol>
```

Footnote links open text previews when popovers are available. Keep the numbered endnotes available for readers without scripting.

Use `.ghost` on a borderless control and `aria-pressed` for a persistent toggle. The type scale is available through `--title-size`, `--section-size`, `--subsection-size`, `--minor-size`, `--prose-size`, `--meta-size` and `--code-size`.

## Canvas

Stepped diagrams use the 220 ms theme duration by default. To show a separate explanation, include a `.step-text` element before the controls and pass a `descriptions` array alongside `labels`. Continuous diagrams start paused. Connect playback to a reader action.

The builder loads `canvas.js` automatically for articles containing `<canvas>`. Use `"requires": ["canvas"]` if JavaScript creates all canvases dynamically. Include useful prose or fallback text. Use one canvas per .canvas container. Keep control order and names.

```html
<div class="canvas"><canvas id="demo" aria-label="A point moves right">A point moves right.</canvas>
<div class="canvas-buttons"><output aria-live="polite"></output><div class="cluster">
<button data-step="0">Restart</button><button data-step="-1">Previous</button>
<button data-step="1">Next</button></div></div></div>
```

```js
const diagram = Blog.createCanvas("#demo", {
  mode: "stepped", steps: 2, labels: ["Start","End"], ratio: 3,
  draw(ctx, s) {
    const x = s.previousStep + (s.step - s.previousStep) * s.transitionProgress;
    ctx.fillStyle = s.tokens("teal");
    ctx.fillRect(12 + x * (s.width - 40), s.height / 2 - 8, 16, 16);
  }
});
```

Pass a selector or canvas. Coordinates use CSS pixels. The host handles DPR, clearing, resizing, visibility, theme and controls. Blog.tokens() returns a getter for bg, surface, text, muted, border, teal, gold and semantic colors. Never prefix names with --.

State includes zero-based step, previousStep, totalSteps, direction (−1/0/1), transitionProgress (0–1), elapsed and deltaTime in active milliseconds, width, height, dpr, reducedMotion and tokens. An interruption starts from the last requested step. The controller provides next(), previous(), restart(), goTo(index), redraw(), play(), pause(), destroy(). Static draws on invalidation. Stepped draws during transitions. Continuous starts paused unless autoplay is explicitly enabled and reduced motion is off. Offer explicit play/pause for continuous demos. WebGL and custom renderers may bypass the helper.

## Snapshot

Use the generated target/ folder. Insert the fragment at the slot declared in design.json. Append article.css in head and article.js after canvas.js with defer when present. Preserve relative paths. Preview files stay out of the export. The website builds its own metadata and TOC. No host API infers post metadata from the fragment.

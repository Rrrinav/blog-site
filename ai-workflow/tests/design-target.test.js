const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { layout } = require('../scripts/layout');
const { loadTarget, validateFragment } = require('../scripts/design-target');
const { snapshotRevision, revertRevision, readReviews } = require('../scripts/review-log');
const { withPreview, until } = require('../scripts/preview-browser');
const { verifyPreview } = require('../scripts/check-preview');

const workspace = join(__dirname, '..');
function setup(t, project = 'hosted') {
  const projects = mkdtempSync(join(tmpdir(), 'target-tests-'));
  t.after(() => rmSync(projects, { recursive: true, force: true }));
  cpSync(join(workspace, 'examples/hosted'), join(projects, 'hosted'), { recursive: true });
  mkdirSync(join(projects, 'plain/current'), { recursive: true });
  writeFileSync(join(projects, 'plain/current/blog.md'), '# Plain\n\nText\n');
  const options = { project, 'projects-dir': projects };
  const dirs = layout(options);
  function run(script, ...args) {
    return execFileSync(process.execPath, [join(workspace, 'scripts', script), '--projects-dir', projects,
      '--project', project, ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, BLOG_ARCHIVE_DIR: join(projects, 'archive') } }).trim();
  }
  return { dirs, options, run, build: (...args) => run('workflow.js', ...args) };
}

function addCard(path, target) {
  const note = { id: 'note', revision: 1, target, kind: 'text', source: target, reason: 'Clarify', proposal: 'Edit' };
  appendFileSync(path, `<details class="annotation" id="note" data-target="${target}"><summary>Suggestion</summary>
<script type="application/json" class="annotation-data">${JSON.stringify(note)}</script></details>`);
}

test('Hosted output, asset history, component freshness and site guard', async t => {
  const { dirs, run, build } = setup(t);
  rmSync(dirs.articleHtml);
  build('--build', '--block', 'signal', '--static-only');
  addCard(dirs.articleHtml, 'sending-a-signal');
  build('--build', '--block', 'signal', '--static-only');
  build('--build');
  const asset = join(dirs.dist, 'assets/images/pixel.png');
  mkdirSync(dirname(asset), { recursive: true });
  const bytes = Buffer.from([0, 255, 128]);
  writeFileSync(asset, bytes);
  await snapshotRevision(dirs);
  rmSync(asset);
  await revertRevision(1, dirs);
  const file = build('--finalize');
  assert.equal(build('--finalize'), file);
  const archive = readFileSync(join(dirs.projects, 'archive/hosted.md'), 'utf8');
  assert.match(archive, /Follow the signal/);
  assert.match(archive, /ai-program/);
  assert.equal(archive, readFileSync(dirs.article, 'utf8'));
  assert.deepEqual(readdirSync(dirname(file)).sort(), ['article.css', 'article.html', 'article.js', 'assets']);
  assert.deepEqual(readFileSync(join(dirname(file), 'assets/images/pixel.png')), bytes);
  const html = readFileSync(file, 'utf8');
  assert.match(html, /<figure id="signal"/);
  assert.doesNotMatch(html, /doctype|<article|<body|annotation|review|built-source|theme.css|canvas.js|<header|<footer/i);
  assert.throws(() => run('build-site.js', '--all', '--site-dir', dirs.projects + '-site'), /Hosted project/);
  const path = join(dirs.input, 'design.json');
  const spec = JSON.parse(readFileSync(path));
  appendFileSync(join(dirs.input, 'components.md'), '\n');
  build('--build');
  for (const change of [{ apiVersion: '2' }, { provides: { ...spec.provides, components: ['canvas'] } }]) {
    writeFileSync(path, JSON.stringify({ ...spec, ...change }));
    assert.throws(() => build('--finalize'), /Stale component signal/);
  }
});

test('one workspace can export a default Standalone page and a text-only Hosted post', t => {
  const { dirs, build } = setup(t, 'plain');
  build('--build');
  assert.match(readFileSync(build('--finalize'), 'utf8'), /^<!doctype html>/);
  cpSync(join(dirs.projects, 'hosted/input'), dirs.input, { recursive: true });
  writeFileSync(dirs.article, '# Plain\n\nText\n\n~~~js\ntrue\n~~~\n\n| A |\n|---|\n| B |\n');
  build('--build');
  const file = build('--finalize');
  assert.equal(readFileSync(join(dirs.projects, 'archive/plain.md'), 'utf8'), readFileSync(dirs.article, 'utf8'));
  assert.deepEqual(readdirSync(dirname(file)), ['article.html']);
  const html = readFileSync(file, 'utf8');
  assert.match(html, /<pre[^>]*><code/);
  assert.match(html, /<table/);
  assert.doesNotMatch(html, /min read|listing|copy|class="scroll"/);
});

test('hosted output.files rejects disallowed nonempty article assets', t => {
  const { dirs, build } = setup(t);
  const path = join(dirs.input, 'design.json');
  const spec = JSON.parse(readFileSync(path));
  writeFileSync(path, JSON.stringify({ ...spec, output: { ...spec.output, files: ['article.html'] } }));
  assert.throws(() => build('--finalize'), /does not allow article\.css/);
});

test('invalid contracts and page markup fail with context', t => {
  const { dirs } = setup(t);
  const path = join(dirs.input, 'design.json');
  const spec = JSON.parse(readFileSync(path));
  for (const [change, error] of [
    [{ schemaVersion: 2 }, /schemaVersion/], [{ mode: 'bad' }, /mode/],
    [{ output: { format: 'html-document' } }, /html-fragment/],
    [{ preview: '../secret' }, /Invalid local path/], [{ preview: 'missing.html' }, /missing.html/],
    [{ documentation: null }, /documentation/], [{ provides: { javascript: ['A'] } }, /scripts/],
    [{ output: { format: 'html-fragment', files: ['index.html'] } }, /article.html/],
  ]) {
    writeFileSync(path, JSON.stringify({ ...spec, ...change }));
    assert.throws(() => loadTarget(dirs), error);
  }
  for (const html of ['<body>', '<nav></nav>', '<style></style>', '<script src="host.js"></script>']) {
    assert.throws(() => validateFragment(html));
  }
});

test('Hosted contracts accept visual, required outputs, preview objects and resources', t => {
  const { dirs } = setup(t);
  const input = dirs.input;
  const spec = JSON.parse(readFileSync(join(input, 'design.json')));
  writeFileSync(join(input, 'design_sheet.html'), '<!-- visual reference -->\n');
  mkdirSync(join(input, 'assets/fonts'), { recursive: true });
  writeFileSync(join(input, 'assets/fonts/demo.woff2'), Buffer.from([0, 1, 2, 3]));
  writeFileSync(join(input, 'design.json'), JSON.stringify({
    ...spec,
    output: { ...spec.output, required: ['article.html'] },
    provides: {
      styles: spec.provides.styles,
      resources: ['assets/fonts/demo.woff2'],
      components: spec.provides.components,
      javascript: spec.provides.javascript,
    },
    preview: { shell: 'preview.html', slot: '<!-- ARTICLE -->', scripts: ['canvas.js'] },
    visual: 'design_sheet.html',
  }));
  writeFileSync(join(input, 'preview.html'), `<!doctype html>
<html lang="en">
<head>
  <link rel="stylesheet" href="theme.css">
  <script defer src="canvas.js"></script>
</head>
<body>
  <article class="post"><!-- ARTICLE --></article>
</body>
</html>
`);
  const target = loadTarget(dirs);
  assert.deepEqual(target.provides.scripts, ['canvas.js']);
  assert.equal(target.assets.has('assets/fonts/demo.woff2'), true);
  assert.match(target.shell, /<article class="post" id="post-content">/);
  assert.match(target.shell, /<link rel="stylesheet" href="\/target\/theme\.css">/);
  assert.match(target.shell, /<script defer src="\/target\/canvas\.js"><\/script>/);
});

for (const project of ['hosted', 'plain']) {
  test(`${project} browser review, selection and preview`, { skip: !process.env.BLOG_BROWSER_TESTS }, async t => {
    const { dirs, options, build } = setup(t, project);
    build('--build');
    addCard(dirs.articleHtml, project === 'plain' ? 'plain' : 'sending-a-signal');
    await verifyPreview(options);
    const decision = project === 'plain' ? 'reject' : 'accept';
    await withPreview(workspace, options, async (page, url) => {
      await page.command('Page.navigate', { url });
      await until(() => page.evaluate(() => !!document.querySelector('#note form')), 'Missing annotation controls');
      await page.evaluate(choice => {
        document.querySelector('#note').open = true;
        document.querySelector(`#note [value="${choice}"]`).click();
        document.querySelector('#select-element').click();
        document.querySelector('#post-content h1').click();
        const form = document.querySelector('#change-request form');
        form.elements.instructions.value = 'Check heading';
        form.requestSubmit();
      }, decision);
      await until(() => page.evaluate(() => document.querySelector('#note form').hidden &&
        !document.querySelector('#change-request').open), 'Review did not save');
      const records = [...(await readReviews(dirs)).values()];
      assert.ok(records.some(note => note.decision === decision));
      assert.ok(records.some(note => note.target?.tag === 'h1'));
    });
  });
}

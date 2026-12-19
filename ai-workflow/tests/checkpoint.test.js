const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { inspectCheckpoint, resetCheckpoint } = require('../scripts/checkpoint');
const { readReviews, saveDecision, saveRevision } = require('../scripts/review-log');

const note = {
  id: 'note', revision: 1, target: 'passage', kind: 'text',
  source: 'Hello', reason: 'Check the wording.', proposal: 'Use a clearer phrase.',
};

function dirsFor(workspace) {
  const root = join(workspace, 'projects', 'demo');
  const current = join(root, 'current');
  return {
    workspace,
    projects: join(workspace, 'projects'),
    root,
    input: join(root, 'input'),
    current,
    article: join(current, 'blog.md'),
    articleHtml: join(current, 'dist', 'article.html'),
    articleCss: join(current, 'dist', 'article.css'),
    articleJs: join(current, 'dist', 'article.js'),
    revisions: join(root, 'revisions'),
    cache: join(root, 'ai-cache'),
    finalized: join(root, 'finalized'),
    templates: join(workspace, 'templates'),
    public: join(workspace, 'public'),
  };
}

async function project(t, {
  markdown = '# Demo\n\nHello\n',
  html = '<h1 id="demo">Demo</h1>\n<p id="passage" data-review-source="Hello" data-built-source="keep">Hello</p>\n',
  includeCard = true,
} = {}) {
  const workspace = await mkdtemp(join(tmpdir(), 'blog-checkpoint-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const dirs = dirsFor(workspace);
  await mkdir(join(dirs.current, 'dist'), { recursive: true });
  const card = includeCard
    ? `<details class="annotation" id="note" data-target="passage"><script type="application/json" class="annotation-data">${JSON.stringify(note)}</script></details>`
    : '';
  await writeFile(dirs.article, markdown);
  await writeFile(dirs.articleHtml, html + card);
  return { dirs, markdown, html: html + card };
}

test('checkpoint inspection blocks undecided annotation cards', async t => {
  const { dirs } = await project(t);
  const inspection = await inspectCheckpoint(dirs);
  assert.equal(inspection.annotations.size, 1);
  assert.deepEqual(inspection.unresolved.map(item => item.key), ['note@1']);
  assert.match(inspection.unresolved[0].message, /no decision or request/);
  await assert.rejects(resetCheckpoint(dirs), /unresolved/);
});

test('checkpoint inspection blocks accepted reviews that are not applied', async t => {
  const { dirs } = await project(t);
  await saveDecision(note, 'accept', 'Looks good.', dirs);
  const inspection = await inspectCheckpoint(dirs);
  assert.ok(inspection.unresolved.some(item => /not applied/.test(item.message)));
  await assert.rejects(resetCheckpoint(dirs, inspection), /unresolved/);
});

test('checkpoint inspection blocks suggest feedback without a newer annotation', async t => {
  const { dirs } = await project(t);
  await saveDecision(note, 'suggest', 'Please make this clearer.', dirs);
  const inspection = await inspectCheckpoint(dirs);
  assert.ok(inspection.unresolved.some(item => /feedback without a newer annotation/.test(item.message)));
});

test('reset copies current into input, strips cards, and clears revisions and log', async t => {
  const { dirs, markdown } = await project(t);
  await saveDecision(note, 'accept', 'Looks good.', dirs);
  await saveRevision(['note@1'], await readReviews(dirs), dirs);
  const inspection = await inspectCheckpoint(dirs);
  assert.deepEqual(inspection.unresolved, []);
  assert.equal(inspection.revisions.length, 1);

  await resetCheckpoint(dirs, inspection);
  assert.equal(await readFile(join(dirs.input, 'blog.md'), 'utf8'), markdown);
  assert.equal(await readFile(dirs.article, 'utf8'), markdown);
  const html = await readFile(dirs.articleHtml, 'utf8');
  assert.doesNotMatch(html, /annotation-data|class="annotation"/);
  assert.match(html, /data-built-source="keep"/);
  await assert.rejects(readFile(join(dirs.cache, 'conversations.md')), { code: 'ENOENT' });
  await assert.rejects(readdir(dirs.revisions), { code: 'ENOENT' });
});

test('checkpoint requires a fresh rendered article', async t => {
  const markdown = [
    '# Demo', '', '~~~ai-instruction-html-begin fold', 'Fold this', '~~~', 'Body',
    '~~~ai-instruction-html-end', '~~~', '',
  ].join('\n');
  const html = '<h1 id="demo">Demo</h1>\n' +
    '<details id="fold" data-review-source="Fold this" data-built-source="stale">Old</details>\n';
  const { dirs } = await project(t, { markdown, html, includeCard: false });
  await assert.rejects(inspectCheckpoint(dirs), /Stale component fold/);
});

test('checkpoint refuses a revisions path that overlaps source files', async t => {
  const { dirs } = await project(t);
  dirs.revisions = dirs.current;
  await assert.rejects(inspectCheckpoint(dirs), /overlaps source path/);
});

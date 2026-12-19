const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { assertAllowed, assertWithin, evaluate, lineLoss } = require('../scripts/guard');

function makeWorkspace(t) {
  const workspace = mkdtempSync(join(tmpdir(), 'blog-guard-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const projects = join(workspace, 'projects');
  const root = join(projects, 'demo');
  const dirs = {
    workspace, projects, project: 'demo', root,
    input: join(root, 'input'),
    current: join(root, 'current'),
    dist: join(root, 'current', 'dist'),
    revisions: join(root, 'revisions'),
    cache: join(root, 'ai-cache'),
    finalized: join(root, 'finalized'),
  };
  for (const folder of [dirs.input, dirs.dist, dirs.revisions, dirs.cache, dirs.finalized]) {
    mkdirSync(folder, { recursive: true });
  }
  writeFileSync(join(dirs.input, 'blog.md'), '# Demo\n');
  writeFileSync(join(dirs.current, 'blog.md'), '# Demo\n');
  writeFileSync(join(dirs.dist, 'article.html'), Array.from({ length: 12 }, (_, i) => `<p>line ${i}</p>`).join('\n') + '\n');
  writeFileSync(join(dirs.revisions, '0001.json'), '{}\n');
  writeFileSync(join(dirs.cache, 'conversations.md'), 'log\n');
  return { workspace, dirs };
}

test('grouped guard blocks protected paths and broad roots until confirmed', t => {
  const { workspace, dirs } = makeWorkspace(t);
  const target = join(dirs.input, 'blog.md');
  const blocked = evaluate({ dirs, operation: 'replace', path: target });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reasons.join(' '), /input snapshot/);
  assert.equal(evaluate({ dirs, operation: 'replace', path: target, confirm: true }).ok, true);

  const deleteInput = evaluate({ dirs, operation: 'delete', path: target });
  assert.equal(deleteInput.ok, false);
  assert.match(deleteInput.reasons.join(' '), /Deletes/);
  assert.equal(evaluate({ dirs, operation: 'delete', path: target, confirm: true }).ok, true);

  assert.throws(() => assertAllowed({ dirs, operation: 'delete', path: workspace, confirm: true }), /Refusing/);
  assert.throws(() => assertAllowed({ dirs, operation: 'delete', path: dirs.root, confirm: true }), /Refusing/);
});

test('grouped guard protects revisions, review cache, finalized exports and other projects', t => {
  const { dirs } = makeWorkspace(t);
  for (const [path, pattern] of [
    [join(dirs.revisions, '0001.json'), /revisions/],
    [join(dirs.cache, 'conversations.md'), /ai-cache/],
    [join(dirs.finalized, 'id', 'article.html'), /finalized/],
    [join(dirs.workspace, 'projects', 'other', 'current', 'blog.md'), /another project/],
  ]) {
    const result = evaluate({ dirs, operation: 'replace', path, confirm: false });
    assert.equal(result.ok, false, path);
    assert.match(result.reasons.join(' '), pattern);
  }
  const allowed = join(dirs.input, 'design_sheet.html');
  assert.equal(evaluate({ dirs, operation: 'replace', path: allowed, allow: [allowed] }).ok, true);
  assert.equal(evaluate({ dirs, operation: 'replace', path: join(dirs.input, 'blog.md'), allow: [allowed] }).ok, false);
});

test('whole-file rewrites require confirmation when lines are dropped', t => {
  const { workspace: root, dirs } = makeWorkspace(t);
  const article = join(dirs.dist, 'article.html');
  const candidate = join(root, 'candidate.html');
  writeFileSync(candidate, '<p>line 0</p>\n');
  assert.ok(lineLoss('<p>a</p>\n<p>b</p>\n<p>c</p>\n<p>d</p>\n', '<p>a</p>\n').ratio >= 0.25);

  const lossy = evaluate({ dirs, operation: 'replace', path: article, candidate });
  assert.equal(lossy.ok, false);
  assert.match(lossy.reasons.join(' '), /removes 11 of 12/);
  assert.equal(evaluate({ dirs, operation: 'replace', path: article, candidate, confirm: true }).ok, true);

  const rewrite = evaluate({ dirs, operation: 'rewrite', path: article });
  assert.equal(rewrite.ok, false);
  assert.match(rewrite.reasons.join(' '), /Whole-file rewrite/);
  assert.equal(evaluate({ dirs, operation: 'rewrite', path: article, confirm: true }).ok, true);
});

test('guard CLI fails closed and succeeds with confirmation', t => {
  const { workspace: root, dirs } = makeWorkspace(t);
  const script = resolve(__dirname, '../scripts/guard.js');
  const run = args => spawnSync(process.execPath, [script, '--workspace', root, '--projects-dir', dirs.projects,
    '--project', 'demo', ...args], { encoding: 'utf8' });
  const target = join(dirs.input, 'blog.md');
  const blocked = run(['--operation', 'delete', '--path', target]);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /Guard blocked delete/);
  const confirmed = run(['--operation', 'delete', '--path', target, '--confirm']);
  assert.equal(confirmed.status, 0, confirmed.stderr);
  assert.match(confirmed.stdout, /PASS \(confirmed\) delete/);
  const denied = run(['--operation', 'delete', '--path', root, '--confirm']);
  assert.notEqual(denied.status, 0);
  assert.match(denied.stderr, /Refusing/);
});

test('assertWithin keeps writes inside their allowed roots', () => {
  const roots = ['/tmp/project/current', '/tmp/project/current/dist'];
  assert.equal(assertWithin({ path: '/tmp/project/current/dist/article.html', roots }), '/tmp/project/current/dist/article.html');
  assert.throws(() => assertWithin({ path: '/tmp/project/input/blog.md', roots, label: 'revert target' }), /refused revert target/);
});

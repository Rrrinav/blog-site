const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

const workflow = resolve(__dirname, '..', 'scripts', 'workflow.js');

function region(name) {
  return [
    `~~~ai-instruction-html-begin ${name}`,
    `Fold ${name}`,
    '~~~',
    `Content ${name}`,
    '~~~ai-instruction-html-end',
    '~~~',
  ].join('\n');
}

function wrapper(name, summary) {
  return `<details id="${name}" data-review-source="Fold ${name}" data-built-source="stale">` +
    `<summary>${summary}</summary><p>${name}</p></details>`;
}

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'blog-workflow-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const current = join(root, 'projects', 'demo', 'current');
  await mkdir(join(current, 'dist'), { recursive: true });
  const markdown = `# Demo\n\n${region('alpha')}\n\n${region('beta')}\n`;
  const html = `<h1>Demo</h1>\n\n${wrapper('alpha', 'Alpha')}\n\n${wrapper('beta', 'Beta')}\n`;
  await writeFile(join(current, 'blog.md'), markdown);
  await writeFile(join(current, 'dist', 'article.html'), html);
  return { root, htmlPath: join(current, 'dist', 'article.html') };
}

function run(args) {
  return spawnSync(process.execPath, [workflow, ...args], { encoding: 'utf8' });
}

test('scoped rebuild ignores unrelated stale components while full build rejects them', async t => {
  const { root, htmlPath } = await workspace(t);
  const candidate = join(root, 'alpha.html');
  await writeFile(candidate, '<details id="alpha"><summary>Alpha rebuilt</summary></details>');
  const scoped = run(['--workspace', root, '--project', 'demo', '--build', '--block', 'alpha',
    '--candidate', candidate, '--static-only']);
  assert.equal(scoped.status, 0, scoped.stderr);
  assert.match(scoped.stdout, /Updated .*article\.html \(block: alpha\)/);
  const html = await readFile(htmlPath, 'utf8');
  assert.match(html, /<details id="alpha" data-review-source="Fold alpha" data-built-source="[a-f0-9]{64}">/);
  assert.match(html, /<details id="beta" data-review-source="Fold beta" data-built-source="stale">/);

  const full = run(['--workspace', root, '--project', 'demo', '--build']);
  assert.notEqual(full.status, 0);
  assert.match(full.stderr, /Stale component beta/);
});

test('scoped emission validates the full draft and prints only the requested block', async t => {
  const { root } = await workspace(t);
  const run = (...args) => spawnSync(process.execPath, [
    resolve(__dirname, '../scripts/check-ai-blocks.js'), '--workspace', root, '--project', 'demo', ...args,
  ], { encoding: 'utf8' });
  const all = run('--emit');
  assert.equal(all.status, 0, all.stderr);
  const selected = run('--emit', '--block', 'beta');
  assert.equal(selected.status, 0, selected.stderr);
  assert.deepEqual(JSON.parse(selected.stdout), [JSON.parse(all.stdout)[1]]);
  assert.match(run('--emit', '--block', 'absent').stderr, /No structured AI block/);
  assert.match(run('--block', 'alpha').stderr, /requires --emit/);
  await writeFile(join(root, 'projects/demo/current/blog.md'), [region('alpha'), region('beta'), region('beta')].join('\n'));
  const invalid = run('--emit', '--block', 'alpha');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /duplicate block id/);
  assert.equal(invalid.stdout, '');
});

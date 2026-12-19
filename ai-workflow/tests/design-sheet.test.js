const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');

test('sheet replacement is isolated, reversible and independent of builds', t => {
  const workspace = mkdtempSync(join(tmpdir(), 'sheet-test-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const root = join(workspace, 'projects', 'demo');
  const target = join(root, 'input', 'design_sheet.html');
  const draft = join(root, 'current', 'blog.md');
  mkdirSync(join(root, 'current'), { recursive: true });
  mkdirSync(join(root, 'input'));
  writeFileSync(draft, '# Draft');
  const old = '<style>p{margin:0}</style>';
  writeFileSync(target, old);
  const run = (...args) => spawnSync(process.execPath, [require.resolve('../scripts/workflow'),
    '--workspace', workspace, '--project', 'demo', '--change-design-sheet', ...args], { encoding: 'utf8' });
  const file = join(__dirname, '../design_sheets_examples/kernel-notes.html');
  assert.equal(run(draft).status, 1);
  assert.equal(run(file, '--build').status, 1);
  assert.equal(readFileSync(target, 'utf8'), old);
  const result = run(file);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readFileSync(target), readFileSync(file));
  assert.match(run(file).stdout, /unchanged/);
  const cache = join(root, 'ai-cache');
  const backups = readdirSync(cache);
  assert.equal(backups.length, 1);
  assert.equal(run(join(cache, backups[0], 'design_sheet.html')).status, 0);
  assert.equal(readFileSync(target, 'utf8'), old);
  assert.equal(readFileSync(draft, 'utf8'), '# Draft');
});

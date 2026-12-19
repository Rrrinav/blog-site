const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, readdir, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { buildSite, validateSiteDir } = require('../scripts/build-site');

function dirsFor(workspace, site) {
  const root = join(workspace, 'projects', 'demo');
  return {
    workspace,
    site,
    projects: join(workspace, 'projects'),
    root,
    input: join(root, 'input'),
    current: join(root, 'current'),
    revisions: join(root, 'revisions'),
    cache: join(root, 'ai-cache'),
    templates: join(workspace, 'templates'),
    public: join(workspace, 'public'),
    finalized: join(root, 'finalized'),
  };
}

async function workspace(t) {
  const path = await mkdtemp(join(tmpdir(), 'blog-site-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  await mkdir(join(path, 'projects', 'demo'), { recursive: true });
  return path;
}

test('site destination rejects the workspace, its ancestors and source directories', async t => {
  const workspacePath = await workspace(t);
  for (const site of [
    workspacePath,
    join(workspacePath, '..'),
    join(workspacePath, 'scripts'),
    join(workspacePath, 'projects', 'demo', 'current'),
    join(workspacePath, 'public'),
  ]) {
    await assert.rejects(validateSiteDir(dirsFor(workspacePath, site)), /Refusing to replace/);
  }
  const site = join(workspacePath, 'site');
  assert.equal(await validateSiteDir(dirsFor(workspacePath, site)), site);
});

test('site destination accepts an external dedicated folder', async t => {
  const workspacePath = await workspace(t);
  const site = await mkdtemp(join(tmpdir(), 'blog-output-'));
  t.after(() => rm(site, { recursive: true, force: true }));
  assert.equal(await validateSiteDir(dirsFor(workspacePath, site)), site);
});

test('site build stages output and keeps the previous site when a build fails', async t => {
  const workspacePath = await workspace(t);
  const site = join(workspacePath, 'site');
  await mkdir(site);
  await writeFile(join(site, 'old.txt'), 'old');
  await assert.rejects(buildSite(site, async stage => {
    await writeFile(join(stage, 'partial.txt'), 'partial');
    throw new Error('boom');
  }), /boom/);
  assert.equal(await readFile(join(site, 'old.txt'), 'utf8'), 'old');
  assert.deepEqual((await readdir(site)).sort(), ['old.txt']);
  await buildSite(site, async stage => {
    await writeFile(join(stage, 'new.txt'), 'new');
  });
  assert.equal(await readFile(join(site, 'new.txt'), 'utf8'), 'new');
  assert.deepEqual((await readdir(site)).sort(), ['new.txt']);
});

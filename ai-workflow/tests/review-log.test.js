const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { appendFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { basename, join } = require('node:path');
const {
  readLatestRevision, readRevisionState, readReviews, revertRevision, saveDecision,
  saveRequest, saveRevision, snapshotRevision,
} = require('../scripts/review-log');

function paths(dirs) {
  return [dirs.article, dirs.articleHtml, dirs.articleCss, dirs.articleJs];
}

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), 'blog-review-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dist = join(root, 'current', 'dist');
  const dirs = {
    root,
    article: join(root, 'current', 'blog.md'),
    articleHtml: join(dist, 'article.html'),
    articleCss: join(dist, 'article.css'),
    articleJs: join(dist, 'article.js'),
    cache: join(root, 'ai-cache'),
    revisions: join(root, 'revisions'),
  };
  await mkdir(dist, { recursive: true });
  for (const path of paths(dirs)) await writeFile(path, `Draft — ${basename(path)}\r\n`);
  return dirs;
}

async function events(dirs) {
  const log = await readFile(join(dirs.cache, 'conversations.md'), 'utf8');
  return Array.from(log.matchAll(/^```json\n([\s\S]*?)^```$/gm), match => JSON.parse(match[1]));
}

async function apply(dirs, ...keys) {
  return saveRevision(keys, await readReviews(dirs), dirs);
}

async function twoBatches(dirs) {
  await saveDecision({ id: 'title', revision: 1 }, 'accept', '', dirs);
  await saveRequest('request', {}, 'Change a paragraph', 'version', dirs);
  await apply(dirs, 'title@1');
  await writeFile(dirs.article, 'Second draft');
  await apply(dirs, 'request');
}

test('applied saves a flat numbered revision, hashes each file and records the batch', async t => {
  const dirs = await project(t);
  const keys = ['title@1'];
  await saveDecision({ id: 'title', revision: 1 }, 'accept', '', dirs);
  assert.deepEqual(await apply(dirs, ...keys), { keys, revisions: [1] });
  const folder = join(dirs.revisions, '0001');
  const files = {};
  for (const path of paths(dirs)) {
    const bytes = await readFile(path);
    assert.deepEqual(await readFile(join(folder, basename(path))), bytes);
    files[basename(path)] = createHash('sha256').update(bytes).digest('hex');
  }
  const manifest = JSON.parse(await readFile(join(folder, 'revision.json'), 'utf8'));
  const recordedAt = new Date(manifest.recordedAt).toISOString();
  assert.deepEqual(manifest, { number: 1, keys, applied: keys, recordedAt, files });
  const event = (await events(dirs)).at(-1);
  assert.deepEqual(event, { event: 'revision', keys, revision: 1, recordedAt: event.recordedAt });
  const review = (await readReviews(dirs)).get(keys[0]);
  assert.equal(review.applied, true);
  assert.equal(review.revision, 1);
});

test('retrying two applied batches returns their numbers without saving or logging', async t => {
  const dirs = await project(t);
  await twoBatches(dirs);
  assert.equal(await readLatestRevision(dirs), 2);
  const before = await events(dirs);
  const result = await apply(dirs, 'title@1', 'request');
  assert.deepEqual(result.revisions.sort(), [1, 2]);
  assert.deepEqual(await readdir(dirs.revisions), ['0001', '0002']);
  assert.deepEqual(await events(dirs), before);
});

test('rejected reviews cannot be applied', async t => {
  const dirs = await project(t);
  await saveDecision({ id: 'title', revision: 1 }, 'reject', '', dirs);
  await assert.rejects(apply(dirs, 'title@1'), /No accepted suggestion or request/);
  assert.equal(await readLatestRevision(dirs), null);
});

test('manual snapshots have empty keys, optional labels and use the highest number', async t => {
  const dirs = await project(t);
  await mkdir(join(dirs.revisions, '9999'), { recursive: true });
  assert.deepEqual(await snapshotRevision(dirs, 'Before edits'), { revision: 10000 });
  const manifest = JSON.parse(await readFile(join(dirs.revisions, '10000', 'revision.json'), 'utf8'));
  assert.equal(manifest.label, 'Before edits');
  assert.deepEqual(manifest.keys, []);
  const [event] = await events(dirs);
  assert.equal(event.event, 'revision');
  assert.equal(event.revision, 10000);
  assert.deepEqual(event.keys, []);
  await snapshotRevision(dirs);
  assert.equal(Object.hasOwn(JSON.parse(await readFile(join(dirs.revisions, '10001', 'revision.json'))), 'label'), false);
});

test('revert restores exact bytes and reports added and updated files', async t => {
  const dirs = await project(t);
  await writeFile(dirs.articleJs, Buffer.from([0xff, 10]));
  const original = await Promise.all(paths(dirs).map(path => readFile(path)));
  await snapshotRevision(dirs);
  for (const path of paths(dirs)) await writeFile(path, 'modified');
  await rm(dirs.articleCss);
  assert.deepEqual(await revertRevision(1, dirs), {
    revision: 1,
    changed: [
      'updated current/blog.md', 'updated current/dist/article.html',
      'added current/dist/article.css', 'updated current/dist/article.js',
    ],
  });
  for (const [index, path] of paths(dirs).entries()) {
    assert.deepEqual(await readFile(path), original[index]);
    assert.deepEqual(await readFile(join(dirs.revisions, '0001', basename(path))), original[index]);
  }
  const event = (await events(dirs)).at(-1);
  assert.equal(event.event, 'reverted');
  assert.equal(event.revision, 1);
  assert.deepEqual((await revertRevision(1, dirs)).changed, []);
});

test('reverting backwards reopens later reviews and reverting forwards closes them', async t => {
  const dirs = await project(t);
  await twoBatches(dirs);
  await revertRevision(1, dirs);
  const reviews = await readReviews(dirs);
  assert.equal(reviews.get('title@1').applied, true);
  assert.equal(reviews.get('request').applied, false);
  assert.deepEqual(await readRevisionState(dirs), { revision: 2, edited: true });
  await revertRevision(2, dirs);
  assert.equal((await readReviews(dirs)).get('request').applied, true);
  assert.deepEqual(await readRevisionState(dirs), { revision: 2, edited: false });
});

test('revert uses the snapshot applied set across divergent histories', async t => {
  const dirs = await project(t);
  await twoBatches(dirs);
  await revertRevision(1, dirs);
  await snapshotRevision(dirs);
  const manifest = JSON.parse(await readFile(join(dirs.revisions, '0003', 'revision.json'), 'utf8'));
  assert.deepEqual(manifest.applied, ['title@1']);
  await revertRevision(3, dirs);
  let reviews = await readReviews(dirs);
  assert.equal(reviews.get('title@1').applied, true);
  assert.equal(reviews.get('request').applied, false);
  await revertRevision(2, dirs);
  reviews = await readReviews(dirs);
  assert.equal(reviews.get('title@1').applied, true);
  assert.equal(reviews.get('request').applied, true);
});

test('legacy snapshots without an applied set fall back to revision numbers', async t => {
  const dirs = await project(t);
  await twoBatches(dirs);
  for (const name of ['0001', '0002']) {
    const path = join(dirs.revisions, name, 'revision.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    delete manifest.applied;
    await writeFile(path, JSON.stringify(manifest));
  }
  await revertRevision(1, dirs);
  assert.equal((await readReviews(dirs)).get('request').applied, false);
  await revertRevision(2, dirs);
  assert.equal((await readReviews(dirs)).get('request').applied, true);
});

test('revert verifies archived files before modifying anything', async t => {
  const dirs = await project(t);
  await snapshotRevision(dirs);
  await writeFile(dirs.article, 'current edit');
  await writeFile(join(dirs.revisions, '0001', 'article.html'), 'tampered');
  const before = await Promise.all(paths(dirs).map(path => readFile(path)));
  await assert.rejects(revertRevision(1, dirs), /failed its integrity check/);
  for (const [index, path] of paths(dirs).entries()) {
    assert.deepEqual(await readFile(path), before[index]);
  }
});

test('revert refuses a missing recorded asset without deleting the current one', async t => {
  const dirs = await project(t);
  await snapshotRevision(dirs);
  await rm(join(dirs.revisions, '0001', 'article.css'));
  await writeFile(dirs.articleCss, 'current css');
  await assert.rejects(revertRevision(1, dirs), /missing recorded file article.css/);
  assert.equal(await readFile(dirs.articleCss, 'utf8'), 'current css');
});

test('revision state compares the draft and optional assets with the latest snapshot', async t => {
  const dirs = await project(t);
  assert.deepEqual(await readRevisionState(dirs), { revision: null, edited: false });
  await snapshotRevision(dirs);
  assert.deepEqual(await readRevisionState(dirs), { revision: 1, edited: false });
  await appendFile(dirs.article, 'Edit');
  assert.deepEqual(await readRevisionState(dirs), { revision: 1, edited: true });
  await snapshotRevision(dirs);
  await rm(dirs.articleJs);
  assert.deepEqual(await readRevisionState(dirs), { revision: 2, edited: true });
});

test('unusable hash maps do not claim edits', async t => {
  const dirs = await project(t);
  let revision = 0;
  for (const files of [undefined, ['blog.md', 'article.html'], {}, { 'blog.md': 'bad', 'article.html': 'bad' }]) {
    revision += 1;
    const folder = join(dirs.revisions, String(revision).padStart(4, '0'));
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'revision.json'), JSON.stringify({ files }));
    assert.deepEqual(await readRevisionState(dirs), { revision, edited: false });
  }
});

test('missing revision fails and missing optional CSS removes stray CSS', async t => {
  const dirs = await project(t);
  await assert.rejects(revertRevision(7, dirs), /No revision 7/);
  await rm(dirs.articleCss);
  await snapshotRevision(dirs);
  await writeFile(dirs.articleCss, 'stray');
  assert.deepEqual((await revertRevision(1, dirs)).changed, ['removed current/dist/article.css']);
  await assert.rejects(readFile(dirs.articleCss), { code: 'ENOENT' });
});

test('legacy paths need no directory and stay applied across reverts', async t => {
  const dirs = await project(t);
  await saveRequest('legacy', {}, 'Edit', 'version', dirs);
  const event = { event: 'revision', keys: ['legacy'], revision: 'content/revisions/e9653b37fce0abdf' };
  await appendFile(join(dirs.cache, 'conversations.md'), '\n```json\n' + JSON.stringify(event) + '\n```\n');
  assert.equal((await readReviews(dirs)).get('legacy').applied, true);
  await snapshotRevision(dirs);
  await revertRevision(1, dirs);
  assert.equal((await readReviews(dirs)).get('legacy').applied, true);
  assert.deepEqual(await apply(dirs, 'legacy'), { keys: ['legacy'], revisions: [] });
});

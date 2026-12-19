const { createHash } = require('node:crypto');
const { appendFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } = require('node:fs/promises');
const { dirname, join, relative, sep } = require('node:path');
const { parseArgs } = require('node:util');
const { layout, layoutOptions } = require('./layout');
const { articleAssets, loadTarget } = require('./design-target');
const { assertWithin } = require('./guard');
const choices = new Set(['accept', 'suggest', 'reject']);
const revisionPattern = /^[0-9]{4,}$/;

function readAnnotations(article) {
  const annotations = new Map();
  const blocks = article.matchAll(/<script type="application\/json" class="annotation-data">([\s\S]*?)<\/script>/g);

  for (const [, json] of blocks) {
    const note = JSON.parse(json);
    const { id, revision, target, kind, source, reason, proposal } = note;
    const validId = value => typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value);
    const validTarget = typeof target === 'string' && target.length > 0 && !/\s/.test(target);
    if (!validId(id) || !validTarget || !Number.isSafeInteger(revision) || revision < 1 ||
        !['text', 'interactive'].includes(kind) || annotations.has(id) ||
        [source, reason, proposal].some(value => typeof value !== 'string' || !value.trim())) {
      throw new Error('Invalid or duplicate annotation in the rendered article.');
    }
    annotations.set(id, { id, revision, target, kind, source, reason, proposal });
  }

  return annotations;
}

async function readEntries(dirs) {
  const logPath = join(dirs.cache, 'conversations.md');
  const markdown = await readFile(logPath, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return Array.from(markdown.matchAll(/^```json\r?\n([\s\S]*?)^```\r?$/gm), ([, json]) => JSON.parse(json));
}

function revisionName(number) {
  return String(number).padStart(4, '0');
}

async function readRevisionNumbers(dirs) {
  const entries = await readdir(dirs.revisions, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return entries.filter(entry => entry.isDirectory() && revisionPattern.test(entry.name))
    .map(entry => Number(entry.name)).sort((left, right) => left - right);
}

async function readLatestRevision(dirs = layout()) {
  const numbers = await readRevisionNumbers(dirs);
  return numbers.length ? numbers.at(-1) : null;
}

async function readReviews(dirs = layout()) {
  const reviews = new Map();
  for (const entry of await readEntries(dirs)) {
    if (entry.event === 'decision' || entry.event === 'request') reviews.set(entry.key, { ...entry, applied: false });
    if (entry.event === 'applied' && reviews.has(entry.key)) reviews.get(entry.key).applied = true;
    if (entry.event === 'revision') {
      const revision = Number.isSafeInteger(entry.revision) ? entry.revision : null;
      for (const key of entry.keys) {
        const review = reviews.get(key);
        if (review) Object.assign(review, { applied: true, revision });
      }
    }
    if (entry.event === 'reverted') {
      const floor = Number.isSafeInteger(entry.revision) ? entry.revision : 0;
      const applied = Number.isSafeInteger(entry.revision)
        ? await revisionAppliedSet(entry.revision, dirs) : null;
      if (applied) {
        // Newer snapshots record the complete applied set, which stays correct across divergent histories.
        for (const [key, review] of reviews) review.applied = applied.has(key);
      } else {
        // Older snapshots only have revision numbers, so keys applied by later revisions become pending.
        // Keys with no known revision stay as they were.
        for (const review of reviews.values()) {
          if (Number.isSafeInteger(review.revision)) review.applied = review.revision <= floor;
        }
      }
    }
  }
  return reviews;
}

async function appendReview(entry, dirs) {
  const logPath = join(dirs.cache, 'conversations.md');
  const record = { ...entry, recordedAt: new Date().toISOString() };
  await mkdir(dirs.cache, { recursive: true });
  await appendFile(logPath, `\n\`\`\`json\n${JSON.stringify(record, null, 2)}\n\`\`\`\n`, 'utf8');
  return record;
}

let saveQueue = Promise.resolve();

function saveReview(entry, dirs) {
  const operation = saveQueue.then(async () => {
    const existing = (await readReviews(dirs)).get(entry.key);
    if (existing) return existing;
    const record = await appendReview(entry, dirs);
    return { ...record, applied: false };
  });
  saveQueue = operation.catch(() => {});
  return operation;
}

function saveDecision(annotation, decision, feedback, dirs = layout()) {
  const key = `${annotation.id}@${annotation.revision}`;
  return saveReview({ event: 'decision', key, annotation, decision, feedback }, dirs);
}

function saveRequest(key, target, instructions, version, dirs = layout()) {
  return saveReview({ event: 'request', key, target, instructions, version }, dirs);
}

function sameAnnotation(saved, current) {
  return Object.keys(current).every(field => saved[field] === current[field]);
}

function canApply(review) {
  return review?.event === 'request' || review?.decision === 'accept';
}

async function readRevisionFile(path) {
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function fileHashes(files) {
  return Object.fromEntries(Array.from(files, ([name, contents]) =>
    [name, createHash('sha256').update(contents).digest('hex')]));
}

function validFileHashes(recorded, names) {
  return !!recorded && !Array.isArray(recorded) && typeof recorded === 'object' &&
    Object.entries(recorded).every(([name, hash]) => names.includes(name) &&
      typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash));
}

function articlePaths(dirs, archive) {
  const paths = {
    'blog.md': dirs.article,
    'article.html': dirs.articleHtml,
    'article.css': dirs.articleCss,
    'article.js': dirs.articleJs,
  };
  if (dirs.input && loadTarget(dirs).mode === 'hosted') {
    for (const [name, path] of articleAssets(dirs.dist)) paths[name] = path;
    if (archive) {
      for (const name of articleAssets(archive).keys()) paths[name] = join(dirs.dist, name);
    }
  }
  return paths;
}

async function articleFiles(dirs, source) {
  const files = new Map();
  for (const [name, path] of Object.entries(articlePaths(dirs))) {
    const contents = await readRevisionFile(source ? join(source, name) : path);
    if (contents !== null) files.set(name, contents);
  }
  return files;
}

async function writeRevision(dirs, keys, label, applied = keys) {
  const files = await articleFiles(dirs);
  if (!files.get('blog.md')?.toString().trim() || !files.get('article.html')?.toString().trim()) {
    throw new Error(`The current article needs both ${dirs.article} and ${dirs.articleHtml}.`);
  }

  const number = ((await readLatestRevision(dirs)) ?? 0) + 1;
  const destination = join(dirs.revisions, revisionName(number));
  const record = {
    number, keys, applied: [...new Set(applied)].sort(), recordedAt: new Date().toISOString(),
    files: fileHashes(files),
  };
  if (label) record.label = label;

  await mkdir(dirs.revisions, { recursive: true });
  const staging = await mkdtemp(join(dirs.revisions, '.staging-'));
  try {
    await Promise.all(Array.from(files, async ([name, contents]) => {
      await mkdir(dirname(join(staging, name)), { recursive: true });
      await writeFile(join(staging, name), contents);
    }));
    await writeFile(join(staging, 'revision.json'), JSON.stringify(record, null, 2) + '\n');
    await rename(staging, destination);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  await appendReview({ event: 'revision', keys, revision: number }, dirs);
  return { number, keys };
}

async function saveRevision(keys, reviews, dirs) {
  const uniqueKeys = [...new Set(keys)].sort();
  for (const key of uniqueKeys) {
    if (!canApply(reviews.get(key))) throw new Error(`No accepted suggestion or request for ${key}.`);
  }

  const pendingKeys = uniqueKeys.filter(key => !reviews.get(key).applied);
  if (!pendingKeys.length) {
    const existing = [...new Set(uniqueKeys.map(key => reviews.get(key).revision).filter(Number.isSafeInteger))];
    return { keys: uniqueKeys, revisions: existing };
  }

  const applied = [...new Set([
    ...[...reviews].filter(([, review]) => review.applied).map(([key]) => key),
    ...pendingKeys,
  ])].sort();
  const { number } = await writeRevision(dirs, pendingKeys, undefined, applied);
  return { keys: pendingKeys, revisions: [number] };
}

async function snapshotRevision(dirs = layout(), label) {
  const reviews = await readReviews(dirs);
  const applied = [...reviews].filter(([, review]) => review.applied).map(([key]) => key).sort();
  const { number } = await writeRevision(dirs, [], label, applied);
  return { revision: number };
}

async function revisionManifest(number, dirs) {
  const path = join(dirs.revisions, revisionName(number), 'revision.json');
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`No revision ${number} in ${dirs.revisions}.`);
    throw error;
  }
}

async function revisionAppliedSet(number, dirs) {
  const path = join(dirs.revisions, revisionName(number), 'revision.json');
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.applied) ||
      !manifest.applied.every(key => typeof key === 'string')) return null;
  return new Set(manifest.applied);
}

async function revertRevision(number, dirs = layout()) {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Name a revision number to revert to.');
  const manifest = await revisionManifest(number, dirs);
  const source = join(dirs.revisions, revisionName(number));
  const targets = articlePaths(dirs, source);
  const names = Object.keys(targets);
  const recorded = manifest && typeof manifest === 'object' ? manifest.files : undefined;
  if (!validFileHashes(recorded, names) || !Object.hasOwn(recorded, 'blog.md') ||
      !Object.hasOwn(recorded, 'article.html')) {
    throw new Error(`Revision ${number} does not have a valid file manifest.`);
  }

  const files = new Map();
  for (const name of names) {
    const archived = await readRevisionFile(join(source, name));
    if (!Object.hasOwn(recorded, name)) {
      if (archived !== null) throw new Error(`Revision ${number} contains unrecorded file ${name}.`);
      continue;
    }
    if (archived === null) throw new Error(`Revision ${number} is missing recorded file ${name}.`);
    const actual = createHash('sha256').update(archived).digest('hex');
    if (actual !== recorded[name]) {
      throw new Error(`Revision ${number} file ${name} failed its integrity check.`);
    }
    files.set(name, archived);
  }

  const display = path => relative(dirs.root, path).split(sep).join('/');
  const roots = [dirname(dirs.article), dirname(dirs.articleHtml)];
  const changed = [];
  for (const [name, target] of Object.entries(targets)) {
    assertWithin({ path: target, roots, label: 'revert target' });
    const contents = files.get(name);
    const previous = await readRevisionFile(target);
    if (contents === undefined) {
      if (previous === null) continue;
      await rm(target, { force: true });
      changed.push(`removed ${display(target)}`);
      continue;
    }
    if (previous?.equals(contents)) continue;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents);
    changed.push(`${previous === null ? 'added' : 'updated'} ${display(target)}`);
  }

  await appendReview({ event: 'reverted', revision: number }, dirs);
  return { revision: number, changed };
}

async function readRevisionState(dirs = layout()) {
  const revision = await readLatestRevision(dirs);
  if (revision === null) return { revision: null, edited: false };
  let recorded;
  try {
    ({ files: recorded } = await revisionManifest(revision, dirs));
  } catch {
    return { revision, edited: false };
  }
  const paths = articlePaths(dirs, join(dirs.revisions, revisionName(revision)));
  if (!validFileHashes(recorded, Object.keys(paths)) || !Object.hasOwn(recorded, 'blog.md') ||
      !Object.hasOwn(recorded, 'article.html')) {
    return { revision, edited: false };
  }

  const current = fileHashes(await articleFiles(dirs));
  const names = Object.keys(recorded);
  const edited = names.length !== Object.keys(current).length || names.some(name => recorded[name] !== current[name]);
  return { revision, edited };
}

async function runCommand() {
  const { values, positionals } = parseArgs({ options: layoutOptions(), allowPositionals: true });
  const dirs = layout(values);
  const [command, ...rest] = positionals;
  const reviews = await readReviews(dirs);
  if (command === 'pending' && !rest.length) {
    const pending = [...reviews.values()].filter(review => canApply(review) && !review.applied);
    console.log(JSON.stringify(pending, null, 2));
    return;
  }

  if (command === 'applied' && rest.length) {
    console.log(JSON.stringify(await saveRevision(rest, reviews, dirs), null, 2));
    return;
  }

  if (command === 'snapshot') {
    console.log(JSON.stringify(await snapshotRevision(dirs, rest.join(' ').trim() || undefined), null, 2));
    return;
  }

  if (command === 'revert' && rest.length === 1) {
    console.log(JSON.stringify(await revertRevision(Number(rest[0]), dirs), null, 2));
    return;
  }

  throw new Error('Usage: node scripts/review-log.js pending | applied <review-key> [<review-key> ...] | snapshot [label] | revert <number>');
}

if (require.main === module) {
  runCommand().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  canApply, choices, readAnnotations, readLatestRevision, readRevisionNumbers, readRevisionState, readReviews,
  sameAnnotation, saveDecision, saveRequest, saveRevision, snapshotRevision, revertRevision,
};

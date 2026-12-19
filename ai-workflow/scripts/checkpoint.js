const { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } = require('node:fs/promises');
const { basename, dirname, isAbsolute, join, relative, resolve, sep } = require('node:path');
const { parseArgs } = require('node:util');
const { attr, elements, isCard, parse, stripReviewCards } = require('./article-html');
const { checkDraft } = require('./check-ai-blocks');
const { articleConfig } = require('./config');
const { assertAllowed } = require('./guard');
const { layout, layoutOptions } = require('./layout');
const {
  canApply, readAnnotations, readRevisionNumbers, readReviews,
} = require('./review-log');
const { renderArticle, staleBlocks, staleMessage } = require('./render-markdown');

function exists(path) {
  return stat(path).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
}

function contains(parent, child) {
  const path = relative(parent, child);
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path));
}

function overlaps(left, right) {
  return contains(left, right) || contains(right, left);
}

async function canonicalPath(path) {
  const absolute = resolve(path);
  const tail = [];
  let current = absolute;
  while (true) {
    try {
      return resolve(await realpath(current), ...tail.reverse());
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = dirname(current);
      if (parent === current) return absolute;
      tail.push(basename(current));
      current = parent;
    }
  }
}

async function validateRevisionDir(dirs) {
  const root = await canonicalPath(dirs.root);
  const revisions = await canonicalPath(dirs.revisions);
  const projects = await canonicalPath(dirs.projects);
  if (contains(revisions, root)) {
    throw new Error(`Refusing to delete ${dirs.revisions}: the revisions directory must not contain the project.`);
  }
  if (contains(revisions, projects)) {
    throw new Error(`Refusing to delete ${dirs.revisions}: it contains the projects directory.`);
  }
  const protectedPaths = [
    dirs.current, dirs.input, dirs.cache, dirs.finalized, dirs.templates, dirs.public,
    ...['scripts', 'pipeline', 'templates', 'public', 'tests', 'node_modules', '.git', '.opencode']
      .map(name => join(dirs.workspace, name)),
  ];
  for (const source of protectedPaths) {
    const protectedPath = await canonicalPath(source);
    if (overlaps(revisions, protectedPath)) {
      throw new Error(`Refusing to delete ${dirs.revisions}: it overlaps source path ${source}.`);
    }
  }
  try {
    if (!(await stat(dirs.revisions)).isDirectory()) {
      throw new Error(`Refusing to delete ${dirs.revisions}: the revisions path is not a directory.`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return revisions;
}

function reviewLine(review) {
  const type = review.event === 'request' ? 'request' : review.decision;
  const applied = review.applied
    ? (Number.isSafeInteger(review.revision) ? `applied in revision ${review.revision}` : 'applied')
    : 'not applied';
  const rawNote = review.event === 'request' ? review.instructions : review.feedback;
  const note = typeof rawNote === 'string' ? rawNote.replace(/\s+/g, ' ').trim() : '';
  return `${review.key} — ${type}, ${applied}${note ? `: ${note}` : ''}`;
}

function unresolvedItems(annotations, reviews, cards) {
  const unresolved = [];
  for (const [id, note] of annotations) {
    const key = `${id}@${note.revision}`;
    if (!reviews.has(key)) unresolved.push({ key, message: `annotation ${key} has no decision or request` });
  }
  for (const [key, review] of reviews) {
    if (canApply(review) && !review.applied) {
      unresolved.push({ key, message: `${key} is accepted or requested but not applied` });
    }
    if (review.decision === 'suggest') {
      const current = annotations.get(review.annotation?.id);
      if (!current || !Number.isSafeInteger(review.annotation?.revision) ||
          current.revision <= review.annotation.revision) {
        unresolved.push({ key, message: `${key} has feedback without a newer annotation` });
      }
    }
  }
  for (const card of cards) {
    if (attr(card, 'data-review-stale') === undefined) continue;
    const id = attr(card, 'id') ?? attr(card, 'data-target') ?? '(unnamed card)';
    unresolved.push({ key: id, message: `review card ${id} is marked for rechecking` });
  }
  return unresolved;
}

async function readRequired(path, message) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(message);
    throw error;
  }
}

async function inspectCheckpoint(dirs = layout()) {
  await validateRevisionDir(dirs);
  const config = articleConfig(dirs);
  const [markdown, html] = await Promise.all([
    readRequired(dirs.article, `Missing ${dirs.article}.`),
    readRequired(dirs.articleHtml, `Missing ${dirs.articleHtml}. Build the article before resetting the checkpoint.`),
  ]);
  if (!markdown.trim()) throw new Error(`${dirs.article} is empty.`);
  if (!html.trim()) throw new Error(`${dirs.articleHtml} is empty.`);
  checkDraft(markdown, config);
  renderArticle(markdown, html, { strict: true, config });
  const [stale] = staleBlocks(markdown, html, config);
  if (stale) throw new Error(staleMessage(stale, 'resetting the checkpoint'));

  const annotations = readAnnotations(html);
  const reviews = await readReviews(dirs);
  const cards = [...elements(parse(html))].filter(isCard);
  const revisions = await readRevisionNumbers(dirs);
  return {
    dirs, config, markdown, html, annotations, reviews, cards, revisions,
    latest: revisions.at(-1) ?? null,
    unresolved: unresolvedItems(annotations, reviews, cards),
  };
}

function printInspection(inspection) {
  const { dirs, revisions, latest, annotations, reviews, unresolved } = inspection;
  const display = path => relative(dirs.root, path).split(sep).join('/') || '.';
  console.log(`Checkpoint ${latest === null ? '(none)' : revisionName(latest)}`);
  console.log(`  Article: ${display(dirs.article)}`);
  console.log(`  Rendered: ${display(dirs.articleHtml)}`);
  console.log(`  Revisions: ${revisions.length}`);
  console.log(`  Annotations: ${annotations.size}`);
  console.log(`  Review keys: ${reviews.size}`);
  if (!reviews.size) {
    console.log('\nNo review decisions or requests recorded.');
  } else {
    console.log('\nReview log:');
    for (const review of reviews.values()) console.log(`  - ${reviewLine(review)}`);
  }
  if (unresolved.length) {
    console.log('\nUnresolved items:');
    for (const item of unresolved) console.log(`  - ${item.message}`);
    console.log('\nReset blocked. Resolve these items before resetting the checkpoint.');
  } else {
    console.log('\nNo unresolved review items.');
  }
}

function revisionName(number) {
  return String(number).padStart(4, '0');
}

async function replaceFile(path, contents) {
  const parent = dirname(path);
  await mkdir(parent, { recursive: true });
  const stage = await mkdtemp(join(parent, '.checkpoint-'));
  try {
    const file = join(stage, 'contents');
    await writeFile(file, contents);
    await rename(file, path);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

async function resetCheckpoint(dirs = layout(), inspection, { confirm = true } = {}) {
  inspection ??= await inspectCheckpoint(dirs);
  if (inspection.unresolved.length) {
    throw new Error('Cannot reset the checkpoint while review items are unresolved.');
  }
  const inputArticle = join(dirs.input, 'blog.md');
  const stripped = stripReviewCards(inspection.html);
  const htmlChanged = stripped !== inspection.html;
  if (htmlChanged) {
    const [stale] = staleBlocks(inspection.markdown, stripped, inspection.config);
    if (stale) throw new Error(staleMessage(stale, 'saving the review-free article'));
    if (readAnnotations(stripped).size) throw new Error('Review cards remain after stripping the rendered article.');
  }
  const log = join(dirs.cache, 'conversations.md');
  const logRemoved = await exists(log);
  const allowed = [inputArticle, dirs.articleHtml, dirs.revisions, log];
  if (resolve(inputArticle) !== resolve(dirs.article)) {
    assertAllowed({ dirs, operation: 'replace', path: inputArticle, allow: allowed, confirm });
  }
  if (htmlChanged) {
    assertAllowed({ dirs, operation: 'replace', path: dirs.articleHtml, allow: allowed, confirm });
  }
  assertAllowed({ dirs, operation: 'delete', path: dirs.revisions, allow: allowed, confirm });
  if (logRemoved) assertAllowed({ dirs, operation: 'delete', path: log, allow: allowed, confirm });

  if (resolve(inputArticle) !== resolve(dirs.article)) {
    await replaceFile(inputArticle, inspection.markdown);
  }
  if (htmlChanged) await replaceFile(dirs.articleHtml, stripped);
  await rm(dirs.revisions, { recursive: true, force: true });
  if (logRemoved) await rm(log, { force: true });
  return {
    revision: inspection.latest,
    revisions: inspection.revisions.length,
    input: inputArticle,
    htmlChanged,
    logRemoved,
  };
}

async function runCommand() {
  const { values } = parseArgs({ options: {
    ...layoutOptions(), confirm: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node scripts/checkpoint.js [--project SLUG] [--confirm]');
    return;
  }
  const dirs = layout(values);
  const inspection = await inspectCheckpoint(dirs);
  printInspection(inspection);
  if (inspection.unresolved.length) {
    process.exitCode = 1;
    return;
  }
  if (!values.confirm) {
    console.log('\nDry run only. Re-run with --confirm to copy the article into input and clear revisions and the review log.');
    return;
  }
  const result = await resetCheckpoint(dirs, inspection, { confirm: values.confirm });
  console.log(`\nReset checkpoint: copied current/blog.md to ${relative(dirs.root, result.input)}.`);
  console.log(`  Removed ${result.revisions} revision(s), cleared the review log, and ${result.htmlChanged ? 'stripped review cards from the rendered article' : 'left the rendered article unchanged'}.`);
}

if (require.main === module) {
  runCommand().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { inspectCheckpoint, printInspection, resetCheckpoint, validateRevisionDir };

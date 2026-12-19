const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdir, mkdtemp, readFile, rename, rm, writeFile } = require('node:fs/promises');
const { dirname, join, resolve } = require('node:path');
const { parseArgs } = require('node:util');
const { layout, layoutOptions } = require('./layout');
const { readAnnotations } = require('./review-log');
const { attr, elements, escape, parse, raw, stripReview } = require('./article-html');
const { component, replaceBlock } = require('./build-block');
const { articleAssets, validateFragment } = require('./design-target');
const { assertAllowed } = require('./guard');
const { staticPost } = require('./build-site');
const { checkDraft } = require('./check-ai-blocks');
const { verifyPreview } = require('./check-preview');
const { articleConfig, siteConfig } = require('./config');
const { readMarkdown, renderArticle, staleBlocks, staleMessage } = require('./render-markdown');

async function optional(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function hostedFiles(assets, article, css, js) {
  const files = [['article.html', stripReview(article)]];
  if (css?.trim()) files.push(['article.css', css]);
  if (js?.trim()) files.push(['article.js', js]);
  for (const [name, path] of assets) files.push([name, await readFile(path)]);
  return files;
}

async function standaloneFiles(dirs, article, css, js) {
  const template = await readFile(join(dirs.templates, 'static-post.html'), 'utf8');
  const page = staticPost(template, stripReview(article), {
    config: siteConfig(dirs),
    assetPrefix: './', homeHref: '#top', homeLabel: 'Back to top', hasStyles: css !== null, hasScript: js !== null,
  });
  const assets = await Promise.all(['site.css', 'blog.css', 'site.js'].map(async name =>
    [`assets/${name}`, await readFile(join(dirs.public, name), 'utf8')]));
  const files = [['index.html', page], ...assets];
  if (css !== null) files.push(['article.css', css]);
  if (js !== null) files.push(['article.js', js]);
  return files;
}

async function archiveMarkdown(dirs, markdown) {
  const directory = process.env.BLOG_ARCHIVE_DIR || resolve(dirs.workspace, '../blogs');
  const destination = join(directory, dirs.project + '.md');
  if (await optional(destination) === markdown) return;
  await mkdir(directory, { recursive: true });
  const stage = await mkdtemp(join(directory, '.archive-'));
  try {
    const file = join(stage, 'blog.md');
    await writeFile(file, markdown);
    await rename(file, destination);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

async function exportPost(dirs, files) {
  const id = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16);
  const directory = dirs.finalized;
  const destination = join(directory, id);
  await mkdir(directory, { recursive: true });
  const stage = await mkdtemp(join(directory, '.export-'));
  try {
    await Promise.all(files.map(async ([name, contents]) => {
      await mkdir(dirname(join(stage, name)), { recursive: true });
      await writeFile(join(stage, name), contents);
    }));
    try {
      await rename(stage, destination);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error;
      for (const [name, content] of files) {
        if (!(await readFile(join(destination, name)).catch(() => null))?.equals(Buffer.from(content))) {
          throw new Error(`The existing export at ${destination} was edited. Move it aside before recreating it.`);
        }
      }
    }
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  return join(destination, files[0][0]);
}

async function changeDesignSheet(dirs, file) {
  const target = join(dirs.input, 'design_sheet.html');
  assertAllowed({ dirs, operation: 'replace', path: target, confirm: true });
  const previous = await optional(target);
  const sheet = await readFile(resolve(file), 'utf8');
  const nodes = [...elements(require('parse5').parse(sheet))];
  if (!nodes.some(node => node.tagName === 'style' && node.childNodes.some(child => child.value?.trim()) ||
      node.tagName === 'link' && attr(node, 'rel') === 'stylesheet' && attr(node, 'href'))) {
    throw new Error('Expected an HTML design sheet with CSS or a stylesheet link.');
  }
  if (previous === sheet) {
    console.log('Design sheet unchanged.');
  } else {
    await mkdir(dirs.input, { recursive: true });
    const stage = await mkdtemp(join(dirs.input, '.sheet-'));
    try {
      const staged = join(stage, 'design_sheet.html');
      await writeFile(staged, sheet);
      if (previous !== null) {
        await mkdir(dirs.cache, { recursive: true });
        const backup = join(await mkdtemp(join(dirs.cache, 'design-')), 'design_sheet.html');
        await writeFile(backup, previous);
        console.log('Previous sheet saved to', backup);
      }
      assert.equal(await optional(target), previous, 'Design sheet changed during replacement.');
      await rename(staged, target);
      console.log('Installed', target);
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }
  console.log('Article untouched. Run --change-design-sheet in the agent session to restyle and verify it.');
}

async function main() {
  const { values: options } = parseArgs({ options: {
    'change-design-sheet': { type: 'string' },
    build: { type: 'boolean' }, block: { type: 'string' }, prepare: { type: 'boolean' },
    candidate: { type: 'string' }, finalize: { type: 'boolean' }, ...layoutOptions(),
    browser: { type: 'string' }, 'no-sandbox': { type: 'boolean' }, 'static-only': { type: 'boolean' },
  } });
  const { block, prepare, candidate, finalize, build } = options;
  if (options['change-design-sheet'] !== undefined) {
    const allowed = new Set([...Object.keys(layoutOptions()), 'change-design-sheet']);
    if (!options['change-design-sheet'] || Object.keys(options).some(key => !allowed.has(key))) {
      throw new Error('Use --change-design-sheet FILE alone with optional project and path flags.');
    }
    return changeDesignSheet(layout(options), options['change-design-sheet']);
  }
  if ((!build && !finalize) || (finalize && (build || block)) ||
      ((prepare || candidate) && !block) || (prepare && candidate)) {
    throw new Error('Usage: node scripts/workflow.js --build [--block ID [--prepare | --candidate FILE]] | --finalize');
  }
  if (!block && (options.browser || options['no-sandbox'] || options['static-only'])) {
    throw new Error('Browser options apply to --build --block.');
  }
  const dirs = layout(options);
  const config = articleConfig(dirs);
  const paths = [dirs.article, dirs.articleHtml, dirs.articleCss, dirs.articleJs];
  const snapshot = await Promise.all(paths.map(optional));
  const [markdown, previous, css, js] = snapshot;
  if (markdown === null) throw new Error(`Missing ${paths[0]}.`);
  const target = config.designTarget;
  const hosted = target.mode === 'hosted';
  const assets = hosted ? articleAssets(dirs.dist) : null;
  if (hosted) {
    validateFragment(previous ?? '');
    for (const [name, present] of [['article.css', css?.trim()], ['article.js', js?.trim()], ['assets/', assets.size]]) {
      if (present && !target.files.includes(name)) throw new Error(`design.json output.files does not allow ${name}`);
    }
  }
  checkDraft(markdown, config);
  const pieces = readMarkdown(markdown, config);
  let saved = previous ?? '';
  if (hosted && block) {
    // Give the staged replacement a slot on a first build. Unbuilt slots
    // have no fingerprint, so a full build or export still refuses them.
    const ids = new Set(parse(saved).childNodes.map(node => attr(node, 'id')));
    for (const piece of pieces) {
      if (piece.id && !ids.has(piece.id)) saved += `
<div id="${escape(piece.id)}"></div>`;
    }
  }
  const article = renderArticle(markdown, saved, { strict: true, config });
  if (!block) {
    const [stale] = staleBlocks(markdown, article, config);
    if (stale) throw new Error(staleMessage(stale));
  }
  assert.deepEqual(readAnnotations(article), readAnnotations(previous ?? ''), 'Existing review cards must survive Markdown rendering.');
  if (finalize) {
    for (const piece of pieces.filter(piece => piece.id)) {
      const wrapper = component(article, piece.id);
      const block = config.blocks && Object.hasOwn(config.blocks, piece.id) ? config.blocks[piece.id] : undefined;
      block?.validate?.(wrapper, piece);
    }
    const files = hosted ? await hostedFiles(assets, article, css, js)
      : await standaloneFiles(dirs, article, css, js);
    const exported = await exportPost(dirs, files);
    await archiveMarkdown(dirs, markdown);
    console.log(exported);
    return;
  }
  let output = article;
  if (block) {
    const piece = pieces.find(entry => entry.id === block && entry.spec);
    if (!piece) throw new Error(`No structured AI block named "${block}" in ${paths[0]}.`);
    const builder = config.blocks && Object.hasOwn(config.blocks, block) ? config.blocks[block] : undefined;
    if (prepare) {
      console.log(builder?.build ? builder.build(article, piece, { preparing: true }) : raw(article, component(article, block)));
      return;
    }
    if (!candidate && !builder?.build) throw new Error('Supply a component HTML file with --candidate. Use --prepare to print the current component.');
    const proposed = candidate ? await readFile(resolve(candidate), 'utf8') : builder.build(article, piece);
    output = replaceBlock(article, piece, proposed, config);
    const remaining = staleBlocks(markdown, output, config).find(entry => entry.block === block);
    if (remaining) throw new Error(staleMessage(remaining));
  }
  if (hosted) validateFragment(output);
  if (!block && output === previous) return console.log('Article is up to date.');
  const folder = dirs.dist;
  await mkdir(folder, { recursive: true });
  const stage = await mkdtemp(join(folder, '.build-'));
  try {
    const file = join(stage, 'article.html');
    await writeFile(file, output);
    if (block && !options['static-only']) {
      await verifyPreview({ ...options, article: file, before: previous === null ? undefined : paths[1] });
    } else if (block) {
      console.log('PASS Static component and review card checks. Browser checks skipped.');
    }
    const latest = await Promise.all(paths.map(optional));
    assert.deepEqual(latest, snapshot, 'The draft or build outputs changed during verification. Run the build again.');
    await rename(file, paths[1]);
    const count = [...elements(parse(output))].filter(node => attr(node, 'data-review-stale') !== undefined).length;
    console.log(`Updated ${paths[1]}${block ? ` (block: ${block})` : ''}. ${count} review card(s) marked for rechecking.`);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

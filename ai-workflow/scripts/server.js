const { lstat, readdir, readFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { createServer } = require('node:http');
const { dirname, join, resolve } = require('node:path');
const { choices, readAnnotations, readLatestRevision, readRevisionState, readReviews, sameAnnotation, saveDecision, saveRequest } = require('./review-log');
const { parseArgs } = require('node:util');
const { layout, layoutOptions } = require('./layout');
const { parse } = require('parse5');
const { attr, elements, escape, nestedContents, textContent } = require('./article-html');
const { articleAssets, mediaType, validateFragment } = require('./design-target');
const { articleConfig: loadArticleConfig, siteConfig } = require('./config');
const { renderArticle: renderMarkdown } = require('./render-markdown');
const { values } = parseArgs({ options: {
  ...layoutOptions(), host: { type: 'string' }, port: { type: 'string' },
} });
const dirs = layout(values);
const site = siteConfig(dirs);
const host = values.host ?? process.env.HOST ?? '127.0.0.1';
const port = Number(values.port ?? process.env.PORT ?? 3000);
const articleConfig = loadArticleConfig(dirs);
const target = articleConfig.designTarget;
const hosted = target.mode === 'hosted';
const assets = new Map([
  ['/post/article.css', [dirs.articleCss, 'text/css']],
  ['/post/article.js', [dirs.articleJs, 'text/javascript']],
]);
const shared = ['preview.css', 'review.js', 'picker.js', 'preview.js'];
if (hosted) {
  for (const [name, file] of target.assets) assets.set('/target/' + name, [file, mediaType(name)]);
} else {
  shared.push('site.css', 'site.js');
}
for (const name of shared) {
  assets.set((hosted ? '/review/' : '/assets/') + name, [join(dirs.public, name), mediaType(name)]);
}

const gallery = '/internals/design-sheets';
const sheetName = /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/;

async function sheetCard(name) {
  const document = parse(await readFile(join(dirs.designSheets, name), 'utf8'));
  const head = [...elements(document)].find(node => node.tagName === 'head');
  const tags = [...elements(head)];
  const title = tags.find(node => node.tagName === 'title');
  const description = tags.find(node => node.tagName === 'meta' && attr(node, 'name') === 'description');
  return `<li><a href="${gallery}/${name}">
    <strong>${escape(title ? textContent(title) : name)}</strong>
    <span>${escape(description ? attr(description, 'content') ?? '' : '')}</span>
    <code>${name}</code>
  </a></li>`;
}

async function designSheetPage(path) {
  if (process.env.NODE_ENV === 'production') return null;
  try {
    if (path !== gallery) {
      // Validate the raw basename before any URL decoding or normalization.
      const name = path.slice(gallery.length + 1);
      if (!sheetName.test(name)) return null;
      const file = resolve(dirs.designSheets, name);
      if (dirname(file) !== dirs.designSheets || !(await lstat(file)).isFile()) return null;
      return await readFile(file, 'utf8');
    }

    const entries = await readdir(dirs.designSheets, { withFileTypes: true });
    const names = entries.filter(entry => entry.isFile() && sheetName.test(entry.name))
      .map(entry => entry.name).sort();
    const template = await readFile(join(dirs.templates, 'design-sheets.html'), 'utf8');
    const markers = {
      SITE_NAME: escape(site.name),
      SHEET_COUNT: names.length,
      SHEET_LIST: (await Promise.all(names.map(sheetCard))).join('\n'),
      SHEETS_DIR: escape(dirs.designSheets),
    };
    return template.replace(/<!-- (SITE_NAME|SHEET_COUNT|SHEET_LIST|SHEETS_DIR) -->/g, (_, key) => markers[key]);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return null;
    throw error;
  }
}

async function readOptionalFile(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function readPost() {
  const [built, markdown, css, js] = await Promise.all([
    process.env.BLOG_PREVIEW_ARTICLE ? readFile(process.env.BLOG_PREVIEW_ARTICLE, 'utf8')
      : readOptionalFile(dirs.articleHtml),
    readOptionalFile(dirs.article),
    readOptionalFile(dirs.articleCss),
    readOptionalFile(dirs.articleJs),
  ]);
  if (markdown === null && built === null) {
    throw Object.assign(new Error('No draft or generated article.'), { code: 'ENOENT' });
  }
  if (hosted) validateFragment(built ?? '');
  const article = markdown === null ? built : renderMarkdown(markdown, built ?? '', { config: articleConfig });
  const hash = createHash('sha256').update(JSON.stringify([article, markdown, css, js]));
  if (hosted) {
    hash.update(target.fingerprint).update(target.shell);
    for (const [name, file] of [...target.assets, ...articleAssets(dirs.dist)]) {
      const { size, mtimeMs } = await lstat(file);
      hash.update(JSON.stringify([name, size, mtimeMs]));
    }
  }
  const version = hash.digest('hex');
  return { article, version, hasStyles: css !== null, hasScript: js !== null };
}

function hostedPage(base) {
  const part = name => base.split(`<!-- ${name} -->`)[1].split(`<!-- /${name} -->`)[0];
  const { shell, ends: [head, body], provides } = target;
  const linked = (attribute, name) =>
    shell.includes(`${attribute}="/target/${name}"`) || shell.includes(`${attribute}='/target/${name}'`);
  const styles = provides.styles.filter(name => !linked('href', name))
    .map(name => `<link rel="stylesheet" href="/target/${name}">`);
  const scripts = provides.scripts.filter(name => !linked('src', name))
    .map(name => `<script defer src="/target/${name}"></script>`);
  return shell.slice(0, head) + `
    <!-- ARTICLE_VERSION -->
    ${styles.join('\n')}
    <!-- POST_STYLES -->
    <link rel="stylesheet" href="/review/preview.css">
    ${scripts.join('\n')}
    <script defer src="/review/review.js"></script>
    <script defer src="/review/picker.js"></script>
    <!-- POST_SCRIPT -->
    <script defer src="/review/preview.js"></script>
  ` + shell.slice(head, body) + `
    <div id="hosted-review">${part('CONTROLS')}${part('FORMS')}</div>
  ` + shell.slice(body);
}

async function renderArticle() {
  const [{ revision, edited }, base, { article, version, hasStyles, hasScript }] = await Promise.all([
    readRevisionState(dirs),
    readFile(join(dirs.templates, 'base.html'), 'utf8'),
    readPost(),
  ]);
  const label = revision === null ? '' : `${revision}${edited ? ' · edited' : ''}`;

  return (hosted ? hostedPage(base) : base)
    .replaceAll('<!-- SITE_NAME -->', escape(site.name))
    .replace('<!-- ARTICLE_VERSION -->', `<meta name="article-version" content="${version}">`)
    .replace('<!-- REVIEW_REVISION -->', revision === null
      ? ''
      : `<span id="preview-revision" data-revision="${revision}" aria-label="Review revision ${label}"><span>Revision </span><code>${label}</code></span>`)
    .replace('<!-- POST_STYLES -->', hasStyles ? '<link rel="stylesheet" href="/post/article.css">' : '')
    .replace('<!-- POST_SCRIPT -->', hasScript ? '<script src="/post/article.js" defer></script>' : '')
    .replace('<!-- CONTENTS -->', () => site.nestedContents ? nestedContents(article) : '')
    .replace(hosted ? target.slot : '<!-- ARTICLE -->', () => article.trim());
}

function respond(request, response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': `${type}; charset=utf-8`,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}

function sendReview(request, response, status, value) {
  respond(request, response, status, 'application/json', JSON.stringify(value));
}

async function handleReview(request, response, path) {
  const localPort = server.address().port;
  const localHosts = [`${host}:${localPort}`, `localhost:${localPort}`];
  if (!localHosts.includes(request.headers.host)) {
    return sendReview(request, response, 403, { error: 'Open the review from the local preview.' });
  }

  if (request.method === 'GET' || request.method === 'HEAD') {
    const reviews = await readReviews(dirs);
    const event = path === '/review/requests' ? 'request' : 'decision';
    return sendReview(request, response, 200, [...reviews.values()].filter(review => review.event === event));
  }

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, HEAD, POST');
    return sendReview(request, response, 405, { error: 'Method not allowed.' });
  }

  if (request.headers.origin !== `http://${request.headers.host}`) {
    return sendReview(request, response, 403, { error: 'Open the review from the local preview.' });
  }

  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return sendReview(request, response, 415, { error: 'Expected a JSON decision.' });
  }

  let size = 0;
  const chunks = [];
  const maxBytes = 32_768;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= maxBytes) chunks.push(chunk);
  }
  if (size > maxBytes) return sendReview(request, response, 413, { error: 'The review is too long.' });

  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return sendReview(request, response, 400, { error: 'Could not read the decision.' });
  }

  if (path === '/review/requests') return handleRequest(request, response, input);

  if (!input || typeof input.id !== 'string' || !Number.isSafeInteger(input.revision) ||
      !choices.has(input.decision) || typeof input.feedback !== 'string' ||
      input.feedback.length > 2000 || (input.decision === 'suggest' && !input.feedback.trim())) {
    return sendReview(request, response, 400, { error: 'Choose a decision and include feedback for a revision.' });
  }

  const { article, version } = await readPost();
  const annotation = readAnnotations(article).get(input.id);
  if (input.version !== version || annotation?.revision !== input.revision) {
    return sendReview(request, response, 409, { error: 'The annotation changed. Reload to review the current version.' });
  }

  const feedback = input.decision === 'suggest' ? input.feedback.trim() : '';
  const saved = await saveDecision(annotation, input.decision, feedback, dirs);
  if (!sameAnnotation(saved.annotation, annotation)) {
    return sendReview(request, response, 409, { error: 'This proposal needs a new revision before it can be reviewed.' });
  }
  if (saved.decision !== input.decision || saved.feedback !== feedback) {
    return sendReview(request, response, 409, { error: 'This version has already been reviewed. Reload for its status.' });
  }

  return sendReview(request, response, 200, saved);
}

async function handleRequest(request, response, input) {
  const limits = { selector: 1500, tag: 80, id: 256, anchor: 256, source: 1500, text: 300, step: 20 };
  if (!input || typeof input.key !== 'string' || !/^request-[0-9a-f-]{36}$/.test(input.key) ||
      typeof input.instructions !== 'string' || !input.instructions.trim() || input.instructions.length > 1000 ||
      !input.target?.selector || !input.target?.tag ||
      Object.entries(limits).some(([field, limit]) => typeof input.target[field] !== 'string' || input.target[field].length > limit)) {
    return sendReview(request, response, 400, { error: 'Select an article element and enter a change request.' });
  }

  const { version } = await readPost();
  if (input.version !== version) {
    return sendReview(request, response, 409, { error: 'The article changed. Reload and select the element again.' });
  }

  const target = Object.fromEntries(Object.keys(limits).map(field => [field, input.target[field]]));
  const instructions = input.instructions.trim();
  const saved = await saveRequest(input.key, target, instructions, version, dirs);
  if (saved.version !== version || saved.instructions !== instructions ||
      Object.keys(limits).some(field => saved.target[field] !== target[field])) {
    return sendReview(request, response, 409, { error: 'This request is already saved. Start a new selection to add another.' });
  }
  return sendReview(request, response, 200, saved);
}

const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  if (path === '/review/decisions' || path === '/review/requests') {
    try {
      await handleReview(request, response, path);
    } catch (error) {
      console.error(error);
      sendReview(request, response, 500, { error: 'Could not load or save the review.' });
    }
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    respond(request, response, 405, 'text/plain', 'Method not allowed.');
    return;
  }

  try {
    if (path === '/review/revision') {
      const [revision, { version }] = await Promise.all([readLatestRevision(dirs), readPost()]);
      sendReview(request, response, 200, { revision: revision === null ? null : String(revision), version });
      return;
    }

    if (path === '/' || path === '/index.html') {
      respond(request, response, 200, 'text/html', await renderArticle());
      return;
    }

    if (path === gallery || path.startsWith(gallery + '/')) {
      const sheet = await designSheetPage(path);
      if (sheet === null) return respond(request, response, 404, 'text/plain', 'Page not found.');
      return respond(request, response, 200, 'text/html', sheet);
    }

    if (hosted && (path.startsWith('/assets/') || path.startsWith('/post/assets/'))) {
      const name = path.replace(/^\/(post\/)?/, '');
      const file = articleAssets(dirs.dist).get(name);
      if (file) return respond(request, response, 200, mediaType(name), await readFile(file));
    }
    const asset = assets.get(path);
    if (asset) {
      const [file, type] = asset;
      respond(request, response, 200, type, await readFile(file));
      return;
    }

    respond(request, response, 404, 'text/plain', 'Page not found.');
  } catch (error) {
    if (error.code === 'ENOENT') {
      const message = assets.has(path) ? 'Asset not found.' : 'Preview files are missing. Build current/dist/article.html first.';
      respond(request, response, 404, 'text/plain', message);
      return;
    }

    console.error(error);
    respond(request, response, 500, 'text/plain', 'Could not load the preview.');
  }
});

server.listen(port, host, () => {
  console.log(`Blog preview at http://${host}:${server.address().port}/`);
});

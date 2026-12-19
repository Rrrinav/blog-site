const { copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } = require('node:fs/promises');
const { basename, dirname, isAbsolute, join, relative, resolve, sep } = require('node:path');

const { parseArgs } = require('node:util');
const { layout, layoutOptions, workspaceDir } = require('./layout');

const { listProjects } = require('./projects');
const { loadConfig, siteConfig } = require('./config');
const { nestedContents, stripReview } = require('./article-html');
const { renderArticle, staleBlocks, staleMessage } = require('./render-markdown');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function textFromHtml(value) {
  return value
    .replace(/<br\s*\/?\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, ' ').trim();
}

function replace(template, values) {
  return template.replace(/<!-- ([A-Z_]+) -->/g, (marker, key) => {
    if (!(key in values)) throw new Error(`No value supplied for ${key}`);
    return values[key];
  });
}

function cleanPublicArticle(article, config) {
  if (config.publishAnnotations) return article;
  return stripReview(article);
}

function staticPost(template, article, { config, assetPrefix, homeHref, homeLabel, hasStyles, hasScript }) {
  const title = textFromHtml(article.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] ?? '') || config.name;
  const description = textFromHtml(article.match(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/i)?.[1] ?? '').slice(0, 240) || title;
  return replace(template, {
    SITE_NAME: escapeHtml(config.name),
    POST_TITLE: escapeHtml(title),
    POST_DESCRIPTION: escapeHtml(description),
    ASSET_PREFIX: assetPrefix,
    HOME_HREF: homeHref,
    HOME_LABEL: homeLabel,
    POST_STYLES: hasStyles ? '<link rel="stylesheet" href="./article.css">' : '',
    POST_SCRIPT: hasScript ? '<script src="./article.js" defer></script>' : '',
    CONTENTS: config.nestedContents ? nestedContents(article) : '',
    ARTICLE: article,
  });
}

async function exists(path) {
  try { await stat(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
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

async function validateSiteDir(dirs) {
  const workspace = await canonicalPath(dirs.workspace);
  const site = await canonicalPath(dirs.site);
  if (contains(site, workspace)) {
    throw new Error(`Refusing to replace ${dirs.site}: the site directory must not contain the workspace.`);
  }
  const protectedPaths = [
    dirs.projects, dirs.root, dirs.input, dirs.current, dirs.revisions, dirs.cache,
    dirs.templates, dirs.public, dirs.finalized,
    ...['scripts', 'pipeline', 'tests', 'node_modules', '.git', '.opencode'].map(name => join(dirs.workspace, name)),
    ...['package.json', 'package-lock.json', 'README.md', 'AGENTS.md', 'opencode.json', 'opencode.jsonc']
      .map(name => join(dirs.workspace, name)),
  ];
  for (const source of protectedPaths) {
    const protectedPath = await canonicalPath(source);
    if (overlaps(site, protectedPath)) {
      throw new Error(`Refusing to replace ${dirs.site}: it overlaps source path ${source}.`);
    }
  }
  try {
    const info = await stat(dirs.site);
    if (!info.isDirectory()) {
      throw new Error(`Refusing to replace ${dirs.site}: the site path is not a directory.`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return site;
}

async function buildSite(output, build, logOutput = output) {
  const parent = dirname(output);
  await mkdir(parent, { recursive: true });
  const stage = await mkdtemp(join(parent, '.site-'));
  let backup = null;
  try {
    await build(stage, logOutput);
    if (await exists(output)) {
      backup = await mkdtemp(join(parent, '.site-old-'));
      await rename(output, join(backup, 'previous'));
    }
    try {
      await rename(stage, output);
    } catch (error) {
      if (backup) {
        try {
          await rename(join(backup, 'previous'), output);
        } catch (restoreError) {
          const preserved = backup;
          backup = null;
          throw new Error(`Could not restore the previous site; it remains at ${preserved}: ${restoreError.message}`);
        }
        await rm(backup, { recursive: true, force: true });
        backup = null;
      }
      throw error;
    }
    if (backup) {
      await rm(backup, { recursive: true, force: true });
      backup = null;
    }
  } finally {
    await rm(stage, { recursive: true, force: true });
    if (backup) await rm(backup, { recursive: true, force: true });
  }
}

async function readProject(dirs) {
  if (require('./design-target').loadTarget(dirs).mode === 'hosted') {
    throw new Error(`Hosted project "${dirs.project}" cannot be published by build-site. Use npm run finalize -- --project ${dirs.project}`);
  }
  const config = siteConfig(dirs);
  const markdown = await readFile(dirs.article, 'utf8');
  const previous = await exists(dirs.articleHtml) ? await readFile(dirs.articleHtml, 'utf8') : '';
  const projectConfig = loadConfig(dirs.root);
  const html = renderArticle(markdown, previous, { strict: true, config: projectConfig });
  const [stale] = staleBlocks(markdown, html, projectConfig);
  if (stale) throw new Error(staleMessage(stale));
  const article = cleanPublicArticle(html, config).trim();
  const heading = article.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1];
  if (!heading) throw new Error(`Could not find an h1 in the article rendered from ${dirs.article}`);
  const title = textFromHtml(heading);
  const description = textFromHtml(article.match(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/i)?.[1] ?? '').slice(0, 240) || title;
  const readingMinutes = Math.max(1, Math.ceil(textFromHtml(article).split(/\s+/).length / 220));
  return { dirs, config, article, title, description, readingMinutes };
}

async function copyOptional(source, destination) {
  if (!await exists(source)) return false;
  await mkdir(join(destination, '..'), { recursive: true });
  await copyFile(source, destination);
  return true;
}

async function writeIndex(dirs, output, config, cards, projects = false) {
  await mkdir(join(output, 'assets'), { recursive: true });
  for (const asset of ['site.css', 'site.js', 'blog.css']) {
    await copyFile(join(dirs.public, asset), join(output, 'assets', asset));
  }
  const template = await readFile(join(dirs.templates, 'static-index.html'), 'utf8');
  const index = replace(projects ? template.replaceAll('>Posts<', '>Projects<') : template, {
    SITE_NAME: escapeHtml(config.name),
    SITE_DESCRIPTION: escapeHtml(config.description),
    ASSET_PREFIX: './',
    HOME_HREF: './index.html',
    POST_LIST: cards,
  });
  await writeFile(join(output, 'index.html'), index);
}

async function buildProject({ dirs, config, article, title, description, readingMinutes }, output, logOutput = output) {
  const destination = join(output, 'posts', dirs.project);
  await mkdir(destination, { recursive: true });
  const hasStyles = await copyOptional(dirs.articleCss, join(destination, 'article.css'));
  const hasScript = await copyOptional(dirs.articleJs, join(destination, 'article.js'));
  const template = await readFile(join(dirs.templates, 'static-post.html'), 'utf8');
  const page = staticPost(template, article, {
    config, assetPrefix: '../../', homeHref: '../../index.html', homeLabel: 'All posts', hasStyles, hasScript,
  });
  await writeFile(join(destination, 'index.html'), page);
  const card = `<a class="post-card" href="posts/${dirs.project}/index.html"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p><span class="post-meta">${readingMinutes} min read</span></a>`;
  await writeIndex(dirs, output, config, card);
  console.log(`Built 1 post into ${logOutput}/`);
  console.log(`  ${title} → posts/${dirs.project}/`);
}

async function main() {
  const { values } = parseArgs({ options: { ...layoutOptions(), all: { type: 'boolean' } } });
  const siteSetting = values['site-dir'] ?? process.env.BLOG_SITE_DIR;
  if (siteSetting !== undefined && !siteSetting.trim()) {
    throw new Error('The site output directory must not be empty.');
  }
  const names = listProjects(workspaceDir(values), values);
  if (!values.all && (values.project ?? process.env.BLOG_PROJECT) === undefined && names.length > 1) {
    throw new Error(`Choose a project with --project or build every project with --all: ${names.join(', ')}`);
  }
  const layouts = values.all && names.length
    ? names.map(project => layout({ ...values, project })) : [layout(values)];
  const [dirs] = layouts;
  await validateSiteDir(dirs);
  const projects = await Promise.all(layouts.map(readProject));
  await buildSite(dirs.site, async (stage, logOutput) => {
    for (const project of projects) {
      const relativeOutput = values.all ? project.dirs.project : '';
      const output = relativeOutput ? join(stage, relativeOutput) : stage;
      const display = relativeOutput ? join(logOutput, relativeOutput) : logOutput;
      await buildProject(project, output, display);
    }
    if (values.all) {
      const cards = projects.map(({ dirs, config, description }) =>
        `<a class="post-card" href="${dirs.project}/index.html"><h3>${escapeHtml(config.name)}</h3><p>${escapeHtml(config.description || description)}</p></a>`
      ).join('\n');
      await writeIndex(dirs, stage, { name: 'Projects', description: '' }, cards, true);
    }
  }, dirs.site);
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

module.exports = { staticPost, validateSiteDir, buildSite };

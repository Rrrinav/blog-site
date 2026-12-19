const { lstatSync, readFileSync, readdirSync } = require('node:fs');
const { extname, join } = require('node:path');
const { parse } = require('parse5');
const { attr, elements, parse: fragment } = require('./article-html');
const { sourceHash } = require('./source-hash');

const types = {
  '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
};
const outputs = ['article.html', 'article.css', 'article.js', 'assets/'];
const segment = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(value, keys, label) {
  check(value && typeof value === 'object' && !Array.isArray(value), `Expected a ${label} object`);
  for (const key of Object.keys(value)) check(keys.includes(key), `Unknown ${label} field "${key}"`);
}

function list(value, label) {
  check(Array.isArray(value) && value.every(s => typeof s === 'string' && s.trim()) &&
    new Set(value).size === value.length, `${label} must be an array of unique nonempty strings`);
  return value;
}

function localFile(root, name) {
  check(typeof name === 'string' && name.split('/').every(part => segment.test(part)), `Invalid local path "${name}"`);
  let path = root;
  for (const part of name.split('/')) {
    path = join(path, part);
    check(!lstatSync(path).isSymbolicLink(), `Symlink not allowed: ${path}`);
  }
  check(lstatSync(path).isFile(), `Expected a file: ${path}`);
  return path;
}

function mediaType(name) {
  const type = types[extname(name).toLowerCase()];
  check(type, `Unsupported asset type: ${name}`);
  return type;
}

function previewConfig(preview) {
  if (preview === undefined) return { shell: 'preview.html', slot: '<!-- ARTICLE -->', scripts: [] };
  if (typeof preview === 'string') {
    check(preview.trim(), 'preview must be a nonempty local path');
    return { shell: preview, slot: '<!-- ARTICLE -->', scripts: [] };
  }
  fields(preview, ['shell', 'slot', 'scripts'], 'preview');
  const shell = preview.shell ?? 'preview.html';
  check(typeof shell === 'string' && shell.trim(), 'preview.shell must be a nonempty local path');
  const slot = preview.slot ?? '<!-- ARTICLE -->';
  check(typeof slot === 'string', 'preview.slot must be a string');
  return { shell, slot, scripts: list(preview.scripts ?? [], 'preview.scripts') };
}

function rewriteTargetAssets(shell, names) {
  let result = shell;
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(\\s(?:href|src)\\s*=\\s*["'])(?:\\.\\/)?${escaped}(["'])`, 'gi');
    result = result.replace(pattern, (_, start, quote) => `${start}/target/${name}${quote}`);
  }
  return result;
}

function articleAssets(dist) {
  const files = new Map();
  function visit(folder) {
    const path = join(dist, folder);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return;
    check(stat.isDirectory(), `Expected a local directory: ${path}`);
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const name = folder + '/' + entry.name;
      check(segment.test(entry.name), `Invalid asset path: ${name}`);
      if (entry.isDirectory()) visit(name);
      else {
        mediaType(name);
        files.set(name, localFile(dist, name));
      }
    }
  }
  visit('assets');
  return files;
}

function loadTarget({ input }) {
  const file = join(input, 'design.json');
  if (!lstatSync(file, { throwIfNoEntry: false })) return { mode: 'standalone' };
  try {
    const spec = JSON.parse(readFileSync(localFile(input, 'design.json'), 'utf8'));
    fields(spec, ['schemaVersion', 'apiVersion', 'mode', 'target', 'output', 'provides', 'preview', 'documentation', 'visual'], 'design');
    check(spec.schemaVersion === 1, 'Unsupported schemaVersion. Expected 1');
    const hosted = spec.mode === 'hosted';
    check(hosted || spec.mode === 'standalone', 'Expected mode "standalone" or "hosted"');
    const format = hosted ? 'html-fragment' : 'html-document';
    if (spec.output !== undefined || hosted) {
      fields(spec.output, hosted ? ['format', 'files', 'required'] : ['format'], 'output');
      check(spec.output.format === format, `${spec.mode} requires output.format "${format}"`);
    }
    if (!hosted) {
      check(!['preview', 'documentation', 'provides', 'apiVersion', 'visual'].some(key => key in spec), 'Host resources require hosted mode');
      return spec;
    }
    check(typeof spec.target === 'string' && spec.target.trim(), 'Missing target name');
    check(typeof spec.apiVersion === 'string' && spec.apiVersion.trim(), 'Missing apiVersion string');
    const files = list(spec.output.files === undefined ? outputs : spec.output.files, 'output.files');
    check(files.includes('article.html') && files.every(name => outputs.includes(name)),
      `output.files must include article.html and only allow ${outputs.join(', ')}`);
    if (spec.output.required !== undefined) {
      const required = list(spec.output.required, 'output.required');
      check(required.includes('article.html'), 'output.required must include article.html');
      check(required.every(name => name !== 'assets/' && files.includes(name)),
        'output.required must name allowed output files');
    }
    if (spec.visual !== undefined) {
      check(typeof spec.visual === 'string' && spec.visual.trim(), 'visual must be a nonempty local path');
      localFile(input, spec.visual);
    }
    const preview = previewConfig(spec.preview);
    const provides = spec.provides === undefined ? {} : spec.provides;
    const keys = ['styles', 'scripts', 'resources', 'components', 'javascript'];
    fields(provides, keys, 'provides');
    for (const key of keys) provides[key] = list(provides[key] === undefined ? [] : provides[key], 'provides.' + key);
    provides.scripts = [...new Set([...provides.scripts, ...preview.scripts])];
    const { styles, scripts, resources, components, javascript } = provides;
    check(javascript.every(name => /^[\w$]+(?:\.[\w$]+)*$/.test(name)), 'Expected dotted JavaScript API names');
    check(!javascript.length || scripts.length, 'Declared JavaScript APIs require provides.scripts or preview.scripts');
    check(!(components.length || javascript.length) || spec.documentation, 'Provide documentation for host components and APIs');
    const docs = spec.documentation ? readFileSync(localFile(input, spec.documentation), 'utf8') : '';
    check(!spec.documentation || docs.trim(), 'Empty host documentation');
    const assets = new Map();
    for (const name of [...styles, ...scripts, ...resources]) {
      const type = mediaType(name);
      check(!assets.has(name) && (!styles.includes(name) || type === 'text/css') &&
        (!scripts.includes(name) || type === 'text/javascript'), `Invalid or duplicate host resource: ${name}`);
      assets.set(name, localFile(input, name));
    }
    let shell = readFileSync(localFile(input, preview.shell), 'utf8');
    check(/^<!--[\s\S]*-->$/.test(preview.slot), 'preview.slot must be an HTML comment');
    check(shell.split(preview.slot).length === 2, `Preview needs exactly one ${preview.slot} slot`);
    let parsed = parse(shell, { sourceCodeLocationInfo: true });
    let nodes = [...elements(parsed)];
    const containers = nodes.filter(node => node.tagName === 'article' &&
      node.childNodes?.some(child => child.nodeName === '#comment' && `<!--${child.data}-->` === preview.slot));
    check(containers.length === 1, `Preview needs one <article> containing the ${preview.slot} slot`);
    const container = containers[0];
    const containerId = attr(container, 'id');
    check(containerId === undefined || containerId === 'post-content',
      'Preview article container id must be "post-content" or omitted');
    if (containerId === undefined) {
      const at = container.sourceCodeLocation.startTag.endOffset - 1;
      shell = shell.slice(0, at) + ' id="post-content"' + shell.slice(at);
    }
    shell = rewriteTargetAssets(shell, [...styles, ...scripts, ...resources]);
    nodes = [...elements(parse(shell, { sourceCodeLocationInfo: true }))];
    const ends = ['head', 'body'].map(tag => nodes.find(node => node.tagName === tag)?.sourceCodeLocation?.endTag?.startOffset);
    check(ends.every(Number.isInteger), 'Preview needs explicit </head> and </body>');
    const fingerprint = sourceHash(JSON.stringify([
      spec.target, spec.apiVersion, ...keys.map(key => provides[key]), preview.slot,
    ]));
    return {
      ...spec, provides, files, slot: preview.slot, previewScripts: preview.scripts,
      assets, shell, ends, fingerprint,
    };
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}

function validateFragment(html) {
  check(!/<(?:!doctype\b|\/?(?:html|head|body)(?=[\s/>]))/i.test(html), 'Hosted article must be an HTML fragment without document tags');
  const parsed = fragment(html, error => {
    throw new Error(`Invalid hosted HTML at line ${error.startLine}: ${error.code}`);
  });
  for (const node of elements(parsed)) {
    check(!['article', 'main', 'nav', 'footer', 'base', 'meta', 'link', 'style'].includes(node.tagName),
      `Hosted article cannot include <${node.tagName}>. Use the host shell or article.css`);
    check(!node.attrs.some(({ name }) => /^on[a-z]+$/.test(name)), 'Use article.js for hosted event handlers');
    if (node.tagName === 'script') check(attr(node, 'type') === 'application/json' && !attr(node, 'src'),
      'Use article.js for hosted scripts');
  }
}

module.exports = { articleAssets, loadTarget, mediaType, validateFragment };

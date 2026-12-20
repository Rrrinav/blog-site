const md = require('markdown-it')({ html: false });
const { findAiBlocks, readStructuredBlock } = require('./check-ai-blocks');
const { attr, edits, elements, escape, isCard, parse, raw } = require('./article-html');
const { highlightCode, isOutput, languageLabel } = require('./highlight');
const { sourceHash } = require('./source-hash');

const defaultFence = md.renderer.rules.fence;

function fenceLanguage(token) {
  return token.info.trim().split(/\s+/)[0] ?? '';
}

function listingFence(token) {
  const language = fenceLanguage(token);
  return !language.startsWith('ai-');
}

md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  if (env.hosted || !listingFence(token)) return defaultFence(tokens, index, options, env, renderer);
  const language = fenceLanguage(token);
  const text = token.content.replace(/\n$/, '');
  const lines = text ? text.split('\n').length : 0;
  const output = isOutput(language);
  const compact = !output && lines <= 2;
  const code = `<pre tabindex="0"><code class="language-${escape(language || 'text')}">${highlightCode(text, language)}</code></pre>`;
  const copy = '<button type="button" class="copy" hidden>Copy</button>';
  const caption = `<figcaption><span>${escape(languageLabel(language))}</span>${output ? '' : copy}</figcaption>`;
  if (compact) return `<figure class="listing compact">${code}${copy}</figure>\n`;
  return `<figure class="listing${output ? ' nocopy' : ''}">${caption}${code}</figure>\n`;
};

md.renderer.rules.table_open = (_, i, options, env) => env.hosted ? '<table>\n' : '<div class="scroll" role="region" aria-label="Scrollable table" tabindex="0"><table>\n';
md.renderer.rules.table_close = (_, i, options, env) => env.hosted ? '</table>\n' : '</table></div>\n';

const originalLink = md.renderer.rules.link_open ?? ((tokens, index, options, env, renderer) =>
  renderer.renderToken(tokens, index, options));
md.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  if (env.hosted) return originalLink(tokens, index, options, env, renderer);
  const external = /^https?:\/\//i.test(token.attrGet('href'));
  token.attrSet('class', external ? 'l x' : 'l');
  if (external) {
    token.attrSet('target', '_blank');
    token.attrSet('rel', 'noopener');
  }
  return originalLink(tokens, index, options, env, renderer);
};

function readMarkdown(markdown, config = {}, { strict = false } = {}) {
  const regions = new Map();
  for (const block of findAiBlocks(markdown, { preview: !strict })) {
    if (block.startLine !== undefined) regions.set(block.startLine, block);
  }
  const lines = markdown.split(/\r?\n/);
  const env = { hosted: config.designTarget?.mode === 'hosted' };
  const tokens = md.parse(markdown, env);
  if (env.hosted && config.designTarget.provides?.components?.includes('callout')) formatCallouts(tokens);
  const pieces = [];
  for (let index = 0; index < tokens.length;) {
    const first = tokens[index];
    const region = regions.get(first.map[0]);
    if (region) {
      const { startLine, endLine, type, line, id } = region;
      const spec = readStructuredBlock(region, config);
      const source = lines.slice(startLine, endLine + 1).join('\n').trim();
      const body = [spec.data.instruction, spec.data.content].filter(Boolean).join('\n\n');
      pieces.push({ type, line, id, spec, source, body });
      do {
        index++;
      } while (index < tokens.length && (tokens[index].level || !tokens[index].map || tokens[index].map[0] <= endLine));
      continue;
    }
    let end = index + 1;
    if (first.nesting === 1) {
      while (tokens[end].level !== 0) end++;
      end++;
    }
    const source = lines.slice(...first.map).join('\n').trim();
    let type = first.type === 'fence' ? /^ai-[\w-]+(?=\s|$)/.exec(first.info.trim())?.[0] : undefined;
    // Unpaired markers remain visible as code while the author edits the draft.
    if (type === 'ai-instruction-html-begin' || type === 'ai-instruction-html-end') type = undefined;
    const piece = { first, tokens: tokens.slice(index, end), source, env, type, line: first.map[0] + 1 };
    if (type) {
      piece.body = first.content.trimEnd();
      try {
        piece.spec = readStructuredBlock({ type, lines: piece.body.split('\n') }, config);
      } catch {
        // Keep the last built component visible while an AI fence is being edited.
      }
      piece.id = piece.spec?.data.id ?? /^\s*(?:interactive|table|details) ([a-z][a-z0-9-]*)\b/.exec(piece.body)?.[1];
    }
    pieces.push(piece);
    index = end;
  }
  return pieces;
}

function assignProseAnchors(pieces, previous) {
  const fresh = pieces.filter(piece => !piece.type);
  const existing = previous.filter(node => attr(node, 'data-review-source'));
  const source = node => attr(node, 'data-review-source');
  const tag = piece => piece.first.type === 'fence'
    ? (!piece.env.hosted && listingFence(piece.first) ? 'figure' : 'pre')
    : !piece.env.hosted && piece.first.type === 'table_open' ? 'div' : piece.first.tag;
  // An unchanged sequence identifies repeated passages by position.
  if (fresh.length === existing.length && fresh.every((piece, index) =>
    existing[index].tagName === tag(piece) && source(existing[index]) === piece.source)) {
    fresh.forEach((piece, index) => { piece.old = existing[index]; });
    return;
  }
  for (const piece of fresh) {
    // A saved alert may still use the original blockquote wrapper.
    const matches = existing.filter(node => (node.tagName === tag(piece) ||
      (piece.first.type === 'blockquote_open' && tag(piece) === 'div' && node.tagName === 'blockquote')) &&
      (source(node) === piece.source || (piece.first.type === 'heading_open' && source(node) === piece.tokens[1]?.content)));
    if (matches.length === 1 && !fresh.some(other => other.old === matches[0])) piece.old = matches[0];
  }

  // A single replacement between unchanged neighbors can inherit its anchor.
  // Leave ambiguous edits unattached so a card cannot silently move to the wrong passage.
  const bounds = [-1, ...fresh.flatMap((piece, index) => piece.old ? [index] : []), fresh.length];
  for (let index = 1; index < bounds.length; index++) {
    const [left, right] = bounds.slice(index - 1, index + 1);
    if (right - left !== 2) continue;
    const start = left < 0 ? 0 : existing.indexOf(fresh[left].old) + 1;
    const end = right === fresh.length ? existing.length : existing.indexOf(fresh[right].old);
    const piece = fresh[left + 1];
    if (end - start === 1 && existing[start].tagName === tag(piece) &&
        !fresh.some(other => other.old === existing[start])) piece.old = existing[start];
  }
}

const callouts = {
  NOTE: ['note', 'Note'], TIP: ['success', 'Tip'], IMPORTANT: ['info', 'Important'],
  WARNING: ['warning', 'Warning'], CAUTION: ['error', 'Caution'],
};

function formatCallouts(tokens) {
  for (const [i, open] of tokens.entries()) {
    if (open.type !== 'blockquote_open' || tokens[i + 1]?.type !== 'paragraph_open') continue;
    const inline = tokens[i + 2];
    const marker = /^\[!([A-Z]+)\](?:\n|$)/.exec(inline.content)?.[1];
    if (!Object.hasOwn(callouts, marker)) continue;
    const [tone, label] = callouts[marker];
    const close = tokens.find((token, j) => j > i && token.level === open.level && token.type === 'blockquote_close');
    open.tag = close.tag = 'div';
    open.attrSet('class', 'callout ' + tone);
    tokens[i + 1].hidden = tokens[i + 3].hidden = true;
    // Only the fixed label is HTML. Markdown-it still escapes and formats the body.
    inline.children.splice(0, 2, { type: 'html_inline', content: '<b>' + label + '</b>' });
  }
}

function renderProse(piece, used) {
  const { first, old, source, tokens, env } = piece;
  const html = md.renderer.render(tokens, md.options, env);
  const element = parse(html).childNodes.find(node => node.tagName);
  if (!element) return html;
  const heading = /^h[1-6]$/.test(first.tag);
  const stem = heading ? (tokens[1].content.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section')
    : `passage-${sourceHash(source).slice(0, 10)}`;
  let id = attr(old ?? {}, 'id');
  if (!id) {
    id = stem;
    for (let index = 2; used.has(id); index++) id = `${stem}-${index}`;
  }
  used.add(id);
  const presentation = (old?.attrs ?? []).filter(({ name }) =>
    ['class', 'data-topic'].includes(name) && attr(element, name) === undefined);
  const attributes = [{ name: 'id', value: id }, { name: 'data-review-source', value: source }, ...presentation]
    .map(({ name, value }) => ` ${name}="${escape(value).replace(/\n/g, '&#10;')}"`).join('');
  const offset = element.sourceCodeLocation.startTag.endOffset - 1;
  return html.slice(0, offset) + attributes + html.slice(offset);
}

function matchComponents(pieces, previous, strict = false) {
  const sourceNodes = previous.childNodes.filter(node => node.tagName && !isCard(node) &&
    attr(node, 'data-review-only') === undefined);
  const selected = new Set();
  for (const piece of pieces.filter(piece => piece.type)) {
    const candidates = sourceNodes.filter(node => piece.id ? attr(node, 'id') === piece.id
      : attr(node, 'data-review-source') && piece.body.includes(attr(node, 'data-review-source')));
    // Ordinary prose can repeat examples inside an unnamed HTML region.
    const built = candidates.filter(node => attr(node, 'data-built-source') !== undefined);
    const matches = !piece.id && built.length ? built : candidates;
    if (matches.length === 1 && !selected.has(matches[0])) {
      piece.component = matches[0];
      selected.add(matches[0]);
    } else if (strict) {
      throw new Error(`Line ${piece.line}: build ${piece.id ?? piece.type} before continuing.`);
    }
  }
  return sourceNodes.filter(node => !selected.has(node));
}

function staleBlocks(markdown, articleHtml, config = {}) {
  const pieces = readMarkdown(markdown, config);
  matchComponents(pieces, parse(articleHtml));
  const hosted = config.designTarget?.mode === 'hosted';
  const stale = [];
  for (const piece of pieces) {
    if (!piece.component) continue;
    const actual = attr(piece.component, 'data-built-source');
    if (actual === undefined && !(hosted && piece.id)) continue;
    const expected = sourceHash(piece.source, config);
    if (actual !== expected) {
      const entry = { line: piece.line, block: piece.id ?? piece.type, expected, actual };
      if (hosted) entry.hosted = true;
      stale.push(entry);
    }
  }
  return stale;
}

function staleMessage({ block, line, hosted }, action = 'continuing') {
  const expectedReason = hosted ? 'its source or target capabilities changed or it lacks a fingerprint' : 'its source changed since it was built';
  return `Stale component ${block} (line ${line}): ${expectedReason}. Rebuild it before ${action}.`;
}

function renderArticle(markdown, previousHtml, { strict = false, config = {} } = {}) {
  const pieces = readMarkdown(markdown, config, { strict });
  const previous = parse(previousHtml);
  const nodes = [...elements(previous)];
  const cards = nodes.filter(isCard);
  const remaining = matchComponents(pieces, previous, strict);
  assignProseAnchors(pieces, remaining.filter(node =>
    !/^\s*(?:interactive|table|details) [a-z][a-z0-9-]*\s*$/.test(attr(node, 'data-review-source') ?? '') &&
    attr(node, 'data-built-source') === undefined));
  const used = new Set([
    ...nodes.map(node => attr(node, 'id')).filter(Boolean),
    ...pieces.map(piece => piece.id).filter(Boolean),
  ]);
  const html = pieces.map(piece => {
    if (!piece.type) return renderProse(piece, used);
    if (!piece.component) {
      return `<p data-review-only>Build ${escape(piece.id ?? piece.type)} to preview this component.</p>`;
    }
    const { startOffset, endOffset } = piece.component.sourceCodeLocation;
    const nested = cards.filter(card => card.sourceCodeLocation.startOffset > startOffset && card.sourceCodeLocation.endOffset < endOffset);
    return edits(raw(previousHtml, piece.component), nested.map(card => {
      const at = card.sourceCodeLocation;
      return [at.startOffset - startOffset, at.endOffset - startOffset, ''];
    }));
  }).join('\n\n');

  const targets = new Map([...elements(parse(html))].map(node => [attr(node, 'id'), node]));
  const oldTargets = new Map(nodes.map(node => [attr(node, 'id'), node]));
  const inserts = new Map();
  const detached = [];
  for (const card of cards) {
    const id = attr(card, 'data-target');
    const target = targets.get(id);
    const old = oldTargets.get(id);
    let copy = raw(previousHtml, card);
    const oldSource = attr(old ?? {}, 'data-review-source');
    const newSource = attr(target ?? {}, 'data-review-source');
    const changed = oldSource && newSource && oldSource !== newSource &&
      !newSource.replace(/^#{1,6}\s+/, '').startsWith(oldSource + '\n') &&
      newSource.replace(/^#{1,6}\s+/, '') !== oldSource;
    if ((!target || changed) && attr(card, 'data-review-stale') === undefined) {
      copy = copy.replace(/^<details\b/i, '<details data-review-stale');
    }
    if (target) {
      // Put the card outside the enclosing component when its target is an inner element.
      let anchor = target;
      while (anchor.parentNode?.tagName) anchor = anchor.parentNode;
      const offset = anchor.sourceCodeLocation.endOffset;
      inserts.set(offset, (inserts.get(offset) ?? '') + '\n\n' + copy);
    } else detached.push(copy);
  }
  const result = edits(html, [...inserts].map(([offset, copy]) => [offset, offset, copy]));
  const page = detached.length ? result + '\n\n' + detached.join('\n\n') + '\n' : result + '\n';
  return config.designTarget?.mode === 'hosted' ? page : withMeta(page, pieces);
}

function readingTime(html) {
  // Count prose in lists and author disclosures once, without review or example text.
  const skipped = new Set(['figure', 'pre', 'table', 'script', 'noscript', 'style', 'button']);
  function prose(node) {
    if (isCard(node) || skipped.has(node.tagName)) return '';
    if (node.nodeName === '#text') return node.value;
    const content = (node.childNodes ?? []).map(prose).join('');
    return /^(p|li|h[1-6]|summary)$/.test(node.tagName) ? ' ' + content + ' ' : content;
  }
  const words = prose(parse(html)).match(/\S+/g)?.length ?? 0;
  return Math.max(1, Math.ceil(words / 220));
}

function withMeta(html, pieces) {
  const first = pieces[0];
  if (first?.type || first?.first?.type !== 'heading_open' || first.first.tag !== 'h1') return html;
  const at = html.search(/<h1\b/i);
  if (at < 0) return html;
  return html.slice(0, at) + `<div class="meta"><span class="rt">${readingTime(html)} min read</span></div>\n` + html.slice(at);
}

module.exports = { readMarkdown, renderArticle, sourceHash, staleBlocks, staleMessage };

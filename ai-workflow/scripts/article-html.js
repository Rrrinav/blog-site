const { parseFragment, serializeOuter } = require('parse5');
const escape = require('markdown-it')().utils.escapeHtml;

function parse(html, onParseError) {
  return parseFragment(html, { sourceCodeLocationInfo: true, onParseError });
}

function* elements(node) {
  for (const child of (node.content ?? node).childNodes ?? []) {
    if (!child.tagName) continue;
    yield child;
    yield* elements(child);
  }
}

function attr(node, name) {
  return node.attrs?.find(attribute => attribute.name === name)?.value;
}

function hasClass(node, name) {
  return attr(node, 'class')?.split(/\s+/).includes(name);
}

function isCard(node) {
  return node.tagName === 'details' && hasClass(node, 'annotation');
}

function textContent(node) {
  return node.value ?? (node.childNodes ?? []).map(textContent).join('');
}

function raw(html, node) {
  const { startOffset, endOffset } = node.sourceCodeLocation;
  return html.slice(startOffset, endOffset);
}

function edits(html, changes) {
  for (const [start, end, value] of changes.sort((a, b) => b[0] - a[0])) {
    html = html.slice(0, start) + value + html.slice(end);
  }
  return html;
}

function stripReview(html) {
  const stripNode = node => {
    node.childNodes = (node.childNodes ?? []).filter(child => !isCard(child) &&
      !hasClass(child, 'annotation-data') && attr(child, 'data-review-only') === undefined);
    for (const child of node.childNodes) {
      if (child.attrs) child.attrs = child.attrs.filter(({ name }) => !name.startsWith('data-review-') && name !== 'data-built-source');
      if (child.tagName) stripNode(child.content ?? child);
    }
  };
  const article = parse(html);
  stripNode(article);
  return article.childNodes.map(node => serializeOuter(node)).join('');
}

function stripReviewCards(html) {
  const stripNode = node => {
    node.childNodes = (node.childNodes ?? []).filter(child => !isCard(child) &&
      !hasClass(child, 'annotation-data') && attr(child, 'data-review-only') === undefined);
    for (const child of node.childNodes) {
      if (child.attrs) child.attrs = child.attrs.filter(({ name }) => name !== 'data-review-stale');
      if (child.tagName) stripNode(child.content ?? child);
    }
  };
  const article = parse(html);
  stripNode(article);
  return article.childNodes.map(node => serializeOuter(node)).join('');
}

// Only direct article headings belong in the index. Disclosures own their subheadings.
function nestedContents(article) {
  const sections = [];
  for (const heading of parse(article).childNodes) {
    if (!['h2', 'h3'].includes(heading.tagName) || !attr(heading, 'id')) continue;
    const link = '<a href="#' + escape(attr(heading, 'id')) + '">' + escape(textContent(heading)) + '</a>';
    if (heading.tagName === 'h2' || !sections.length) sections.push({ link, children: [] });
    else sections.at(-1).children.push('<li>' + link + '</li>');
  }
  if (!sections.length) return '';
  return '<ul>' + sections.map(({ link, children }) =>
    '<li>' + link + (children.length ? '<ul>' + children.join('') + '</ul>' : '') + '</li>').join('') + '</ul>';
}

module.exports = {
  nestedContents,
  attr, edits, elements, escape, hasClass, isCard, parse, raw, stripReview, stripReviewCards, textContent,
};

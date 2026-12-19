const assert = require('node:assert/strict');
const { Script } = require('node:vm');
const { serializeOuter } = require('parse5');
const { attr, edits, elements, escape, hasClass, isCard, parse, raw, textContent } = require('./article-html');
const { readAnnotations } = require('./review-log');
const { sourceHash } = require('./source-hash');

function component(article, id) {
  const nodes = parse(article).childNodes.filter(node => node.tagName && attr(node, 'id') === id);
  if (nodes.length !== 1) throw new Error(`Expected one top-level component with id="${id}".`);
  return nodes[0];
}

function validateCandidate(candidate, piece, config = {}) {
  const errors = [];
  const parsed = parse(candidate, error => errors.push(error.code));
  const wrapper = component(candidate, piece.id);
  assert.equal(raw(candidate, wrapper), candidate.trim(), 'Supply only one complete component wrapper.');
  assert.deepEqual(errors, [], 'The candidate HTML must parse without errors.');
  for (const node of elements(parsed)) {
    assert.ok(!isCard(node) && !hasClass(node, 'annotation-data'), 'Review cards are carried over from the live article.');
    if (node.tagName !== 'script') continue;
    const type = attr(node, 'type');
    assert.equal(attr(node, 'src'), undefined, 'Use an inline component script or the existing post runtime.');
    if (type === 'application/json') JSON.parse(textContent(node));
    else {
      assert.ok(!type || type === 'text/javascript', 'Use a classic inline script for the standalone export.');
      new Script(textContent(node), { filename: `${piece.id}.js` });
    }
  }
  const block = config.blocks && Object.hasOwn(config.blocks, piece.id) ? config.blocks[piece.id] : undefined;
  block?.validate?.(wrapper, piece);
  const { data, type } = piece.spec;
  if (type === 'ai-table' && data.rows) {
    const rows = [...elements(wrapper)].filter(node => node.tagName === 'tbody')
      .flatMap(body => body.childNodes.filter(node => node.tagName === 'tr')
        .map(row => row.childNodes.filter(cell => ['td', 'th'].includes(cell.tagName)).map(cell => textContent(cell).trim())));
    assert.deepEqual(rows, data.rows, 'Table rows must match the Markdown.');
  }
  return wrapper;
}

function comparable(wrapper) {
  wrapper.attrs = wrapper.attrs.filter(({ name }) => !['data-review-source', 'data-built-source'].includes(name));
  for (const node of elements(wrapper)) {
    if (node.tagName === 'script' && attr(node, 'type') === 'application/json' && node.childNodes.length === 1) {
      try {
        node.childNodes[0].value = JSON.stringify(JSON.parse(textContent(node)));
      } catch {
        // A replacement can repair invalid data in the old component.
      }
    }
  }
  return serializeOuter(wrapper);
}

function replaceBlock(article, piece, candidate, config = {}) {
  const previous = component(article, piece.id);
  const next = validateCandidate(candidate, piece, config);
  const { startOffset, endOffset } = previous.sourceCodeLocation;
  const { startTag } = next.sourceCodeLocation;
  const source = piece.type === 'ai-instruction-html'
    ? piece.spec.data.instruction.split('\n', 1)[0].trim()
    : piece.body.split('\n').find(line => line.trim() && !line.trimStart().startsWith('#')).trim();
  const oldAttrs = ['data-review-source', 'data-built-source'].flatMap(name => {
    const location = next.sourceCodeLocation.attrs?.[name];
    if (!location) return [];
    let start = location.startOffset;
    while (/\s/.test(candidate[start - 1])) start--;
    return [[start, location.endOffset, '']];
  });
  const replacement = edits(candidate, [
    ...oldAttrs,
    [startTag.endOffset - 1, startTag.endOffset - 1,
      ` data-review-source="${escape(source)}" data-built-source="${sourceHash(piece.source, config)}"`],
  ]).trim();
  const oldIds = new Set([previous, ...elements(previous)].map(node => attr(node, 'id')).filter(Boolean));
  const builtFrom = attr(previous, 'data-built-source');
  const changed = comparable(previous) !== comparable(next) ||
    (builtFrom !== undefined && builtFrom !== sourceHash(piece.source, config));
  const merged = edits(article, [[startOffset, endOffset, replacement]]);
  const nodes = [...elements(parse(merged))];
  const ids = new Set();
  for (const node of nodes) {
    const id = attr(node, 'id');
    if (!id) continue;
    assert.ok(!ids.has(id), `Duplicate element id="${id}".`);
    ids.add(id);
  }
  const cardEdits = [];
  for (const card of nodes.filter(isCard)) {
    const target = attr(card, 'data-target');
    if (!oldIds.has(target)) continue;
    assert.ok(ids.has(target), `Preserve id="${target}" so review card ${attr(card, 'id')} stays attached.`);
    if (changed && attr(card, 'data-review-stale') === undefined) {
      const offset = card.sourceCodeLocation.startTag.endOffset - 1;
      cardEdits.push([offset, offset, ' data-review-stale']);
    }
  }
  const result = edits(merged, cardEdits);
  assert.deepEqual(readAnnotations(result), readAnnotations(article), 'A block build must preserve all review records.');
  return result;
}

module.exports = { component, replaceBlock };

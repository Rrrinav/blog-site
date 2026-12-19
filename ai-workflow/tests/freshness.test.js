const test = require('node:test');
const assert = require('node:assert/strict');
const { readMarkdown, renderArticle, sourceHash, staleBlocks } = require('../scripts/render-markdown');
const { replaceBlock } = require('../scripts/build-block');
const { readAnnotations } = require('../scripts/review-log');

const region = '~~~ai-instruction-html-begin\nFold this\n~~~\nText\n~~~ai-instruction-html-end\n~~~';
const named = region.replace('begin', 'begin fold');
const wrapper = '<details id="fold"></details>';

test('replacement records the exact source and edits report both hashes and the current line', () => {
  const saved = replaceBlock(wrapper, readMarkdown(named)[0], wrapper);
  assert.deepEqual(staleBlocks(named, saved), []);
  const edited = named.replace('Text', 'Edited text');
  assert.deepEqual(staleBlocks('# Title\n\n' + edited, saved), [
    { block: 'fold', line: 3, actual: sourceHash(named), expected: sourceHash(edited) },
  ]);
});

test('unnamed regions and plain fences match unique top-level excerpts in source order', () => {
  const plain = '~~~ai-sketch\nDraw this\n~~~';
  const fold = '<details data-review-source="Fold this" data-built-source="old"></details>';
  const sketch = '<div data-review-source="Draw" data-built-source=""></div>';
  assert.deepEqual(staleBlocks(region + '\n' + plain, sketch + fold), [
    { block: 'ai-instruction-html', line: 1, actual: 'old', expected: sourceHash(region) },
    { block: 'ai-sketch', line: 7, actual: '', expected: sourceHash(plain) },
  ]);
  assert.deepEqual(staleBlocks(region, fold + fold), []);
  assert.deepEqual(staleBlocks(region, '<section>' + fold + '</section>'), []);
});

test('missing and legacy wrappers have no fingerprint to check', () => {
  assert.deepEqual(staleBlocks(named, ''), []);
  assert.deepEqual(staleBlocks(named, wrapper), []);
});

test('review cards and review-only nodes cannot match by ID or excerpt', () => {
  for (const attrs of ['class="annotation"', 'data-review-only']) {
    const review = `<details ${attrs} id="fold" data-review-source="Fold this" data-built-source="old"></details>`;
    for (const draft of [region, named]) {
      assert.deepEqual(staleBlocks(draft, review), []);
      assert.throws(() => renderArticle(draft, review, { strict: true }), /Line 1: build/);
    }
  }
});

test('heading IDs can be annotation targets while review keys remain strict', () => {
  function read(target, id = 'note') {
    const note = { id, target, revision: 1, kind: 'text', source: 'Text', reason: 'Check', proposal: 'Edit' };
    return readAnnotations(`<script type="application/json" class="annotation-data">${JSON.stringify(note)}</script>`);
  }
  for (const target of ['1-compilation', 'the-verifier', '编译']) {
    assert.equal(read(target).get('note').target, target);
  }
  for (const target of ['', ' ', 'a b', 'a\nb', null, 1]) {
    assert.throws(() => read(target), /Invalid or duplicate annotation/);
  }
  assert.throws(() => read('fold', '1-compilation'), /Invalid or duplicate annotation/);
});

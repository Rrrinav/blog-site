const test = require('node:test');
const assert = require('node:assert/strict');
const { checkDraft, findAiBlocks, readStructuredBlock } = require('../scripts/check-ai-blocks');
const { readMarkdown, renderArticle, sourceHash } = require('../scripts/render-markdown');
const { component, replaceBlock } = require('../scripts/build-block');
const { attr, parse, textContent } = require('../scripts/article-html');

const begin = '```ai-instruction-html-begin';
const end = '```ai-instruction-html-end\n```';
const instruction = 'Generate the below content in such a way that this is will be collapsed (like code folds) with text:\n' +
  '"If you want to read what we did above, in detail ."';
const content = [
  '### 1. Compilation', '', '```bash', 'clang -O2', '```', '',
  '~~~~md', '~~~', end, '~~~~~', '',
  '````md', end, '````', '',
  '```ai-table', '{bad json}', '```', '',
  '| Flag | Purpose |', '|---|---|', '| `-O2` | Optimise |',
].join('\n');
const region = [begin, instruction, '```', '', content, '', end].join('\n');
const named = region.replace(begin, begin + ' fold-1');
const type = 'ai-instruction-html';

test('one region preserves nested examples and raw line bounds', () => {
  const markdown = 'Before\n\n' + region + '\nAfter';
  const blocks = [...findAiBlocks(markdown.replaceAll('\n', '\r\n'))];
  assert.deepEqual(blocks, [{
    type, line: 3, startLine: 2, endLine: region.split('\n').length + 1,
    lines: instruction.split('\n'), content: ['', ...content.split('\n'), ''], id: undefined,
  }]);
  const spec = { type, data: { instruction, content } };
  assert.deepEqual(readStructuredBlock(blocks[0]), spec);
  assert.deepEqual(checkDraft(markdown), { compiled: [spec], plain: 0 });
});

test('empty content and a tilde opener need only an instruction', () => {
  const markdown = ['~~~ai-instruction-html-begin', '  Fold this  ', '~~~~', end].join('\n');
  assert.deepEqual(checkDraft(markdown).compiled, [{ type, data: { instruction: 'Fold this', content: '' } }]);
  assert.equal(readMarkdown(markdown)[0].body, 'Fold this');
});

test('invalid regions report their source line and preview as code', () => {
  const open = [begin, 'Fold', '```'].join('\n');
  for (const [input, error] of [
    [begin + '\nFold', /line 2: unclosed .*begin fence/],
    [open + '\nText', /line 2: unclosed ai-instruction-html block/],
    [end, /line 2: .*without a matching begin/],
    [open + '\n' + end.replace('\n', '\ntext\n'), /line 5: .*must be empty/],
    [open + '\n' + end.replace('\n', ' extra\n'), /line 5: invalid/],
    [open + '\n```ai-instruction-html-end', /line 5: unclosed/],
    [open.replace(begin, begin + ':id') + '\n' + end, /line 2: invalid/],
    [open.replace(begin, begin + ' a b') + '\n' + end, /line 2: invalid/],
    [open.replace(begin, begin + ' Bad_id') + '\n' + end, /line 2: invalid/],
    [open.replace('Fold', '  ') + '\n' + end, /line 2: empty/],
  ]) {
    const draft = '\n' + input;
    assert.throws(() => checkDraft(draft), error);
    assert.throws(() => renderArticle(draft, '', { strict: true }), error);
    const preview = renderArticle(draft, '');
    assert.match(preview, /<code class="language-ai-instruction-html-(begin|end)">/);
    assert.doesNotMatch(preview, /data-review-only/);
  }
});

test('regular structured and plain fences keep their shape and order', () => {
  const table = '```ai-table\n{"id":"flags"}\n```';
  const plain = '~~~ai-sketch\nDraw a diagram\n~~~';
  const draft = [table, named, plain].join('\n');
  const [first, middle, last] = [...findAiBlocks(draft)];
  assert.deepEqual(first, { marker: '```', type: 'ai-table', line: 1, lines: ['{"id":"flags"}'] });
  assert.equal(middle.id, 'fold-1');
  assert.equal(last.type, 'ai-sketch');
  assert.deepEqual(checkDraft(draft), {
    compiled: [{ type: 'ai-table', data: { id: 'flags' } }, { type, data: { instruction, content, id: 'fold-1' } }],
    plain: 1,
  });
  assert.deepEqual(readMarkdown(draft).map(piece => piece.type), ['ai-table', type, 'ai-sketch']);
  assert.throws(() => checkDraft(draft.replace('fold-1', 'flags')), /line 4 .*duplicate block id/);
});

test('one piece spans the whole source and resumes at the following heading', () => {
  const pieces = readMarkdown('Before\n\n' + named + '\n## After');
  assert.equal(pieces.length, 3);
  assert.equal(pieces[0].source, 'Before');
  assert.equal(pieces[2].source, '## After');
  const piece = pieces[1];
  assert.equal(piece.type, type);
  assert.equal(piece.line, 3);
  assert.equal(piece.id, 'fold-1');
  assert.equal(piece.source, named);
  assert.equal(piece.body, instruction + '\n\n' + content);
  assert.deepEqual(piece.spec, checkDraft(named).compiled[0]);
});

test('saved components match by excerpt or explicit ID without duplicating prose', () => {
  for (const [draft, attrs] of [
    [region, 'data-review-source="Generate the below content"'],
    [region, 'data-review-source="### 1. Compilation"'],
    [named, 'id="fold-1" data-review-source="outdated"'],
  ]) {
    const saved = '<details ' + attrs + '><summary>Read</summary>1. Compilation</details>';
    assert.equal(renderArticle(draft, saved, { strict: true }).trim(), saved);
  }
});

test('missing or unrelated saved components use normal placeholders and strict errors', () => {
  for (const saved of ['', '<details data-review-source="unrelated"></details>']) {
    assert.match(renderArticle(region, saved), /data-review-only>Build ai-instruction-html /);
    assert.throws(() => renderArticle('\n' + region, saved, { strict: true }), /Line 2: build ai-instruction-html before continuing/);
  }
  assert.throws(() => renderArticle(named, '', { strict: true }), /Line 1: build fold-1 /);
});

test('replacement hashes both fences and content, preserves review records and is repeatable', () => {
  const [piece] = readMarkdown(named);
  const record = JSON.stringify({ id: 'note', target: 'fold-1', revision: 1, kind: 'interactive',
    source: 'Fold', reason: 'Check copy', proposal: 'Expand' });
  const card = '<details class="annotation" id="note" data-target="fold-1">' +
    '<script type="application/json" class="annotation-data">' + record + '</script></details>';
  const article = '<p>Before</p><details id="fold-1">Old</details>' + card + '<p>After</p>';
  const candidate = '<details id="fold-1"><summary>Read</summary>New</details>';
  const result = replaceBlock(article, piece, candidate);
  const wrapper = component(result, 'fold-1');
  assert.equal(attr(wrapper, 'data-review-source'), instruction.split('\n')[0]);
  assert.equal(attr(wrapper, 'data-built-source'), sourceHash(named));
  assert.equal(textContent(parse(result)), 'BeforeReadNew' + record + 'After');
  assert.match(result, /class="annotation" id="note" data-target="fold-1" data-review-stale/);
  assert.equal(replaceBlock(result, piece, candidate), result);
});

test('a heading-like instruction can be the entire source of a replacement', () => {
  const [piece] = readMarkdown([begin + ' fold', '# Title & notes', '```', end].join('\n'));
  const candidate = '<details id="fold"><summary>Title</summary></details>';
  const result = replaceBlock(candidate, piece, candidate);
  assert.equal(attr(component(result, 'fold'), 'data-review-source'), '# Title & notes');
});

test('a stray marker leaves other valid regions available in preview', () => {
  const preview = renderArticle(end + '\n' + named, '<details id="fold-1">Saved</details>');
  assert.match(preview, /language-ai-instruction-html-end/);
  assert.match(preview, /<details id="fold-1">Saved<\/details>/);
  assert.doesNotMatch(preview, /data-review-only/);
});

test('rebuilding an unnamed fold preserves code anchors when examples recur outside it', () => {
  const code = '```bash\nclang -O2\n```';
  const draft = [code, 'Between examples', code, region].join('\n\n');
  const saved = '<details data-review-source="Generate the below content" data-built-source="' +
    sourceHash(region) + '"></details>';
  const html = renderArticle(draft, saved, {strict: true});
  assert.equal(renderArticle(draft, html, {strict: true}), html);
});

test('unchanged consecutive repeated passages retain their review IDs', () => {
  const markdown = 'Start\n\nRepeat\n\nRepeat\n\nEnd';
  const first = renderArticle(markdown, '');
  assert.equal(renderArticle(markdown, first), first);
});

test('reading time counts prose in disclosures and lists without counting example code', () => {
  const words = 'word '.repeat(115);
  const draft = '# Title\n\n- ' + words + '\n\n' + named;
  const fold = '<details id="fold-1"><summary>Read more</summary><p>' + words +
    '</p><pre>' + words.repeat(5) + '</pre></details>';
  assert.match(renderArticle(draft, fold), />2 min read</);
});

test('the static contents tree escapes labels and omits headings in disclosures', () => {
  const { nestedContents } = require('../scripts/article-html');
  const article = '<h1>Title</h1><h2 id="a">A &amp; B</h2><h3 id="c"><code>C</code></h3>' +
    '<details><h3 id="d">D</h3></details>';
  assert.equal(nestedContents(article), '<ul><li><a href="#a">A &amp; B</a><ul><li><a href="#c">C</a></li></ul></li></ul>');
});

test('listing highlighting preserves source and distinguishes constants from macros', () => {
  const { highlightCode } = require('../scripts/highlight');
  const code = 'MACRO("xy")\nreturn VALUE; // <test>';
  const html = highlightCode(code, 'c');
  assert.match(html, /class="tk-k">MACRO/);
  assert.match(html, /class="tk-n">VALUE/);
  assert.equal(textContent(parse(html)), code);
  assert.doesNotMatch(highlightCode(code, 'text'), /<span/);
});

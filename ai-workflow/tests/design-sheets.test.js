const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { parse } = require('parse5');
const { attr, elements, hasClass, textContent } = require('../scripts/article-html');

const folder = join(__dirname, '..', 'design_sheets_examples');
const files = [
  'brutalist-lab-report.html', 'kernel-notes.html', 'research-lab.html',
  'spec-sheet.html', 'systems-journal.html',
];
const headings = [
  'Tokens', 'Type', 'Layout', 'Components', 'Review states',
  'Accessibility and motion', 'Build contract',
];

test('the gallery contains exactly the five design sheets', () => {
  assert.deepEqual(readdirSync(folder).sort(), files);
});

for (const file of files) {
  test(file, () => {
    const html = readFileSync(join(folder, file), 'utf8');
    assert.ok(html.startsWith('<!doctype html>'));
    assert.equal(html.match(/<!doctype\b/gi).length, 1);
    const lines = html.trimEnd().split('\n').length;
    assert.ok(lines >= 250 && lines <= 600, `${lines} lines`);

    const errors = [];
    const document = parse(html, { sourceCodeLocationInfo: true, onParseError: e => errors.push(e) });
    assert.deepEqual(errors, []);
    const nodes = [...elements(document)];
    const tags = tag => nodes.filter(n => n.tagName === tag);
    assert.deepEqual(tags('h2').map(textContent), headings);
    assert.equal(attr(tags('html')[0], 'lang'), 'en');
    assert.equal(tags('style').length, 1);
    assert.equal(tags('link').length, 0);
    assert.equal(tags('img').length, 0);
    for (const node of nodes) {
      for (const key of ['src', 'href']) {
        const value = attr(node, key);
        if (value !== undefined) assert.match(value, /^#/);
      }
    }
    assert.doesNotMatch(html, /@import|@font-face|;base64\s*,|url\s*\(\s*['"]?(?:https?:)?\/\//i);
    const css = textContent(tags('style')[0]);
    const tokens = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
    const uses = new Set([...html.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]));
    assert.ok(tokens.size >= 12);
    assert.deepEqual(uses, tokens);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.ok(tags('details').some(n => hasClass(n, 'annotation')));
    assert.ok(nodes.some(n => hasClass(n, 'review-actions')));
    assert.deepEqual(nodes.map(n => attr(n, 'data-review-step')).filter(Boolean), ['1', '2', '3']);

    const examples = tags('details').filter(n => hasClass(n, 'source'));
    assert.equal(examples.length, 7);
    for (const example of examples) {
      const heading = tags('h3').filter(h => h.sourceCodeLocation.endOffset <= example.sourceCodeLocation.startOffset).at(-1);
      const sample = html.slice(heading.sourceCodeLocation.endOffset, example.sourceCodeLocation.startOffset).trim();
      const code = [...elements(example)].find(n => n.tagName === 'code');
      assert.equal(textContent(code), sample);
    }
  });
}

test('each pair of palettes shares at most half of the smaller palette', () => {
  const palettes = new Map();
  for (const file of files) {
    const html = readFileSync(join(folder, file), 'utf8');
    const colors = new Set([...html.matchAll(/--[\w-]+:\s*#([\da-f]{3,8})\b/gi)].map(m => m[1].toLowerCase()));
    assert.ok(colors.size >= 4);
    for (const [name, other] of palettes) {
      const shared = [...colors].filter(color => other.has(color));
      assert.ok(shared.length <= Math.min(colors.size, other.size) / 2, `${file} and ${name}: ${shared}`);
    }
    palettes.set(file, colors);
  }
});

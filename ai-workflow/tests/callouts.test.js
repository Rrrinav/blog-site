const test = require('node:test');
const assert = require('node:assert/strict');
const { renderArticle } = require('../scripts/render-markdown');
const { parse, textContent } = require('../scripts/article-html');

test('Hosted callouts preserve review anchors, nested formatting and ordinary quotes', () => {
  const draft = '> [!WARNING]\n> Check `lo` & <input>.\n\n1. Item\n\n   > [!NOTE]\n   > *Nested*\n\n> Ordinary quote';
  const config = { designTarget: { mode: 'hosted', provides: { components: [] } } };
  const saved = renderArticle(draft, '', { config });
  assert.match(saved, /<blockquote/);
  config.designTarget.provides.components.push('callout');
  const html = renderArticle(draft, saved, { config });
  assert.equal(html.match(/id="([^"]+)"/)[1], saved.match(/id="([^"]+)"/)[1]);
  assert.match(html, /<b>Warning<\/b>Check <code>lo<\/code> &amp; &lt;input&gt;/);
  assert.match(html, /<b>Note<\/b><em>Nested<\/em>/);
  assert.doesNotMatch(textContent(parse(html)), /\[!/);
  assert.equal(html.match(/<blockquote/g).length, 1);
  assert.equal(renderArticle(draft, html, { config }), html);
});

const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { parseArgs } = require('node:util');
const { findAiBlocks, readStructuredBlock } = require('./check-ai-blocks');
const { articleConfig } = require('./config');
const { until, withPreview } = require('./preview-browser');
const { traceModel } = require('./traces');
const { layout, layoutOptions } = require('./layout');
const { staleBlocks, staleMessage } = require('./render-markdown');
const { readAnnotations } = require('./review-log');

async function checkDocument(page, target) {
  const duplicates = await page.evaluate(() => {
    const seen = new Set();
    const repeated = new Set();
    for (const { id } of document.querySelectorAll('[id]')) {
      if (!id) continue;
      if (seen.has(id)) repeated.add(id);
      seen.add(id);
    }
    return [...repeated];
  });
  assert.equal(duplicates.length, 0, `Duplicate document IDs: ${duplicates.join(', ')}`);

  if (target.mode === 'hosted') {
    const missing = await page.evaluate(({ javascript, styles }) => {
      const absent = javascript.filter(name => name.split('.').reduce((api, key) => api?.[key], window) == null);
      for (const name of styles) {
        if (!document.querySelector(`link[href="/target/${name}"]`)?.sheet) absent.push(name);
      }
      return absent;
    }, target.provides);
    assert.equal(missing.length, 0, `Missing hosted APIs or styles: ${missing.join(', ')}`);
    return;
  }

  const problem = await page.evaluate(() => {
    for (const code of document.querySelectorAll('#post-content pre > code')) {
      const pre = code.parentElement;
      const parent = getComputedStyle(pre);
      const style = getComputedStyle(code);
      const block = code.id || pre.id || code.textContent.trim().slice(0, 60) || '(empty)';
      if (style.fontSize !== parent.fontSize) return `${block}: font size ${style.fontSize} differs from pre ${parent.fontSize}`;
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        for (const property of [`border${side}Width`, `padding${side}`]) {
          if (style[property] !== '0px') return `${block}: expected zero ${property}, got ${style[property]}`;
        }
      }
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== parent.backgroundColor) {
        return `${block}: separate code background ${style.backgroundColor}`;
      }
    }
    return null;
  });
  assert.equal(problem, null, `Fenced code block ${problem}`);
}

async function checkCards(page, cards, markdown) {
  const seen = await page.evaluate(() => [...document.querySelectorAll('#post-content details.annotation')].map(card => ({
    id: card.id,
    target: card.dataset.target,
    hasTarget: !!document.getElementById(card.dataset.target),
    detached: card.hasAttribute('data-review-stale') && !document.getElementById(card.dataset.target),
    open: card.open,
    buttons: [...card.querySelectorAll('.review-actions button')].map(button => button.textContent.trim()),
  })));
  assert.equal(seen.length, cards.size, 'All annotation records must render as review cards.');
  const byId = new Map(seen.map(card => [card.id, card]));
  for (const [id, note] of cards) {
    assert.deepEqual(byId.get(id), {
      id, target: note.target, hasTarget: !byId.get(id)?.detached, detached: byId.get(id)?.detached,
      open: false, buttons: ['Accept', 'Suggest changes', 'Reject'],
    }, `Review card ${id} must retain its target and controls.`);
  }
  const sources = await page.evaluate(() => [...document.querySelectorAll('#post-content [data-review-source]')]
    .map(element => [element.id, element.dataset.reviewSource]));
  for (const [id, source] of sources) {
    assert.ok(source && markdown.includes(source), `Review anchor ${id} must refer to the current Markdown.`);
  }
  console.log(`PASS ${cards.size} review cards render with their targets and controls.`);
}

function interactiveBriefs(markdown, config) {
  return [...findAiBlocks(markdown)]
    .map(block => readStructuredBlock(block, config))
    .filter(spec => spec?.type === 'ai-interactive')
    .map(spec => spec.data);
}

async function checkPreview(options, workspace, markdown, cards, specs, traces, config) {
  await withPreview(workspace, options, async (page, base) => {
    const viewport = (width, dpr) => page.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: dpr, mobile: false });
    const navigate = async url => {
      const navigation = await page.command('Page.navigate', { url });
      assert.ok(!navigation.errorText, navigation.errorText);
      await until(() => page.evaluate(expected => location.href === expected && document.readyState === 'complete', url), 'The preview page did not finish loading.');
    };
    const layout = async (width, dpr) => {
      await viewport(width, dpr);
      await until(() => page.evaluate((w, ratio) => innerWidth === w && devicePixelRatio === ratio, width, dpr), `Viewport did not switch to ${width}px at ${dpr}×.`);
      await until(() => page.evaluate(() => document.fonts.status === 'loaded'), 'Preview fonts did not finish loading.');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.equal(overflow, 0, `Page overflow at ${width}px (${dpr}×): ${overflow}px.`);
    };

    if (config.checks?.beforeNavigate) await config.checks.beforeNavigate(page);
    await viewport(1200, 1);
    await navigate(base);
    assert.ok(await page.evaluate(() => document.querySelector('#post-content')?.textContent.trim()), 'The preview must render the article.');
    if (options.block) {
      assert.ok(await page.evaluate(id => !!document.getElementById(id), options.block), 'The selected block must render.');
    }
    await layout(1200, 1);
    await checkDocument(page, config.designTarget);
    await checkCards(page, cards, markdown);
    if (config.checks?.verify) {
      await config.checks.verify({ page, base, options, markdown, cards, specs, traces, navigate, viewport, layout });
    }

    const widths = [1920, 1440, 1024, 768, 540, 400, 375, 360, 320];
    for (const width of widths) await layout(width, 1);
    for (const width of [400, 320]) await layout(width, 2);
    assert.ok(await page.evaluate(() => {
      const folds = [...document.querySelectorAll('#post-content details:not(.annotation)')];
      const original = folds.map(fold => fold.open);
      try {
        for (const fold of folds) fold.open = true;
        return document.documentElement.scrollWidth === document.documentElement.clientWidth;
      } finally {
        folds.forEach((fold, index) => { fold.open = original[index]; });
      }
    }), 'The preview must fit at 320px with article disclosures expanded.');
    console.log(`PASS Page overflow 0px at 1200,${widths.join(',')}px (1×), 400,320px (2×), including expanded disclosures at 320px (2×).`);
  });
}

async function verifyPreview(options = {}) {
  const dirs = layout(options);
  const { workspace, article, articleHtml } = dirs;
  const config = articleConfig(dirs);
  const [markdown, html] = await Promise.all([
    readFile(article, 'utf8'),
    readFile(options.article ?? articleHtml, 'utf8'),
  ]);
  if (config.designTarget.mode === 'hosted') require('./design-target').validateFragment(html);
  const stale = staleBlocks(markdown, html, config).find(entry => !options.block || entry.block === options.block);
  if (stale) assert.fail(staleMessage(stale, 'checking'));
  const cards = readAnnotations(html);
  if (options.before) {
    const before = readAnnotations(await readFile(options.before, 'utf8'));
    for (const [id, note] of before) assert.deepEqual(cards.get(id), note, `A rebuild removed or changed review card ${id}.`);
    console.log(`PASS All ${before.size} baseline review cards survived the rebuild.`);
  }
  const specs = interactiveBriefs(markdown, config);
  const traces = specs.filter(spec => spec.trace).map(spec => [spec.id, traceModel(spec, config.traces)]);
  await checkPreview(options, workspace, markdown, cards, specs, traces, config);
}

async function main() {
  const { values } = parseArgs({ options: {
    ...layoutOptions(), before: { type: 'string' }, browser: { type: 'string' },
    'no-sandbox': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node scripts/check-preview.js [--workspace DIR] [--project SLUG] [--before ARTICLE.html] [--browser PATH] [--no-sandbox]');
    return;
  }

  await verifyPreview(values);
}

if (require.main === module) main().catch(error => {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
});

module.exports = { verifyPreview };

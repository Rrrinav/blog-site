const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { configForArticle } = require('./config');

function deriveTrace(spec, traces = {}) {
  if (!spec.trace) return null;
  if (!Object.hasOwn(traces, spec.trace)) throw new Error(`Unknown trace type ${spec.trace}`);
  const trace = traces[spec.trace];
  return typeof trace === 'function' ? trace(spec) : trace.derive(spec);
}

function traceModel(spec, traces = {}) {
  const steps = deriveTrace(spec, traces);
  if (!steps) return null;
  if (spec.labels !== undefined) {
    assert.ok(spec.labels && typeof spec.labels === 'object' && !Array.isArray(spec.labels) &&
      Object.values(spec.labels).every(label => typeof label === 'string'), 'trace labels must map state names to text');
  }
  const trace = traces[spec.trace];
  const defaults = typeof trace === 'object' ? trace.labels ?? {} : {};
  return {
    data: spec.data,
    labels: { ...defaults, ...spec.labels },
    steps,
  };
}

module.exports = { deriveTrace, traceModel };

function printTrace() {
  const { findAiBlocks, readStructuredBlock } = require('./check-ai-blocks');
  const [path, id] = process.argv.slice(2);
  if (!path || !id) throw new Error('Usage: node scripts/traces.js ARTICLE.md BLOCK_ID');
  const config = configForArticle(path);
  for (const block of findAiBlocks(readFileSync(path, 'utf8'))) {
    const spec = readStructuredBlock(block, config);
    if (spec?.type !== 'ai-interactive' || spec.data.id !== id) continue;
    const model = traceModel(spec.data, config.traces);
    if (!model) throw new Error(`Block ${id} does not request a supported trace.`);
    console.log(JSON.stringify(model, null, 2).replace(/</g, '\\u003c'));
    return;
  }
  throw new Error(`Missing interactive block ${id}.`);
}

if (require.main === module) {
  try {
    printTrace();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

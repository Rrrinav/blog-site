const { readFileSync } = require('node:fs');
const { parseArgs } = require('node:util');
const { compileProgram } = require('./ai-program');
const { layout, layoutOptions } = require('./layout');
const { relative } = require('node:path');
const { configForArticle, loadConfig } = require('./config');
const { traceModel } = require('./traces');

function* findAiBlocks(markdown, { preview = false } = {}) {
  const lines = markdown.split(/\r?\n/);
  let region;
  let contentStart;
  for (let index = 0; index < lines.length; index++) {
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[index]);
    if (!open || (open[1][0] === '`' && open[2].includes('`'))) continue;
    const marker = open[1];
    const info = open[2].trim();
    const type = /^ai-instruction-html-(?:begin|end)(?![\w-])/.exec(info)?.[0]
      ?? /^ai-[\w-]+(?=\s|$)/.exec(info)?.[0];
    const line = index + 1;
    // Consume the entire fence, even inside a region, before looking for another marker.
    while (++index < lines.length) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[index])?.[1];
      if (close?.[0] === marker[0] && close.length >= marker.length) break;
    }
    if (!type || (region && type !== 'ai-instruction-html-end')) continue;
    if (index === lines.length) {
      if (!preview) throw new Error(`line ${line}: unclosed ${type} fence`);
      break;
    }

    const body = lines.slice(line, index);
    if (type === 'ai-instruction-html-begin') {
      const header = /^ai-instruction-html-begin(?:\s+([a-z][a-z0-9-]*))?$/.exec(info);
      if (!header) {
        if (!preview) throw new Error(`line ${line}: invalid ${type} header or id`);
        continue;
      }
      if (!body.some(text => text.trim())) {
        if (!preview) throw new Error(`line ${line}: empty ${type} fence`);
        continue;
      }
      region = { type: 'ai-instruction-html', line, startLine: line - 1, lines: body, id: header[1] };
      contentStart = index + 1;
    } else if (type === 'ai-instruction-html-end') {
      if (info !== type) {
        if (!preview) throw new Error(`line ${line}: invalid ${type} header`);
      } else if (!region) {
        if (!preview) throw new Error(`line ${line}: ${type} without a matching begin`);
      } else if (body.some(text => text.trim())) {
        if (!preview) throw new Error(`line ${line}: ${type} fence must be empty`);
      } else {
        yield { ...region, endLine: index, content: lines.slice(contentStart, line - 1) };
      }
      region = undefined;
    } else {
      yield { marker, type, line, lines: body };
    }
  }
  if (region && !preview) throw new Error(`line ${region.line}: unclosed ai-instruction-html block`);
}

function checkId(value, used, where) {
  if (value === undefined) return;
  if (typeof value !== 'string' || !value || /\s/.test(value)) throw new Error(`${where} must be a nonempty ID without spaces`);
  if (used.has(value)) throw new Error(`duplicate ${where} '${value}'`);
  used.add(value);
}

function checkStructuredBlock(data, type, ids, config = {}) {
  checkId(data.id, ids, 'block id');
  if (type === 'ai-instruction-html') {
    if (typeof data.instruction !== 'string' || !data.instruction.trim()) throw new Error('instruction must be a non-empty string');
    if (typeof data.content !== 'string') throw new Error('content must be a string');
  }
  if (type === 'ai-interactive') traceModel(data, config.traces);

  if (type === 'ai-table' && Array.isArray(data.columns) && Array.isArray(data.rows)) {
    for (const [index, row] of data.rows.entries()) {
      if (!Array.isArray(row) || row.length !== data.columns.length) {
        throw new Error(`row ${index + 1} must have ${data.columns.length} cells to match columns`);
      }
    }
  }

  if (type === 'ai-interactive' && Array.isArray(data.steps)) {
    const stepIds = new Set();
    for (const [index, step] of data.steps.entries()) {
      if (typeof step === 'string' && step.trim()) continue;
      if (!step || typeof step !== 'object' || Array.isArray(step)) {
        throw new Error(`step ${index + 1} must be an instruction or an object`);
      }
      checkId(step.id, stepIds, 'step id');
    }
  }
}

function readStructuredBlock(block, config = {}) {
  if (block.type === 'ai-program') return compileProgram(block.lines, { directives: config.directives });
  const body = block.lines.join('\n').trim();
  if (block.type === 'ai-instruction-html' && block.content) {
    const data = { instruction: body, content: block.content.join('\n').trim() };
    if (block.id !== undefined) data.id = block.id;
    return { type: block.type, data };
  }
  return body.startsWith('{') ? { type: block.type, data: JSON.parse(body) } : undefined;
}

function checkDraft(markdown, config = {}) {
  const ids = new Set();
  const compiled = [];
  let plain = 0;
  for (const block of findAiBlocks(markdown)) {
    const body = block.lines.join('\n').trim();
    if (!body) throw new Error(`line ${block.line}: empty ${block.type} fence`);
    try {
      const spec = readStructuredBlock(block, config);
      if (spec) {
        checkStructuredBlock(spec.data, spec.type, ids, config);
        compiled.push(spec);
      } else {
        plain++;
      }
    } catch (error) {
      throw new Error(`line ${block.line} (${block.type}): ${error.message}`);
    }
  }
  return { compiled, plain };
}

if (require.main === module) {
  let path;
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { ...layoutOptions(), emit: { type: 'boolean' }, block: { type: 'string' } } });
    if (positionals.length > 1) throw new Error('Usage: node scripts/check-ai-blocks.js [ARTICLE.md] [--emit [--block ID]]');
    const dirs = positionals.length && values.project === undefined && process.env.BLOG_PROJECT === undefined
      ? undefined : layout(values);
    const file = positionals[0] ?? dirs.article;
    path = positionals[0] ?? relative(dirs.workspace, file).replaceAll('\\', '/');
    const { compiled, plain } = checkDraft(readFileSync(file, 'utf8'),
      positionals.length ? configForArticle(file) : loadConfig(dirs.root));
    if (values.block !== undefined) {
      if (!values.emit) throw new Error('--block requires --emit');
      const selected = compiled.find(spec => spec.data.id === values.block);
      if (!selected) throw new Error(`No structured AI block named "${values.block}".`);
      console.log(JSON.stringify([selected]));
    } else if (values.emit) console.log(JSON.stringify(compiled, null, 2));
    else console.log(`${path}: ${compiled.length} structured and ${plain} plain-language AI blocks checked.`);
  } catch (error) {
    console.error(path ? `${path}: ${error.message}` : error.message);
    process.exitCode = 1;
  }
}

module.exports = { checkDraft, findAiBlocks, readStructuredBlock };

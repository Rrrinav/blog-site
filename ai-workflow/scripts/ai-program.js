const identifier = /^[a-z][a-z0-9-]*$/;
const reference = /^[a-z][a-z0-9.-]*$/i;

function splitCells(value) {
  return value.split('|').map(cell => cell.trim());
}

function integer(value) {
  if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error(`Expected an integer, received ${value}`);
  return Number(value);
}

function operation(verb, value) {
  if (!['show', 'keep', 'focus', 'dim', 'fade', 'move', 'reveal'].includes(verb)) throw new Error(`Unknown step action ${verb}`);
  const parts = verb === 'move' ? value.split(/\s*->\s*/) : value.split(/\s+/);
  if (parts.some(part => !reference.test(part))) throw new Error(`Invalid ${verb} target in ${value}`);
  if (verb === 'move') {
    if (parts.length !== 2 || parts[0] === parts[1]) throw new Error('Use move ITEM -> DESTINATION');
    return { action: verb, item: parts[0], to: parts[1] };
  }
  return { action: verb, items: parts };
}

function compileProgram(lines, { directives = {} } = {}) {
  const entries = lines.map((line, index) => ({ line, index: index + 1 })).filter(({ line }) => line.trim() && !line.trimStart().startsWith('#'));
  const header = entries.shift()?.line.trim().split(/\s+/);
  if (header?.length !== 2 || !['table', 'interactive', 'details'].includes(header[0]) || !identifier.test(header[1])) {
    throw new Error('Start with table ID, interactive ID, or details ID');
  }

  const [kind, id] = header;
  const data = { id };
  const fields = {};
  const steps = [];
  const rows = [];
  const expect = {};
  const labels = Object.create(null);
  const notes = [];
  const input = {};
  let step;
  let derived;

  for (const { line, index } of entries) {
    const parsed = /^(\s*)(\S+)\s+(.+?)\s*$/.exec(line);
    if (!parsed) throw new Error(`line ${index}: directive needs a value`);
    const [, indent, key, value] = parsed;
    try {
      if (indent && step) {
        if (key === 'caption') step.caption = value;
        else step.transition.actions.push(operation(key, value));
        continue;
      }
      step = undefined;
      const custom = Object.hasOwn(directives, key) ? directives[key] : undefined;
      if (custom) {
        const result = custom(value, { kind, data, fields, input, expect, labels, notes, derived }) ?? {};
        if (result.derived !== undefined) derived = result.derived;
        if (result.data) Object.assign(data, result.data);
        if (result.input) Object.assign(input, result.input);
        if (result.expect) Object.assign(expect, result.expect);
        if (result.labels) Object.assign(labels, result.labels);
        if (result.fields) Object.assign(fields, result.fields);
        if (result.notes) notes.push(...result.notes);
        continue;
      }
      switch (key) {
        case 'title': case 'render': case 'caption': case 'question': case 'answer': case 'trace': case 'headings':
          fields[key] = value;
          break;
        case 'columns': data.columns = splitCells(value); break;
        case 'row': rows.push(splitCells(value)); break;
        case 'code-columns': data.codeColumns = value.split(/\s+/).map(integer); break;
        case 'controls': {
          const [previous, next, extra] = splitCells(value);
          if (!previous || !next || extra !== undefined) throw new Error('Use controls PREVIOUS | NEXT');
          data.controls = { previous, next };
          break;
        }
        case 'duration': data.transitionMs = integer(value); break;
        case 'values': input.values = value.split(/\s+/).map(integer); break;
        case 'target': input.target = integer(value); break;
        case 'expect-probes': expect.probes = value.split(/\s+/).map(integer); break;
        case 'expect-index': expect.index = value === 'none' ? null : integer(value); break;
        case 'label': {
          const label = /^(\S+)\s+(.+)$/.exec(value);
          if (!label || !identifier.test(label[1])) throw new Error('Use label STATE TEXT');
          labels[label[1]] = label[2];
          break;
        }
        case 'step': {
          const [name, durationMs, extra] = value.split(/\s+/);
          if (kind !== 'interactive' || !identifier.test(name) || extra !== undefined) throw new Error('Use step ID [DURATION_MS] in an interactive');
          step = { id: name, transition: { actions: [] } };
          if (durationMs !== undefined) step.transition.durationMs = integer(durationMs);
          steps.push(step);
          break;
        }
        case 'note': notes.push(value); break;
        default: throw new Error(`Unknown directive ${key}`);
      }
    } catch (error) {
      throw new Error(`line ${index}: ${error.message}`);
    }
  }

  const expand = value => derived ? value?.replace(/\{(\w+)\}/g, (_, name) => {
    if (!Object.hasOwn(derived.copy, name)) throw new Error(`Unknown UTF-8 value {${name}}`);
    return derived.copy[name];
  }) : value;
  if (kind === 'details') {
    if (!fields.question || !fields.answer) throw new Error('Details needs a question and answer');
    data.summary = fields.question;
    data.answer = fields.answer;
    data.open = false;
  }
  if (kind === 'table') {
    if (fields.caption) data.caption = fields.caption;
    if (rows.length) data.rows = rows;
    if (!data.range && !(data.rows && data.columns)) throw new Error('A table needs columns and rows or a range directive');
    if (data.codeColumns?.some(column => column < 1 || column > (data.columns?.length ?? 0))) throw new Error('Code columns must refer to the supplied column numbers');
  }
  if (kind === 'interactive') {
    if (fields.title) data.title = expand(fields.title);
    if (fields.render) data.render = fields.render;
    if (fields.headings) data.headings = splitCells(fields.headings).map(expand);
    if (fields.trace) data.trace = fields.trace;
    if (!steps.length && !data.trace) throw new Error('An interactive needs steps or a trace');
    if (derived) data.data = derived.data;
    else if (Object.keys(input).length) data.data = input;
    if (Object.keys(expect).length) data.expect = expect;
    if (Object.keys(labels).length) data.labels = labels;
    if (steps.length) data.steps = steps.map(item => ({ ...item, caption: expand(item.caption) }));
    if ([data.transitionMs, ...steps.map(item => item.transition.durationMs)].some(ms => ms !== undefined && ms < 0)) throw new Error('Duration cannot be negative');
  }
  if (notes.length) data.instructions = notes;
  return { type: kind === 'details' ? 'ai-insert' : `ai-${kind}`, data };
}

module.exports = { compileProgram };

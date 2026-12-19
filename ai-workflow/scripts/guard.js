const { existsSync, lstatSync, readFileSync } = require('node:fs');
const { isAbsolute, join, relative, resolve, sep } = require('node:path');
const { parseArgs } = require('node:util');
const { listProjects } = require('./projects');

const operations = new Set(['delete', 'replace', 'rewrite']);

function contains(parent, child) {
  const path = relative(resolve(parent), resolve(child));
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path));
}

function guardLayout(values = {}, env = process.env) {
  const workspace = resolve(values.workspace ?? env.BLOG_WORKSPACE ?? join(__dirname, '..'));
  const projects = resolve(workspace, values['projects-dir'] ?? env.BLOG_PROJECTS_DIR ?? 'projects');
  const explicit = values.project ?? env.BLOG_PROJECT;
  const names = listProjects(workspace, values, env);
  const project = explicit ?? (names.length === 1 ? names[0] : null);
  if (!project) return { workspace, projects, project: null, root: null };
  const root = join(projects, project);
  const directory = (base, key, fallback = key) =>
    resolve(base, values[key + '-dir'] ?? env[`BLOG_${key.toUpperCase()}_DIR`] ?? fallback);
  const current = directory(root, 'current');
  const distSetting = values['dist-dir'] ?? env.BLOG_DIST_DIR;
  return {
    workspace,
    projects,
    project,
    root,
    input: directory(root, 'input'),
    current,
    dist: distSetting === undefined ? join(current, 'dist') : resolve(root, distSetting),
    revisions: directory(root, 'revisions'),
    cache: directory(root, 'cache', 'ai-cache'),
    finalized: directory(root, 'finalized'),
  };
}

function hardDeny(dirs, target) {
  if (contains(target, dirs.workspace)) return `workspace root or an ancestor (${dirs.workspace})`;
  if (contains(target, dirs.projects)) return `projects directory or an ancestor (${dirs.projects})`;
  if (dirs.root && contains(target, dirs.root)) return `project root or an ancestor (${dirs.root})`;
  if (dirs.root && contains(dirs.projects, target) && relative(dirs.projects, target).split(sep).length === 1) {
    return `project directory (${target})`;
  }
  return null;
}

function allowedPath(allow, target) {
  return allow.some(entry => resolve(entry) === resolve(target) || contains(entry, target));
}

function protectedReason(dirs, target, allow) {
  if (allowedPath(allow, target)) return null;
  const labels = [
    [dirs.input, 'input snapshot (input/) is read-only'],
    [dirs.revisions, 'write-once revisions/ history is protected'],
    [dirs.cache, 'ai-cache/ review log and backups are protected'],
    [dirs.finalized, 'finalized/ exports are protected from manual edits'],
  ];
  if (dirs.root) {
    for (const [root, reason] of labels) {
      if (root && contains(root, target)) return reason;
    }
    if (resolve(target) === join(dirs.root, 'memory.md')) return 'memory.md project memory is protected';
  }
  if (contains(dirs.projects, target)) {
    const parts = relative(dirs.projects, target).split(sep).filter(Boolean);
    const [project, area] = parts;
    if (project && dirs.project && project !== dirs.project) {
      return `path belongs to another project (${project})`;
    }
    if (project && ['input', 'revisions', 'ai-cache', 'finalized'].includes(area)) {
      return `${area}/ in project ${project} is protected`;
    }
    if (project && area === 'memory.md') return `memory.md in project ${project} is protected`;
  }
  if (contains(join(dirs.workspace, '.git'), target)) return '.git/ history is protected';
  return null;
}

function lineCounts(text) {
  const counts = new Map();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.replace(/[ \t]+$/g, '');
    if (!trimmed.trim()) continue;
    counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
  }
  return counts;
}

function lineLoss(before, after) {
  const old = lineCounts(before);
  const next = lineCounts(after);
  let oldLines = 0;
  let removed = 0;
  for (const [line, count] of old) {
    oldLines += count;
    removed += Math.max(0, count - (next.get(line) ?? 0));
  }
  return { oldLines, removed, ratio: oldLines ? removed / oldLines : 0 };
}

function evaluate({ dirs, operation, path, candidate, confirm = false, allow = [] }) {
  if (!operations.has(operation)) {
    throw new Error('--operation must be one of: delete, replace, rewrite');
  }
  if (typeof path !== 'string' || !path.trim()) throw new Error('--path is required.');
  const target = resolve(path);
  const denied = hardDeny(dirs, target);
  if (denied) {
    return {
      ok: false,
      hardDeny: true,
      requiresConfirmation: true,
      target,
      reasons: [`Refusing to ${operation} ${denied}. Use manual recovery with care.`],
    };
  }

  const exists = existsSync(target);
  const reasons = [];
  const protectedWhy = protectedReason(dirs, target, allow);
  if (protectedWhy && operation !== 'delete') reasons.push(`Protected path: ${protectedWhy}.`);
  if (protectedWhy && operation === 'delete' && exists) reasons.push(`Protected path: ${protectedWhy}.`);
  if (operation === 'delete') reasons.push(`Deletes ${exists ? 'existing' : 'missing'} path ${target}.`);
  if (operation === 'rewrite' && exists) reasons.push(`Whole-file rewrite of existing file ${target}.`);
  if (exists && lstatSync(target).isSymbolicLink()) reasons.push(`Target is a symbolic link: ${target}.`);

  let loss;
  if (candidate && exists && ['replace', 'rewrite'].includes(operation)) {
    const candidatePath = resolve(candidate);
    if (!existsSync(candidatePath)) throw new Error(`Candidate file does not exist: ${candidatePath}`);
    const info = lstatSync(target);
    if (info.isFile()) {
      loss = lineLoss(readFileSync(target, 'utf8'), readFileSync(candidatePath, 'utf8'));
      if (loss.removed >= 3 && loss.ratio >= 0.25) {
        reasons.push(`Candidate removes ${loss.removed} of ${loss.oldLines} non-empty lines (${Math.round(loss.ratio * 100)}%).`);
      }
    }
  }

  const requiresConfirmation = reasons.length > 0;
  return {
    ok: !requiresConfirmation || confirm,
    hardDeny: false,
    requiresConfirmation,
    confirmed: requiresConfirmation && confirm,
    reasons,
    protectedReason: protectedWhy,
    loss,
    target,
  };
}

function assertAllowed(options) {
  const result = evaluate(options);
  if (!result.ok) {
    const details = result.reasons.map(reason => `- ${reason}`).join('\n');
    throw new Error(`Guard blocked ${options.operation} ${result.target ?? options.path}.\n${details}\n` +
      'Get explicit user confirmation, then pass confirm/--confirm. Never bypass the guard silently.');
  }
  return result;
}

function assertWithin({ path, roots, label = 'operation target' }) {
  const target = resolve(path);
  if (!roots.some(root => contains(root, target))) {
    throw new Error(`Guard refused ${label} ${target}: it must stay inside ${roots.map(root => resolve(root)).join(', ')}.`);
  }
  return target;
}

async function main() {
  const { values } = parseArgs({ options: {
    operation: { type: 'string' },
    path: { type: 'string' },
    candidate: { type: 'string' },
    allow: { type: 'string', multiple: true },
    confirm: { type: 'boolean' },
    project: { type: 'string' },
    workspace: { type: 'string' },
    'projects-dir': { type: 'string' },
    'input-dir': { type: 'string' },
    'current-dir': { type: 'string' },
    'dist-dir': { type: 'string' },
    'cache-dir': { type: 'string' },
    'revisions-dir': { type: 'string' },
    'finalized-dir': { type: 'string' },
    help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node scripts/guard.js --operation delete|replace|rewrite --path PATH ' +
      '[--candidate FILE] [--allow PATH ...] [--confirm] [layout options]');
    return;
  }
  const dirs = guardLayout(values);
  const result = assertAllowed({
    dirs,
    operation: values.operation,
    path: values.path,
    candidate: values.candidate,
    allow: values.allow ?? [],
    confirm: values.confirm,
  });
  const status = result.confirmed ? 'PASS (confirmed)' : 'PASS';
  console.log(`${status} ${values.operation} ${result.target}`);
  for (const reason of result.reasons) console.log(`  confirmed: ${reason}`);
  if (result.loss) {
    console.log(`  line loss: ${result.loss.removed}/${result.loss.oldLines} (${Math.round(result.loss.ratio * 100)}%)`);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  assertAllowed,
  assertWithin,
  evaluate,
  guardLayout,
  lineLoss,
  protectedReason,
};

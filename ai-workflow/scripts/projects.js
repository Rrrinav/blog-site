const { readdirSync, statSync } = require('node:fs');
const { join, resolve } = require('node:path');

function projectsDir(workspace, values = {}, env = process.env) {
  return resolve(workspace, values['projects-dir'] ?? env.BLOG_PROJECTS_DIR ?? 'projects');
}

function listProjects(workspace, values = {}, env = process.env) {
  const dir = projectsDir(workspace, values, env);
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return entries.filter(entry => entry.isDirectory() && /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(entry.name)
    && statSync(join(dir, entry.name, 'current', 'blog.md'), { throwIfNoEntry: false })?.isFile())
    .map(entry => entry.name).sort();
}

function resolveProjectName(workspace, values = {}, env = process.env) {
  const name = values.project ?? env.BLOG_PROJECT;
  const names = listProjects(workspace, values, env);
  if (name !== undefined) {
    if (names.includes(name)) return name;
    throw new Error(`Unknown project "${name}". Available: ${names.join(', ')}`);
  }
  if (names.length === 1) return names[0];
  if (!names.length) {
    throw new Error(`No projects found in ${projectsDir(workspace, values, env)}. Create projects/<name>/current/blog.md.`);
  }
  throw new Error(`Choose a project with --project: ${names.join(', ')}`);
}

module.exports = { projectsDir, listProjects, resolveProjectName };

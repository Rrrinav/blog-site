const { join, resolve } = require('node:path');

const { projectsDir, resolveProjectName } = require('./projects');

const directories = {
  input: 'input',
  current: 'current',
  revisions: 'revisions',
  cache: 'ai-cache',
  templates: 'templates',
  public: 'public',
  finalized: 'finalized',
  site: 'site',
};

function layoutOptions() {
  const names = ['workspace', 'project', 'projects-dir', 'dist-dir', 'design-sheets-dir',
    ...Object.keys(directories).map(key => key + '-dir')];
  return Object.fromEntries(names.map(name => [name, { type: 'string' }]));
}

function workspaceDir(values, env = process.env) {
  return resolve(values.workspace ?? env.BLOG_WORKSPACE ?? join(__dirname, '..'));
}

function layout(values = {}, env = process.env) {
  const workspace = workspaceDir(values, env);
  const projects = projectsDir(workspace, values, env);
  const project = resolveProjectName(workspace, values, env);
  const root = join(projects, project);
  const directory = (base, key) => resolve(base,
    values[key + '-dir'] ?? env[`BLOG_${key.toUpperCase()}_DIR`] ?? directories[key]);
  const current = directory(root, 'current');
  const distSetting = values['dist-dir'] ?? env.BLOG_DIST_DIR;
  const dist = distSetting === undefined ? join(current, 'dist') : resolve(root, distSetting);
  return {
    workspace, project, root,
    input: directory(root, 'input'),
    current,
    article: join(current, 'blog.md'),
    dist,
    articleHtml: join(dist, 'article.html'),
    articleCss: join(dist, 'article.css'),
    articleJs: join(dist, 'article.js'),
    cache: directory(root, 'cache'),
    revisions: directory(root, 'revisions'),
    templates: directory(workspace, 'templates'),
    public: directory(workspace, 'public'),
    designSheets: resolve(workspace,
      values['design-sheets-dir'] ?? env.BLOG_DESIGN_SHEETS_DIR ?? 'design_sheets_examples'),
    finalized: directory(root, 'finalized'),
    site: directory(workspace, 'site'),
    projects,
  };
}

module.exports = { layoutOptions, layout, workspaceDir };

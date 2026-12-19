const { existsSync } = require('node:fs');
const { basename, dirname, join, resolve } = require('node:path');

function loadConfig(root) {
  const file = join(root, 'project.config.js');
  if (!existsSync(file)) return { root };
  const config = require(file);
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error(`${file} must export an object.`);
  }
  return { ...config, root };
}

function articleConfig(dirs) {
  return { ...loadConfig(dirs.root), designTarget: require('./design-target').loadTarget(dirs) };
}

function siteConfig({ root, project }) {
  const file = join(root, 'site.config.js');
  return { name: project, description: '', ...(existsSync(file) ? require(file) : {}) };
}

function configForArticle(file) {
  const article = dirname(resolve(file));
  for (let directory = article, depth = 0; depth < 4; depth += 1) {
    if (existsSync(join(directory, 'project.config.js'))) return loadConfig(directory);
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return loadConfig(['current', 'input', 'content', 'dist'].includes(basename(article)) ? dirname(article) : article);
}

module.exports = { articleConfig, configForArticle, loadConfig, siteConfig };

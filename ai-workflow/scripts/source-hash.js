const { createHash } = require('node:crypto');

function sourceHash(source, config) {
  const target = config?.designTarget?.fingerprint;
  if (target) source = JSON.stringify([target, source]);
  return createHash('sha256').update(source).digest('hex');
}

module.exports = { sourceHash };

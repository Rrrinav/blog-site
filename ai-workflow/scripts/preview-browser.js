const { constants, accessSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { layout, layoutOptions } = require('./layout');
const { spawn } = require('node:child_process');
const { tmpdir } = require('node:os');
const { delimiter, isAbsolute, join, resolve, sep } = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');

async function until(check, message, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await pause(40);
  }
  throw new Error(message);
}

function locateBrowser(requested) {
  const names = requested ? [requested] : ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'brave-browser', 'brave'];
  const dirs = (process.env.PATH ?? '').split(delimiter);
  for (const name of names) {
    const candidates = isAbsolute(name) || name.includes(sep) ? [resolve(name)] : dirs.map(dir => join(dir, name));
    for (const candidate of candidates) {
      try {
        accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {}
    }
  }
  throw new Error(requested ? `Browser executable is unavailable: ${requested}` : 'Install a Chromium browser or pass --browser with its executable path.');
}

function start(program, args, options) {
  const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  let output = '';
  let failure;
  child.stdout?.on('data', chunk => { output = (output + chunk).slice(-4000); });
  child.stderr?.on('data', chunk => { output = (output + chunk).slice(-4000); });
  child.on('error', error => { failure = error; });
  return {
    child,
    output() {
      if (failure) throw failure;
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`${program} exited. ${output}`);
      return output;
    },
  };
}

async function stop(process) {
  const child = process?.child;
  if (!child) return;
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await Promise.race([exited, pause(1500)]);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await Promise.race([exited, pause(1500)]);
    }
  }
  child.stdout?.destroy();
  child.stderr?.destroy();
}

async function openPage(debugPort) {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Browser targets returned HTTP ${response.status}.`);
  const target = (await response.json()).find(entry => entry.type === 'page');
  if (!target) throw new Error('Chromium did not open a page for the preview.');

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const errors = [];
  let sequence = 0;
  socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.method === 'Runtime.exceptionThrown') {
      errors.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
    }
    const waiting = pending.get(event.id);
    if (!waiting) return;
    pending.delete(event.id);
    clearTimeout(waiting.timer);
    if (event.error) waiting.reject(new Error(event.error.message));
    else waiting.resolve(event.result);
  });
  socket.addEventListener('close', () => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(new Error('Browser connection closed.'));
    }
    pending.clear();
  });

  try {
    await until(() => socket.readyState === WebSocket.OPEN, 'Could not connect to the browser debugging page.');
  } catch (error) {
    socket.close();
    throw error;
  }

  function command(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Browser command timed out: ${method}`));
      }, 8000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(fn, ...args) {
    const expression = `(${fn})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = await command('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async function close() {
    if (socket.readyState === WebSocket.OPEN) await command('Browser.close').catch(() => {});
    socket.close();
  }

  return { command, evaluate, errors, close };
}

async function withPreview(workspace, options, check) {
  if (typeof WebSocket === 'undefined') throw new Error('The preview check requires Node.js 22 or later.');
  const browser = locateBrowser(options.browser);
  const profile = await mkdtemp(join(tmpdir(), 'blog-preview-profile-'));
  let server, chromium, page;
  try {
    const dirs = layout({ ...options, workspace });
    const flags = Object.keys(layoutOptions()).map(name =>
      `--${name}=${dirs[name.replace(/-dir$/, '')] ?? ''}`);
    server = start(process.execPath, [join(__dirname, 'server.js'), ...flags], { cwd: workspace, env: {
      ...process.env, HOST: '127.0.0.1', BLOG_PREVIEW_ARTICLE: options.article ?? '', PORT: '0',
    } });
    const url = await until(() => /http:\/\/127\.0\.0\.1:\d+\//.exec(server.output())?.[0], 'The local preview server did not start.');
    const args = ['--headless', '--disable-dev-shm-usage', '--disable-background-networking', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`];
    if (options['no-sandbox']) args.push('--no-sandbox');
    chromium = start(browser, [...args, 'about:blank']);
    const debugPort = await until(async () => {
      chromium.output();
      try {
        return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }, 'Chromium did not start its debugging endpoint.');
    page = await openPage(debugPort);
    await page.command('Page.enable');
    await page.command('Runtime.enable');
    await page.command('Network.enable');
    await page.command('Network.setBlockedURLs', { urls: ['https://fonts.googleapis.com/*', 'https://fonts.gstatic.com/*'] });
    await check(page, url);
    if (page.errors.length) throw new Error(`Preview JavaScript error: ${page.errors.join('\n')}`);
  } finally {
    await page?.close();
    await Promise.all([stop(chromium), stop(server)]);
    // Brave can still be flushing its profile from helper processes after the
    // main process exits, so give the directory a few chances to settle.
    for (let attempt = 0; ; attempt++) {
      try {
        await rm(profile, { recursive: true, force: true });
        break;
      } catch (error) {
        if (attempt >= 4) throw error;
        await pause(200);
      }
    }
  }
}

module.exports = { locateBrowser, until, withPreview };

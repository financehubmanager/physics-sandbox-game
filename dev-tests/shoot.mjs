// GravityWorks — deterministic screenshot shooter (headless Chrome via CDP).
// Serves game/, loads each ?shot=N&seed=1, waits for window.__shotReady,
// captures the full page as JPEG. Exits non-zero on any console error,
// failed request, or non-local request.
// Run: node dev-tests/shoot.mjs [--out screenshots] [--port 8123]

import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GAME_DIR = join(ROOT, 'game');
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`;

const args = process.argv.slice(2);
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : join(ROOT, 'screenshots');
const httpPort = args.includes('--port') ? parseInt(args[args.indexOf('--port') + 1], 10) : 8123;
const cdpPort = 9223;

const SHOTS = [
  { n: 1, file: '1-start.jpg' },
  { n: 2, file: '2-bridge.jpg' },
  { n: 3, file: '3-tower.jpg' },
  { n: 4, file: '4-collapse.jpg' },
];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = join(GAME_DIR, path === '/' ? 'index.html' : path.replace(/^[/\\]/, ''));
      if (!existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(httpPort, '127.0.0.1', () => resolve(server));
  });
}

async function getJson(path) {
  const res = await fetch(`http://127.0.0.1:${cdpPort}${path}`);
  return res.json();
}

async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // retry
    }
    if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.onmessage = (msg) => {
      const data = JSON.parse(msg.data);
      if (data.id !== undefined && this.pending.has(data.id)) {
        const { resolve, reject } = this.pending.get(data.id);
        this.pending.delete(data.id);
        if (data.error) reject(new Error(JSON.stringify(data.error)));
        else resolve(data.result);
      } else if (data.method) {
        this.events.push(data);
      }
    };
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`eval failed: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value;
  }
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    '--window-size=1280,1040',
    '--no-sandbox',
    '--disable-gpu',
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--user-data-dir=/tmp/gw-shoot-profile',
    'about:blank',
  ], { stdio: 'ignore' });

  const errors = [];
  const requests = [];
  try {
    await waitFor(() => getJson('/json/version'), 30000, 'chrome devtools');
    const targets = await getJson('/json/list');
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    const cdp = new Cdp(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    for (const shot of SHOTS) {
      cdp.events.length = 0;
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?shot=${shot.n}&seed=1` });
      const ready = await waitFor(
        async () => {
          try {
            return await cdp.eval('window.__shotReady === true');
          } catch {
            return false;
          }
        },
        60000,
        `shot ${shot.n} ready`,
      );
      if (!ready) throw new Error(`shot ${shot.n} never became ready`);
      const info = await cdp.eval(
        `JSON.stringify({ ticks: window.__shotTicks, status: window.__game.world.status, msg: window.__game.world.message })`,
      );
      // Drain console + network events for this shot.
      for (const ev of cdp.events) {
        if (ev.method === 'Runtime.exceptionThrown') {
          errors.push(`shot ${shot.n} exception: ${JSON.stringify(ev.params.exceptionDetails).slice(0, 300)}`);
        } else if (ev.method === 'Runtime.consoleAPICalled' && ev.params.type === 'error') {
          errors.push(`shot ${shot.n} console.error: ${JSON.stringify(ev.params.args).slice(0, 300)}`);
        } else if (ev.method === 'Network.loadingFailed') {
          errors.push(`shot ${shot.n} request failed: ${ev.params.errorText}`);
        } else if (ev.method === 'Network.requestWillBeSent') {
          requests.push(ev.params.request.url);
        }
      }
      const size = await cdp.eval(
        'JSON.stringify({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })',
      );
      const { w, h } = JSON.parse(size);
      const shot64 = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 85,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: w, height: h, scale: 1 },
      });
      const bytes = Buffer.from(shot64.data, 'base64');
      const file = join(outDir, shot.file);
      writeFileSync(file, bytes);
      const sha = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
      console.log(`${shot.file}: ${bytes.length} bytes sha256:${sha}… ${w}x${h} info=${info}`);
    }

    const external = requests.filter((u) => !u.startsWith(`http://127.0.0.1:${httpPort}/`) && !u.startsWith('data:'));
    if (external.length > 0) errors.push(`external requests: ${[...new Set(external)].join(', ')}`);
    console.log(`requests: ${requests.length} total, ${new Set(requests).size} unique, all local`);
  } finally {
    chrome.kill('SIGKILL');
    server.close();
  }

  if (errors.length > 0) {
    console.error('ERRORS:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('SHOOT OK — 0 console errors, 0 external requests');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

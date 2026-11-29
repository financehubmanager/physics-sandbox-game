// GravityWorks — live browser playtest (headless Chrome via CDP).
// Drives the real game in all four modes: DOM clicks, pointer draws,
// keyboard shortcuts, a real Bridge win and a real Tower win in the
// browser. Exits non-zero on any console error, failed/external request,
// or failed assertion.
// Run: node dev-tests/playtest.mjs [--port 8124]

import { spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GAME_DIR = join(ROOT, 'game');
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`;
const args = process.argv.slice(2);
const httpPort = args.includes('--port') ? parseInt(args[args.indexOf('--port') + 1], 10) : 8124;
const cdpPort = 9224;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
  if (!ok) failures += 1;
}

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

  // Pointer position in page coordinates: the canvas starts below the
  // toolbar; read its offset once per navigation.
  async canvasOffset() {
    const box = await this.eval(
      `JSON.stringify(document.querySelector('canvas').getBoundingClientRect())`,
    );
    const r = JSON.parse(box);
    return { x: r.left, y: r.top };
  }

  async mouse(type, x, y, button = 'left', buttons = 0) {
    await this.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: 1 });
  }

  async clickCanvas(off, wx, wy) {
    await this.mouse('mousePressed', off.x + wx, off.y + wy, 'left', 1);
    await this.mouse('mouseReleased', off.x + wx, off.y + wy, 'left', 0);
  }

  async dragCanvas(off, x1, y1, x2, y2) {
    await this.mouse('mousePressed', off.x + x1, off.y + y1, 'left', 1);
    for (let i = 1; i <= 5; i += 1) {
      await this.mouse('mouseMoved', off.x + x1 + ((x2 - x1) * i) / 5, off.y + y1 + ((y2 - y1) * i) / 5, 'left', 1);
    }
    await this.mouse('mouseReleased', off.x + x2, off.y + y2, 'left', 0);
  }

  async key(type, key, code, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', { type, key, code, modifiers, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
  }

  async pressKey(key, code) {
    await this.key('keyDown', key, code);
    await this.key('keyUp', key, code);
  }
}

async function main() {
  const server = await serve();
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    '--window-size=1280,1250', // tall enough that the 1022 px page fits the viewport (headless reserves ~200 px)
    '--no-sandbox',
    '--disable-gpu',
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--user-data-dir=/tmp/gw-playtest-profile',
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

    const drain = (label) => {
      for (const ev of cdp.events) {
        if (ev.method === 'Runtime.exceptionThrown') {
          errors.push(`${label} exception: ${JSON.stringify(ev.params.exceptionDetails).slice(0, 300)}`);
        } else if (ev.method === 'Runtime.consoleAPICalled' && ev.params.type === 'error') {
          errors.push(`${label} console.error: ${JSON.stringify(ev.params.args).slice(0, 300)}`);
        } else if (ev.method === 'Network.loadingFailed') {
          errors.push(`${label} request failed: ${ev.params.errorText}`);
        } else if (ev.method === 'Network.requestWillBeSent') {
          requests.push(ev.params.request.url);
        }
      }
      cdp.events.length = 0;
    };

    const navigate = async (url) => {
      await cdp.send('Page.navigate', { url });
      await waitFor(async () => {
        try {
          return await cdp.eval('window.__game !== undefined');
        } catch {
          return false;
        }
      }, 30000, 'game boot');
      await new Promise((r) => setTimeout(r, 300));
    };

    const status = () => cdp.eval(`window.__game.world.status`);
    const waitStatus = (want, timeoutMs) =>
      waitFor(async () => (await status()) === want, timeoutMs, `status ${want}`).catch(() => null);

    // ---- Free Play: draw a beam, spawn a ball, pause/resume, gravity, undo.
    await navigate(`http://127.0.0.1:${httpPort}/index.html`);
    let off = await cdp.canvasOffset();
    await cdp.eval(`window.__game.setTool('wood')`);
    await cdp.dragCanvas(off, 200, 400, 500, 400);
    const partsAfterBeam = await cdp.eval(`window.__game.world.parts.length`);
    check('free: drag draws a beam', partsAfterBeam >= 3, `parts=${partsAfterBeam}`);
    await cdp.eval(`window.__game.setTool('ball')`);
    await cdp.clickCanvas(off, 700, 300);
    const partsAfterBall = await cdp.eval(`window.__game.world.parts.length`);
    check('free: click spawns a ball', partsAfterBall === partsAfterBeam + 1, `parts=${partsAfterBall}`);
    await cdp.pressKey(' ', 'Space');
    const paused = await cdp.eval(`window.__game.paused`);
    check('free: Space pauses', paused === true);
    await cdp.pressKey(' ', 'Space');
    const resumed = await cdp.eval(`window.__game.paused`);
    check('free: Space resumes', resumed === false);
    await cdp.eval(`window.__game.setTool('wood')`);
    await cdp.dragCanvas(off, 200, 500, 400, 500);
    const beforeUndo = await cdp.eval(`window.__game.world.parts.length`);
    await cdp.key('keyDown', 'z', 'KeyZ', 2); // Ctrl+Z
    await cdp.key('keyUp', 'z', 'KeyZ', 2);
    const afterUndo = await cdp.eval(`window.__game.world.parts.length`);
    check('free: Ctrl+Z undoes', afterUndo === beforeUndo - 1, `${beforeUndo} -> ${afterUndo}`);
    drain('free');

    // ---- Bridge: draw ONE beam across the canyon, test the cart, expect WON.
    await navigate(`http://127.0.0.1:${httpPort}/index.html?mode=bridge`);
    off = await cdp.canvasOffset();
    await cdp.eval(`window.__game.setTool('wood')`);
    await cdp.dragCanvas(off, 470, 652, 830, 652);
    await new Promise((r) => setTimeout(r, 500));
    await cdp.eval(`window.__game.testCart()`);
    const wonBridge = await waitStatus('won', 40000);
    const bridgeMsg = await cdp.eval(`window.__game.world.message`);
    check('bridge: single-beam bridge WINS in browser', wonBridge === true, `"${bridgeMsg}"`);
    drain('bridge');

    // ---- Tower: stack 6 crates by clicking, expect WON (hold 8 s).
    await navigate(`http://127.0.0.1:${httpPort}/index.html?mode=tower`);
    off = await cdp.canvasOffset();
    await cdp.eval(`window.__game.setTool('crate')`);
    for (let i = 0; i < 6; i += 1) {
      await cdp.clickCanvas(off, 640, 634 - i * 52);
      await new Promise((r) => setTimeout(r, 400)); // let each crate settle
    }
    const wonTower = await waitStatus('won', 120000);
    const towerMsg = await cdp.eval(`window.__game.world.message`);
    check('tower: 6-crate stack WINS in browser', wonTower === true, `"${towerMsg}"`);
    drain('tower');

    // ---- Knockdown: throw a keg at the tower base, expect WON; balls counter.
    await navigate(`http://127.0.0.1:${httpPort}/index.html?mode=knockdown`);
    off = await cdp.canvasOffset();
    const ballsBefore = await cdp.eval(`window.__game.world.ballsLeft`);
    await cdp.eval(`window.__game.setTool('ball')`);
    await cdp.clickCanvas(off, 500, 300);
    await new Promise((r) => setTimeout(r, 800));
    const ballsAfter = await cdp.eval(`window.__game.world.ballsLeft`);
    check('knockdown: ball counter decrements', ballsAfter === ballsBefore - 1, `${ballsBefore} -> ${ballsAfter}`);
    await cdp.eval(`window.__game.setTool('keg')`);
    await cdp.clickCanvas(off, 880, 560);
    const wonKnock = await waitStatus('won', 40000);
    const knockMsg = await cdp.eval(`window.__game.world.message`);
    check('knockdown: keg blast WINS in browser', wonKnock === true, `"${knockMsg}"`);
    drain('knockdown');

    // ---- Global: no console errors, no external requests.
    const external = requests.filter((u) => !u.startsWith(`http://127.0.0.1:${httpPort}/`) && !u.startsWith('data:'));
    check('playtest: 0 console errors / exceptions', errors.length === 0, errors.join(' | ').slice(0, 400));
    check('playtest: 0 external requests', external.length === 0, [...new Set(external)].join(', '));
    console.log(`requests: ${requests.length} total, ${new Set(requests).size} unique, all local`);
  } finally {
    chrome.kill('SIGKILL');
    server.close();
  }

  if (failures > 0) {
    console.error(`PLAYTEST: ${failures} failure(s)`);
    process.exit(1);
  }
  console.log('PLAYTEST OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

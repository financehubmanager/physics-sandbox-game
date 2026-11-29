// shoot.mjs — headless Chrome screenshot via CDP with console capture.
// Chrome must run with --remote-debugging-port=9222 first.
// Usage: node shoot.mjs <url> <out.png|out.jpg> [waitMs]
const [,, url, out, waitMsArg] = process.argv;
const waitMs = Number(waitMsArg || '2500');
const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find((t) => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const errors = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    errors.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 500));
  } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    errors.push(msg.params.type.toUpperCase() + ': ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 500));
  } else if (msg.method === 'Network.loadingFailed') {
    errors.push('NETFAIL: ' + JSON.stringify(msg.params).slice(0, 300));
  }
};
await new Promise((r) => { ws.onopen = r; });
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, waitMs));
const shot = await send('Page.captureScreenshot', { format: out.endsWith('.jpg') ? 'jpeg' : 'png', quality: out.endsWith('.jpg') ? 85 : undefined });
const { writeFileSync } = await import('node:fs');
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log('CONSOLE_ERRORS=' + errors.length);
for (const e of errors) console.log(e);
console.log('WROTE ' + out);
process.exit(0);

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = process.env.BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!existsSync(browser)) throw new Error('请用 BROWSER_PATH 指定 Edge/Chrome 浏览器路径');
const profile = mkdtempSync(join(tmpdir(), 'physics-audit-'));
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5198', '--strictPort'], { stdio: 'pipe' });
const edge = spawn(browser, ['--headless=new', '--remote-debugging-port=9237', `--user-data-dir=${profile}`, '--no-first-run', '--no-proxy-server', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', 'about:blank'], { stdio: 'ignore' });
let socket;
const pending = new Map();
let nextId = 0;
const errors = [];
async function poll(fn) {
  for (let i = 0; i < 100; i++) {
    try { const result = await fn(); if (result) return result; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('浏览器或本地服务启动超时');
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} 超时`)); }, 60000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
try {
  await poll(async () => (await fetch('http://127.0.0.1:5198/scripts/audit-browser.html')).ok);
  const page = await poll(async () => (await (await fetch('http://127.0.0.1:9237/json/list')).json()).find(p => p.type === 'page'));
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args);
    const request = pending.get(message.id);
    if (!request) return;
    clearTimeout(request.timer); pending.delete(message.id);
    message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result);
  };
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5198/scripts/audit-browser.html' });
  await poll(async () => (await send('Runtime.evaluate', { expression: 'Boolean(window.auditResult)', returnByValue: true })).result.value);
  mkdirSync('audit-artifacts', { recursive: true });
  await send('Runtime.evaluate', { expression: 'window.auditResult.then(value => window.auditDone = {value}, error => window.auditDone = {error: String(error.stack)})' });
  const deadline = Date.now() + 300000;
  let result;
  while (Date.now() < deadline) {
    const state = (await send('Runtime.evaluate', { expression: '({capture: window.auditCapture, done: window.auditDone})', returnByValue: true })).result.value;
    if (state.capture) {
      const shot = await send('Page.captureScreenshot', {format: 'png'});
      writeFileSync(`audit-artifacts/${state.capture}.png`, Buffer.from(shot.data, 'base64'));
      await send('Runtime.evaluate', {expression: 'window.auditCapture = null'});
    }
    if (state.done) { result = state.done; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!result) throw new Error('全量巡检超过五分钟');
  if (result.error) throw new Error(result.error);
  if (errors.length) throw new Error(`浏览器控制台错误：${JSON.stringify(errors)}`);
  writeFileSync('audit-artifacts/browser-result.json', JSON.stringify(result.value, null, 2));
  console.log(JSON.stringify(result.value, null, 2));
  console.log('浏览器巡检通过（软件渲染；不代表课堂设备帧率）。');
} finally {
  for (const request of pending.values()) clearTimeout(request.timer);
  socket?.close(); edge.kill(); server.kill();
}

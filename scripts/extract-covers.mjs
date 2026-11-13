/**
 * 教材封面提取：用 pdf.js 把 教材资料/ 下六册 PDF 的第 1 页渲染成封面图
 * → public/covers/<bookId>.jpg（595×842，约 70 kB/张）
 *
 *   node scripts/extract-covers.mjs      # 或 npm run covers
 *
 * 依赖 scripts/cover-canvas.html 里的 pdf.js（CDN）与无头 Edge；
 * 只在教材 PDF 更换时才需要重跑，产物已入库。
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PORT = 9245;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const BOOKS = [
  ['compulsory-1', '物理 人教版 必修 第一册 2019版'],
  ['compulsory-2', '物理 人教版 必修 第二册 2019版'],
  ['compulsory-3', '物理 人教版 必修 第三册 2019版'],
  ['selective-1', '物理 人教版 选择性必修 第一册 2019版'],
  ['selective-2', '物理 人教版 选择性必修 第二册 2019版'],
  ['selective-3', '物理 人教版 选择性必修 第三册 2019版'],
];

mkdirSync('public/covers', { recursive: true });

const edge = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=C:/Users/Administrator/AppData/Local/Temp/edge-cover',
  '--no-proxy-server', '--no-first-run', '--disable-sync',
  '--allow-file-access-from-files', '--window-size=1200,1800',
  'about:blank',
], { stdio: 'ignore' });

let socket = null;
let nextId = 0;
const pending = new Map();

async function findTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await response.json();
      const page = list.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      if (page) return page;
    } catch { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('未找到调试目标');
}

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

const target = await findTarget();
socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});
socket.addEventListener('message', (event) => {
  const payload = JSON.parse(event.data);
  if (!payload.id || !pending.has(payload.id)) return;
  const { resolve, reject } = pending.get(payload.id);
  pending.delete(payload.id);
  if (payload.error) reject(new Error(payload.error.message));
  else resolve(payload.result);
});

await send('Page.enable');
await send('Runtime.enable');

for (const [bookId, name] of BOOKS) {
  const pdfPath = `D:/高中物理教学系统/教材资料/${name}.pdf`;
  if (!existsSync(pdfPath)) {
    console.log(`${bookId}: PDF 不存在`);
    continue;
  }
  const query = new URLSearchParams({ file: pathToFileURL(pdfPath).href, scale: '1.0' });
  const url = `${pathToFileURL('D:/高中物理教学系统/scripts/cover-canvas.html').href}?${query}`;

  await send('Page.navigate', { url });
  // 等待 pdf.js 渲染完成
  let status = 'loading';
  for (let i = 0; i < 80; i++) {
    await sleep(500);
    const result = await send('Runtime.evaluate', {
      expression: 'window.__status', returnByValue: true,
    });
    status = result.result.value ?? 'loading';
    if (status !== 'loading') break;
  }

  if (status !== 'done') {
    console.log(`${bookId}: 渲染失败 -> ${status}`);
    continue;
  }

  const size = await send('Runtime.evaluate', {
    expression: 'JSON.stringify(window.__size)', returnByValue: true,
  });
  const { w, h } = JSON.parse(size.result.value);

  // 只截 canvas 区域
  const shot = await send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 78,
    clip: { x: 0, y: 0, width: w, height: h, scale: 1 },
    captureBeyondViewport: true,
  });
  writeFileSync(`public/covers/${bookId}.jpg`, Buffer.from(shot.data, 'base64'));
  console.log(`${bookId}: ${w}x${h}  已保存`);
}

edge.kill();
process.exit(0);

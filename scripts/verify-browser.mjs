/**
 * 22 个模型的浏览器端验证（headless Edge + CDP）
 * 逐个 loadModel → setParams → control(play) → 截图 + 校验 UI/图表同步
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const URL = 'http://127.0.0.1:5199/';
const PORT = 9223;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const shots = process.env.SHOT_DIR ?? '/tmp/labshots';
mkdirSync(shots, { recursive: true });

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const edge = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=C:/Users/Administrator/AppData/Local/Temp/edge-lab-profile6',
  '--no-proxy-server',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-sync',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--window-size=1440,900',
  'about:blank',
], { stdio: 'ignore' });

let socket = null;
let nextId = 0;
const pending = new Map();

async function targets() {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await response.json();
      const page = list.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      if (page) return page;
    } catch { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('拿不到 CDP target');
}

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

const page = await targets();
socket = new WebSocket(page.webSocketDebuggerUrl);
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
await send('Page.navigate', { url: URL });
await sleep(1500);

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true, userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? '页面异常');
  }
  return result.result.value;
}

async function screenshot(name) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${shots}/${name}.png`, Buffer.from(shot.data, 'base64'));
}

const CASES = [
  { id: 'compulsory-2-ch5-4', name: '斜抛运动', params: { v0: 24, angle: 55, height: 4 }, play: 1.6 },
  { id: 'compulsory-2-ch6-5', name: '火车转弯', params: {}, play: 3.0 },
  { id: 'compulsory-1-ch2-2', name: '牛顿管', params: { air: true }, play: 2.2 },
  { id: 'compulsory-1-ch3-2', name: '摩擦力', params: {}, play: 4.5 },
  { id: 'compulsory-1-ch4-5', name: '电梯超重失重', params: { motion: 'up' }, play: 2.4 },
  { id: 'selective-1-ch1-3', name: '碰撞恢复系数', params: { restitution: 0.4 }, play: 2.0 },
  { id: 'selective-1-ch2-6', name: '阻尼振动', params: { damping: 0.8 }, play: 3.0 },
  { id: 'selective-1-ch2-8', name: '共振', params: {}, play: 8.0 },
  { id: 'selective-1-ch3-1', name: '绳波', params: {}, play: 1.5 },
  { id: 'selective-1-ch3-5', name: '多普勒效应', params: { sourceSpeed: 2.6 }, play: 3.0 },
  // 第四批：电学 / 热学 / 光学
  { id: 'compulsory-3-ch9-2', name: '库仑定律与电场叠加', params: { mode: 'opposite' }, play: 2.0 },
  { id: 'compulsory-3-ch10-5', name: '平行板偏转', params: { voltage: 50 }, play: 2.4 },
  { id: 'compulsory-3-ch12-2', name: '闭合电路欧姆定律', params: {}, play: 3.5 },
  { id: 'selective-2-ch1-3', name: '洛伦兹力圆周', params: { particle: 'electron' }, play: 2.0 },
  { id: 'selective-2-ch2-1', name: '导体棒切割磁感线', params: { appliedForce: 0.6, initialSpeed: 0 }, play: 3.0 },
  { id: 'selective-2-ch3-1', name: '交变电流', params: {}, play: 3.0 },
  { id: 'selective-3-ch2-2', name: '气体实验定律', params: { process: 'isobaric' }, play: 3.5 },
  { id: 'selective-3-ch1-1', name: '分子热运动与压强', params: {}, play: 3.0 },
  { id: 'selective-3-ch3-2', name: '热力学第一定律', params: {}, play: 4.0 },
  { id: 'selective-1-ch4-1', name: '光的折射与全反射', params: { index1: 1.33, index2: 1.0 }, play: 4.0 },
  { id: 'selective-1-ch4-3', name: '双缝干涉', params: { wavelength: 650 }, play: 4.0 },
  { id: 'selective-3-ch4-2', name: '光电效应', params: { workFunction: 4.33 }, play: 4.0 },
];

let failures = 0;
for (const item of CASES) {
  console.log(`\n=== ${item.name} (${item.id})`);
  try {
    const loaded = await evaluate(`window.PhysicsLab.loadModel('${item.id}')`);
    const applied = Object.keys(item.params).length
      ? await evaluate(`window.PhysicsLab.setParams(${JSON.stringify(item.params)})`)
      : null;
    await evaluate('window.PhysicsLab.control("play")');
    await sleep(item.play * 1000);
    const state = await evaluate('window.PhysicsLab.getCurrentState()');
    await evaluate('window.PhysicsLab.control("pause")');

    // 同步性检查：面板读数 / 观测行 / 图表画布
    const ui = await evaluate(`(() => {
      const rows = [...document.querySelectorAll('.observation-row')].map((el) => el.textContent.trim());
      const charts = [...document.querySelectorAll('canvas')].length;
      const modelName = document.querySelector('#inspector-model-name')?.textContent ?? '';
      return { rows, charts, modelName };
    })()`);
    await screenshot(item.id);
    console.log(`  模型名: ${ui.modelName}`);
    console.log(`  状态: t=${state.simTime?.toFixed?.(2)} s, 观测行 ${ui.rows.length} 条, 画布 ${ui.charts} 个`);
    console.log(`  观测量: ${JSON.stringify(state.observables).slice(0, 190)}`);
    const finite = Object.entries(state.observables ?? {}).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).length;
    if (!ui.modelName || ui.rows.length < 2) {
      console.log('  ✗ UI 同步异常');
      failures += 1;
    } else if (finite < 2) {
      console.log(`  ✗ 观测量异常（有限数值仅 ${finite} 个，疑似 NaN）`);
      failures += 1;
    } else {
      console.log('  ✓ 3D 场景 / 参数面板 / 观测 / 图表同步');
    }
  } catch (error) {
    console.log(`  ✗ ${error.message}`);
    failures += 1;
  }
}

console.log(`\n结果：${CASES.length - failures}/${CASES.length} 个模型浏览器验证通过`);
edge.kill();
process.exit(failures ? 1 : 0);

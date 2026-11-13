/**
 * window.PhysicsLab 端到端验证（headless Edge + CDP）
 *
 *   node scripts/_agent-e2e.mjs
 *
 * 重点验证"同步"：API 调用后 3D 场景 / 右侧面板 / 曲线图表是否真的跟着变。
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const URL = 'http://127.0.0.1:5199/';
const PORT = 9222;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const shots = '/tmp/labshots';
mkdirSync(shots, { recursive: true });

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const edge = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=C:/Users/Administrator/AppData/Local/Temp/edge-lab-profile',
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
await sleep(1200);

async function evaluate(expression, { awaitPromise = true } = {}) {
  const result = await send('Runtime.evaluate', {
    expression, awaitPromise, returnByValue: true, userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
  }
  return result.result.value;
}

// 等页面把 App 建起来
for (let i = 0; i < 60; i++) {
  const ready = await evaluate('Boolean(window.PhysicsLab)', { awaitPromise: false });
  if (ready) break;
  await sleep(250);
}

const script = `(async () => {
  const steps = [];
  const log = (name, ok, detail) => steps.push({ name, ok: Boolean(ok), detail: detail === undefined ? '' : String(detail) });
  const L = window.PhysicsLab;
  const $ = (selector) => document.querySelector(selector);
  const rowCount = () => document.querySelectorAll('#observation-list .observation-row').length;
  const input = (key) => document.querySelector('[data-parameter="' + key + '"]');
  const toggle = (key) => document.querySelector('[data-view-option="' + key + '"]');

  log('window.PhysicsLab 已挂载', L && typeof L.getModels === 'function', L?.version);

  const models = L.getModels();
  log('getModels 返回 12 个可演示模型', models.length === 12, models.length);
  log('模型卡片带参数 desc / 范围 / 预设',
    models.every((m) => m.parameters.every((p) => typeof p.desc === 'string' && p.desc.length > 10))
    && models.every((m) => m.parameterSchema.type === 'object' && m.presets.length > 0));
  log('getModels(modelId) 返回单个对象', L.getModels('compulsory-2-ch6-6').id === 'compulsory-2-ch6-6');

  // ── 1. 载入 + 设参数 ──────────────────────────────────────
  let state = await L.loadModel('horizontal-projectile', { parameters: { height: 20, speedA: 12 } });
  log('loadModel 快照 modelId 正确', state.modelId === 'horizontal-projectile', state.modelId);
  log('loadModel 同时写入参数', state.parameters.height === 20 && state.parameters.speedA === 12,
    'height=' + state.parameters.height + ', speedA=' + state.parameters.speedA);
  log('时间从 0 开始', state.simTime === 0, state.simTime);
  log('URL 已同步（可分享）', location.search.includes('horizontal-projectile'), location.search);
  log('UI 标题/面包屑已同步', $('#page-model-name').textContent === '平抛运动', $('#page-model-name').textContent);
  log('UI 参数输入框已同步', input('height')?.value === '20' && input('speedA')?.value === '12',
    input('height')?.value + '/' + input('speedA')?.value);
  log('右侧观测面板已渲染', rowCount() >= 8, rowCount());
  log('曲线图表已挂载 2 张', document.querySelectorAll('#chart-body canvas').length === 2,
    document.querySelectorAll('#chart-body canvas').length);
  log('readout 与面板逐行一致', (() => {
    const dom = [...document.querySelectorAll('#observation-list .observation-row')]
      .map((row) => row.querySelector('span').textContent + '|' + row.querySelector('strong').textContent.replace(/\\s+/g, ' ').trim());
    return state.readout.length === dom.length && state.readout.every((item, index) => dom[index].startsWith(item.label + '|' + item.display));
  })(), state.readout.length + ' 行');

  // ── 2. 真实播放（走 rAF 时钟）────────────────────────────
  L.control('play');
  await new Promise((resolve) => { setTimeout(resolve, 1500); });
  log('播放中按钮显示"暂停演示"', $('#play-label').textContent === '暂停演示', $('#play-label').textContent);
  const playing = L.getCurrentState();
  L.control('pause');
  log('真实播放推进了模拟时间', playing.simTime > 0.05, playing.simTime);
  log('播放中曲线持续采样', playing.charts[0].points >= 3, playing.charts[0].points);
  log('暂停后按钮复原', $('#play-label').textContent === '开始演示', $('#play-label').textContent);

  // ── 3. advance 快进到落地（模型结束会自动停在落地时刻）──
  const landTime = Math.sqrt((2 * 20) / 9.8);
  const fast = L.advance(5);
  log('advance 在模型结束时自动停住', Math.abs(fast.simTime - landTime) < 0.02,
    'simTime=' + fast.simTime + '，落地时刻 ' + landTime.toFixed(4));
  log('落地后高度归零', Math.abs(fast.observables.y) < 1e-9, fast.observables.y);
  log('快进也按 30 Hz 采样曲线', fast.charts[0].points >= 30, fast.charts[0].points);
  log('advance 后时间读数同步', $('#time-value').textContent === fast.simTime.toFixed(3), $('#time-value').textContent);

  // ── 4. setParams：只改一个键，其余保留，并复位 ────────────
  const changed = L.setParams({ speedA: 18 });
  log('setParams 时间归零', changed.simTime === 0, changed.simTime);
  log('setParams 保留未传参数', changed.parameters.height === 20, changed.parameters.height);
  log('setParams 后 UI 输入框同步', input('speedA')?.value === '18', input('speedA')?.value);
  log('setParams 后曲线只剩 t=0 起点', changed.charts[0].points <= 1, changed.charts[0].points);
  const doubled = L.setParams({ speedA: '20' });
  log('宽容解析数字字符串', doubled.parameters.speedA === 20, doubled.parameters.speedA);

  // ── 5. 错误契约 ──────────────────────────────────────────
  let outOfRange = null;
  try { L.setParams({ speedA: 999 }); } catch (error) { outOfRange = error; }
  log('越界参数抛 PhysicsLabError', outOfRange?.name === 'PhysicsLabError' && outOfRange.code === 'INVALID_PARAMETERS', outOfRange?.code);
  log('异常信息带合法范围', /-?\\d+(\\.\\d+)?~-?\\d+/.test(outOfRange?.message ?? ''), outOfRange?.message.slice(0, 70));
  let unknownKey = null;
  try { L.setParams({ v0: 10 }); } catch (error) { unknownKey = error; }
  log('未知参数报错并列出可用参数', /未知参数/.test(unknownKey?.message ?? '') && /可用参数/.test(unknownKey?.message ?? ''));
  let unknownModel = null;
  try { await L.loadModel('projectile'); } catch (error) { unknownModel = error; }
  log('未知模型报错并给出候选 id', unknownModel?.code === 'UNKNOWN_MODEL' && /horizontal-projectile/.test(unknownModel?.message ?? ''));
  let badAction = null;
  try { L.control('fast-forward'); } catch (error) { badAction = error; }
  log('非法 action 报错', badAction?.code === 'INVALID_ARGUMENT');

  // ── 6. 预设跨模型自动载入 ────────────────────────────────
  const preset = await L.applyPreset('compulsory-2-ch6-6/critical');
  log('applyPreset 自动载入目标模型', preset.modelId === 'compulsory-2-ch6-6', preset.modelId);
  log('预设参数生效（v=10）', preset.parameters.speed === 10, preset.parameters.speed);
  log('临界速度读数 √(gR)≈9.9', Math.abs(preset.observables.critical - Math.sqrt(98)) < 1e-6, preset.observables.critical);
  log('切换模型后面板重建（5 个参数）', document.querySelectorAll('#parameter-list .parameter-row').length === 5,
    document.querySelectorAll('#parameter-list .parameter-row').length);
  log('布尔参数渲染成开关', Boolean(document.querySelector('[data-parameter-toggle="concave"]')));
  const airborneAt = (() => {
    let minRatio = Infinity;
    let flight = 0;
    for (let i = 0; i < 24; i++) {
      const s = L.advance(0.25);
      minRatio = Math.min(minRatio, s.observables.ratio);
      flight = s.observables.flight;
      if (flight > 0 && i >= 8) break;
    }
    return { minRatio, flight };
  })();
  log('临界速度下腾空（N/mg 降到 0）', airborneAt.minRatio < 0.02, airborneAt.minRatio);
  log('腾空后累计飞行时长 > 0', airborneAt.flight > 0, airborneAt.flight);

  // ── 7. 倍速与 UI 下拉同步 ────────────────────────────────
  const speed = L.control('speed', 1.5);
  log('倍速生效', speed.speed === 1.5, speed.speed);
  log('倍速下拉同步到 1.5', $('#speed-select').value === '1.5', $('#speed-select').value);
  L.control('speed', 1);

  // ── 8. 显示开关：3D 与面板同时变 ─────────────────────────
  const before = window.__labArrows;
  L.setViewOptions({ forceVectors: false });
  log('显示开关写进状态', L.getCurrentState().viewOptions.forceVectors === false);
  log('面板复选框同步', toggle('forceVectors')?.checked === false);
  let badView = null;
  try { L.setViewOptions({ nope: true }); } catch (error) { badView = error; }
  log('未知显示开关报错', badView?.code === 'INVALID_ARGUMENT');
  L.setViewOptions({ forceVectors: true });

  // ── 9. schema / tool 同源 ────────────────────────────────
  const schema = L.getModelSchema('compulsory-2-ch6-6');
  log('getModelSchema 返回入参 JSON Schema',
    schema.type === 'object' && schema.properties.speed.maximum === 20 && schema.required.length === 0);
  const catalog = L.getToolCatalog();
  log('getToolCatalog 与 public/agent-tools.json 同源',
    catalog.tools.length === 8 && catalog.models.length === 12 && catalog.modelTools.length === 12);
  const fetched = await fetch('/agent-tools.json').then((response) => response.json());
  log('/agent-tools.json 可被宿主直接下载', fetched.models.length === 12 && fetched.tools.length === 8);

  // ── 10. reset / step ────────────────────────────────────
  L.control('reset');
  log('control(reset) 回到 0 时刻', L.getCurrentState().simTime === 0);
  L.control('step');
  const stepped = L.getCurrentState();
  log('control(step) 前进一个固定步长', Math.abs(stepped.simTime - 1 / 120) < 2e-6, stepped.simTime);

  // 收尾：让截图停在"腾空"这一刻（只为目视确认 3D 真的被 API 驱动）
  await L.applyPreset('compulsory-2-ch6-6/airborne');
  L.advance(2.4);
  log('收尾截图停在腾空瞬间', L.getCurrentState().observables.flight > 0, L.getCurrentState().observables.flight);

  return { steps, failed: steps.filter((step) => !step.ok).length };
})()`;

let report;
try {
  report = await evaluate(script);
} catch (error) {
  console.error('页面内脚本异常：', error.message);
  process.exitCode = 1;
}

if (report) {
  for (const step of report.steps) {
    console.log(`  ${step.ok ? '✓' : '✗'} ${step.name}${step.detail ? ` — ${step.detail}` : ''}`);
  }
  console.log(`\n结果：${report.steps.length - report.failed} 项通过，${report.failed} 项失败`);

  // 截图：验证 3D 场景确实渲染出来了
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${shots}/agent-api.png`, Buffer.from(shot.data, 'base64'));
  const rect = await evaluate(`(() => {
    const box = document.querySelector('#stage').getBoundingClientRect();
    return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  })()`, { awaitPromise: false });
  const clipped = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { ...rect, scale: 1.4 },
  });
  writeFileSync(`${shots}/agent-stage.png`, Buffer.from(clipped.data, 'base64'));
  console.log(`截图：${shots}/agent-api.png、${shots}/agent-stage.png`);
}

socket.close();
edge.kill();
if (report?.failed) process.exitCode = 1;

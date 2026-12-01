import { formatNumber } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  estimateFromArea,
  evaluateRC,
  peakCurrentMa,
  sampleTheoreticalCurve,
  timeConstant,
} from './physics.js';

const MAX_TIME_WINDOW = 16; // s

const state = {
  params: { ...DEFAULT_PARAMS },
  mode: 'open', // 'charge' | 'open' | 'discharge'
  running: true,
  view: '3d',
  tGlobal: 0,
  tPhaseStart: 0,
  uPhaseStart: 0,
  uCurrent: 0,
  iCurrent: 0,
  qCurrent: 0,
  historyI: [{ x: 0, y: 0 }],
  historyU: [{ x: 0, y: 0 }],
  phaseHistoryI: [],
  chargeFlowPhase: 0,
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const swCharge = $('sw-charge');
const swOpen = $('sw-open');
const swDischarge = $('sw-discharge');
const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');

const sliderU0 = $('slider-u0');
const sliderR = $('slider-r');
const sliderC = $('slider-c');
const labelU0 = $('label-u0');
const labelR = $('label-r');
const labelC = $('label-c');

const readoutTime = $('readout-time');
const valI = $('val-i');
const valU = $('val-u');
const valQ = $('val-q');
const valTau = $('val-tau');

const plotItHost = $('plot-it');
const plotUtHost = $('plot-ut');
const badgeMode2d = $('badge-mode-2d');
const badgeTau2d = $('badge-tau-2d');
const avQ = $('av-q');
const avCEst = $('av-c-est');
const avCSet = $('av-c-set');
const avErr = $('av-err');

// ─────────────────────────────────────────────────────────────
// 3D 实验台构建（纯现象与仪器表盘，无浮空文字或力学箭头）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.42, phi: 1.02, radius: 9.8, target: [0, 0.7, 0] },
    onFallback(msg) {
      webglBannerText.textContent = msg;
      webglBanner.hidden = false;
      btnView3d.disabled = true;
      btnView3d.setAttribute('aria-disabled', 'true');
      setView('2d');
    },
  });
  if (!stage3d) return;

  const { THREE, scene } = stage3d;

  // 实验台底板
  const tableGeo = new THREE.BoxGeometry(11.2, 0.34, 6.8);
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 });
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.position.set(0, -0.17, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(10.8, 18, 0xcbc4b4, 0xdad4c6);
  grid.position.y = 0.005;
  scene.add(grid);

  // 1) 直流稳压电源（左侧）
  const psuGroup = new THREE.Group();
  psuGroup.position.set(-3.4, 0, -1.1);
  const psuBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.5, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.45, metalness: 0.2 }),
  );
  psuBody.position.y = 0.75;
  psuBody.castShadow = true;
  psuGroup.add(psuBody);

  const psuPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.2, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.5 }),
  );
  psuPanel.position.set(0, 0.78, 0.76);
  psuGroup.add(psuPanel);

  const posPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.22, 16),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.3 }),
  );
  posPost.rotation.x = Math.PI / 2;
  posPost.position.set(0.55, 0.42, 0.86);
  psuGroup.add(posPost);

  const negPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.22, 16),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.3, metalness: 0.3 }),
  );
  negPost.rotation.x = Math.PI / 2;
  negPost.position.set(-0.55, 0.42, 0.86);
  psuGroup.add(negPost);

  const psuLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.8,
  });
  const psuLed = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), psuLedMat);
  psuLed.position.set(-0.6, 1.12, 0.8);
  psuGroup.add(psuLed);
  scene.add(psuGroup);

  // 2) 单刀双掷开关 S（中前）
  const swGroup = new THREE.Group();
  swGroup.position.set(-0.7, 0, 1.35);
  const swBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.2, 1.3),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.65 }),
  );
  swBase.position.y = 0.1;
  swBase.castShadow = true;
  swGroup.add(swBase);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.25, metalness: 0.85 });
  const pivotPost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16), brassMat);
  pivotPost.position.set(0, 0.34, 0.36);
  swGroup.add(pivotPost);

  const contact1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16), brassMat);
  contact1.position.set(-0.65, 0.34, -0.25);
  swGroup.add(contact1);

  const contact2 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16), brassMat);
  contact2.position.set(0.65, 0.34, -0.25);
  swGroup.add(contact2);

  // 可旋转刀闸臂
  const bladePivot = new THREE.Group();
  bladePivot.position.set(0, 0.42, 0.36);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.95), brassMat);
  blade.position.set(0, 0, -0.42);
  bladePivot.add(blade);
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.32, 14),
    new THREE.MeshStandardMaterial({ color: 0x1c2422, roughness: 0.5 }),
  );
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0, 0.04, -0.92);
  bladePivot.add(handle);
  swGroup.add(bladePivot);
  scene.add(swGroup);

  // 3) 透明可视平行板电容器（右侧核心装置）
  const capGroup = new THREE.Group();
  capGroup.position.set(2.85, 0, -0.35);

  const capBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.22, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
  );
  capBase.position.y = 0.11;
  capBase.castShadow = true;
  capGroup.add(capBase);

  const capGlass = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 2.0, 1.5),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
      roughness: 0.08,
      transmission: 0.3,
    }),
  );
  capGlass.position.y = 1.22;
  capGroup.add(capGlass);

  const posPlateMat = new THREE.MeshStandardMaterial({
    color: 0xd97757,
    emissive: 0xdc2626,
    emissiveIntensity: 0.05,
    metalness: 0.65,
    roughness: 0.25,
  });
  const negPlateMat = new THREE.MeshStandardMaterial({
    color: 0x6488b8,
    emissive: 0x2563eb,
    emissiveIntensity: 0.05,
    metalness: 0.65,
    roughness: 0.25,
  });

  const posPlate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 1.1), posPlateMat);
  posPlate.position.set(-0.36, 1.22, 0);
  posPlate.castShadow = true;
  capGroup.add(posPlate);

  const negPlate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 1.1), negPlateMat);
  negPlate.position.set(0.36, 1.22, 0);
  negPlate.castShadow = true;
  capGroup.add(negPlate);

  const dielectricMat = new THREE.MeshStandardMaterial({
    color: 0x205749,
    emissive: 0x0f766e,
    emissiveIntensity: 0.0,
    transparent: true,
    opacity: 0.12,
  });
  const dielectric = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.38, 1.02), dielectricMat);
  dielectric.position.set(0, 1.22, 0);
  capGroup.add(dielectric);
  scene.add(capGroup);

  // 4) 双向灵敏指针电流表（中后）
  const meterGroup = new THREE.Group();
  meterGroup.position.set(-0.3, 0, -1.55);
  const meterBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 1.45, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.05 }),
  );
  meterBody.position.y = 0.725;
  meterBody.castShadow = true;
  meterGroup.add(meterBody);

  const dialFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.66, 0.95),
    new THREE.MeshBasicMaterial({ color: 0xfffdf8 }),
  );
  dialFace.position.set(0, 0.82, 0.56);
  meterGroup.add(dialFace);

  // 刻度弧线（充电绿右、放电琥珀左）
  const arcPoints = [];
  for (let i = 0; i <= 24; i += 1) {
    const a = -0.85 + (1.7 * i) / 24;
    arcPoints.push(new THREE.Vector3(Math.sin(a) * 0.62, 0.42 + Math.cos(a) * 0.62, 0.57));
  }
  const arcLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcPoints),
    new THREE.LineBasicMaterial({ color: 0x1a2b4c }),
  );
  meterGroup.add(arcLine);

  const needlePivot = new THREE.Group();
  needlePivot.position.set(0, 0.42, 0.58);
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.64, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  needle.position.y = 0.28;
  needlePivot.add(needle);
  meterGroup.add(needlePivot);
  scene.add(meterGroup);

  // 5) 限流电阻 R（右前）
  const resGroup = new THREE.Group();
  resGroup.position.set(2.35, 0, 1.55);
  const resBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.16, 0.72),
    new THREE.MeshStandardMaterial({ color: 0xd6d3c9, roughness: 0.7 }),
  );
  resBase.position.y = 0.08;
  resGroup.add(resBase);
  const resCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 1.05, 20),
    new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.45 }),
  );
  resCore.rotation.z = Math.PI / 2;
  resCore.position.y = 0.42;
  resCore.castShadow = true;
  resGroup.add(resCore);
  scene.add(resGroup);

  // 6) 导联电路铜线 + 动态电流粒子（清晰直观表现充/放电回路与方向）
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.35 });
  const makeWire = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.042, 8, false), wireMat);
    scene.add(mesh);
    return curve;
  };

  const chargePath = makeWire([
    [-2.85, 0.42, -0.24],
    [-2.2, 0.25, 0.6],
    [-1.35, 0.38, 1.1],
  ]);
  const mainBranch = makeWire([
    [-0.7, 0.38, 1.71],
    [0.8, 0.28, 1.72],
    [1.6, 0.42, 1.55],
    [3.1, 0.42, 1.55],
    [3.1, 0.45, 0.5],
    [2.5, 0.45, -0.35],
  ]);
  const returnBranch = makeWire([
    [3.2, 0.45, -0.35],
    [3.2, 0.25, -1.55],
    [0.7, 0.35, -1.55],
    [-1.3, 0.35, -1.55],
    [-3.95, 0.42, -0.24],
  ]);
  const dischargeReturn = makeWire([
    [-0.05, 0.38, 1.1],
    [0.45, 0.24, -0.35],
    [0.7, 0.35, -1.55],
  ]);

  // 动态电流载流子指示球（沿主干支路流动）
  const dots = [];
  const dotGeo = new THREE.SphereGeometry(0.085, 12, 12);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x205749 });
  for (let i = 0; i < 10; i += 1) {
    const m = new THREE.Mesh(dotGeo, dotMat);
    m.visible = false;
    scene.add(m);
    dots.push(m);
  }

  sceneParts = {
    bladePivot,
    needlePivot,
    posPlateMat,
    negPlateMat,
    dielectricMat,
    dots,
    dotMat,
    mainBranch,
    chargePath,
    returnBranch,
    dischargeReturn,
  };
}

// ─────────────────────────────────────────────────────────────
// 状态与视图同步
// ─────────────────────────────────────────────────────────────
function setView(nextView) {
  if (nextView === '3d' && !stage3d) return;
  state.view = nextView;
  const is3d = nextView === '3d';
  pane3d.hidden = !is3d;
  pane2d.hidden = is3d;
  btnView3d.setAttribute('aria-pressed', String(is3d));
  btnView2d.setAttribute('aria-pressed', String(!is3d));
  if (is3d && stage3d) {
    requestAnimationFrame(() => stage3d.resize());
  } else {
    render2DPlots();
  }
}

function switchMode(nextMode) {
  if (state.mode === nextMode) return;
  state.mode = nextMode;
  state.tPhaseStart = state.tGlobal;
  state.uPhaseStart = state.uCurrent;
  state.phaseHistoryI = [];

  const instant = evaluateRC(state.params, state.mode, state.uPhaseStart, 0);
  state.uCurrent = instant.uC;
  state.iCurrent = instant.iMa;
  state.qCurrent = instant.qMc;
  state.historyI.push({ x: state.tGlobal, y: state.iCurrent });
  state.historyU.push({ x: state.tGlobal, y: state.uCurrent });
  state.phaseHistoryI.push({ x: 0, y: state.iCurrent });

  swCharge.setAttribute('aria-pressed', String(nextMode === 'charge'));
  swOpen.setAttribute('aria-pressed', String(nextMode === 'open'));
  swDischarge.setAttribute('aria-pressed', String(nextMode === 'discharge'));
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function resetExperiment() {
  state.mode = 'open';
  state.tGlobal = 0;
  state.tPhaseStart = 0;
  state.uPhaseStart = 0;
  state.uCurrent = 0;
  state.iCurrent = 0;
  state.qCurrent = 0;
  state.historyI = [{ x: 0, y: 0 }];
  state.historyU = [{ x: 0, y: 0 }];
  state.phaseHistoryI = [];
  swCharge.setAttribute('aria-pressed', 'false');
  swOpen.setAttribute('aria-pressed', 'true');
  swDischarge.setAttribute('aria-pressed', 'false');
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function syncParamsFromSliders() {
  state.params.U0 = Number(sliderU0.value);
  state.params.Rk = Number(sliderR.value);
  state.params.Cu = Number(sliderC.value);
  labelU0.textContent = `${formatNumber(state.params.U0, 1)} V`;
  labelR.textContent = `${formatNumber(state.params.Rk, 1)} kΩ`;
  labelC.textContent = `${Math.round(state.params.Cu)} μF`;

  // 参数变更时以当前电容电压为新阶段初值连续演化
  state.tPhaseStart = state.tGlobal;
  state.uPhaseStart = Math.min(state.uCurrent, state.params.U0);
  state.phaseHistoryI = [{ x: 0, y: evaluateRC(state.params, state.mode, state.uPhaseStart, 0).iMa }];
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function updateReadouts() {
  const tau = timeConstant(state.params);
  readoutTime.textContent = `t = ${formatNumber(state.tGlobal, 2)} s`;
  valI.textContent = `${state.iCurrent >= 0 ? '+' : ''}${formatNumber(state.iCurrent, 2)} mA`;
  valU.textContent = `${formatNumber(state.uCurrent, 2)} V`;
  valQ.textContent = `${formatNumber(state.qCurrent, 2)} mC`;
  valTau.textContent = `${formatNumber(tau, 2)} s`;

  const modeText = state.mode === 'charge'
    ? '当前：充电中（开关拨向 1）'
    : state.mode === 'discharge'
      ? '当前：放电中（开关拨向 2）'
      : '当前：待机（开关断开）';
  badgeMode2d.textContent = modeText;
  badgeTau2d.textContent = `τ = RC = ${formatNumber(tau, 2)} s`;

  const deltaU = state.uCurrent - state.uPhaseStart;
  const est = estimateFromArea(state.phaseHistoryI, deltaU);
  avQ.textContent = `${formatNumber(Math.abs(est.qMc), 2)} mC`;
  avCSet.textContent = `${Math.round(state.params.Cu)} μF`;
  if (Number.isFinite(est.estimatedCu) && state.phaseHistoryI.length > 4) {
    avCEst.textContent = `${formatNumber(est.estimatedCu, 1)} μF`;
    const errPct = (Math.abs(est.estimatedCu - state.params.Cu) / state.params.Cu) * 100;
    avErr.textContent = `${formatNumber(errPct, 2)}%`;
  } else {
    avCEst.textContent = '待充/放电采集';
    avErr.textContent = '—';
  }
}

function render2DPlots() {
  const iPeak = Math.max(1.5, peakCurrentMa(state.params) * 1.15);
  const tMax = Math.max(MAX_TIME_WINDOW, Math.ceil(state.tGlobal + 1));
  const tMin = Math.max(0, tMax - MAX_TIME_WINDOW);
  const tau = timeConstant(state.params);

  const visibleI = state.historyI.filter((p) => p.x >= tMin - 0.2);
  const visibleU = state.historyU.filter((p) => p.x >= tMin - 0.2);

  const theo = state.mode !== 'open'
    ? sampleTheoreticalCurve(state.params, state.mode, state.uPhaseStart, Math.min(MAX_TIME_WINDOW, 6 * tau), 80)
    : { iPoints: [], uPoints: [] };
  const shiftedTheoI = theo.iPoints.map((p) => ({ x: p.x + state.tPhaseStart, y: p.y }));
  const shiftedTheoU = theo.uPoints.map((p) => ({ x: p.x + state.tPhaseStart, y: p.y }));

  const vLines = state.mode !== 'open'
    ? [{ x: state.tPhaseStart + tau, color: '#b45309', label: 't₀ + τ' }]
    : [];

  renderSciPlot(plotItHost, {
    width: 660,
    height: 215,
    xDomain: [tMin, tMax],
    yDomain: [-iPeak, iPeak],
    xLabel: '时间 t (s)',
    yLabel: '电流 i (mA)',
    vLines,
    series: [
      { points: shiftedTheoI, color: '#94a3b8', dash: '5 4', width: 1.5 },
      {
        points: visibleI,
        color: state.mode === 'discharge' ? '#b45309' : '#205749',
        fill: state.mode === 'discharge' ? '#f59e0b' : '#205749',
        fillOpacity: 0.22,
        baseline: 0,
        width: 2.4,
      },
    ],
    markers: [{ x: state.tGlobal, y: state.iCurrent, color: '#1A2B4C' }],
    legend: [
      { label: '实测 i(t)', color: '#205749' },
      { label: '理论曲线', color: '#94a3b8', dash: '5 4' },
    ],
  });

  renderSciPlot(plotUtHost, {
    width: 660,
    height: 205,
    xDomain: [tMin, tMax],
    yDomain: [0, Math.max(6, state.params.U0 * 1.15)],
    xLabel: '时间 t (s)',
    yLabel: '电压 uC (V)',
    vLines,
    hLines: [{ y: state.params.U0, color: '#1A2B4C', dash: '4 4' }],
    series: [
      { points: shiftedTheoU, color: '#94a3b8', dash: '5 4', width: 1.5 },
      { points: visibleU, color: '#1A2B4C', width: 2.4 },
    ],
    markers: [{ x: state.tGlobal, y: state.uCurrent, color: '#205749' }],
    legend: [
      { label: '电容电压 uC', color: '#1A2B4C' },
      { label: '电源电动势 U₀', color: '#1A2B4C', dash: '4 4' },
    ],
  });
}

// ─────────────────────────────────────────────────────────────
// 主仿真循环
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();
let sampleAccum = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.running && state.mode !== 'open') {
    state.tGlobal += dt;
    const tLocal = state.tGlobal - state.tPhaseStart;
    const res = evaluateRC(state.params, state.mode, state.uPhaseStart, tLocal);
    state.uCurrent = res.uC;
    state.iCurrent = res.iMa;
    state.qCurrent = res.qMc;

    sampleAccum += dt;
    if (sampleAccum >= 0.04) {
      sampleAccum = 0;
      state.historyI.push({ x: state.tGlobal, y: state.iCurrent });
      state.historyU.push({ x: state.tGlobal, y: state.uCurrent });
      state.phaseHistoryI.push({ x: tLocal, y: state.iCurrent });
      if (state.historyI.length > 900) {
        state.historyI.shift();
        state.historyU.shift();
      }
      updateReadouts();
      if (state.view === '2d') render2DPlots();
    }
  }

  // 更新 3D 实验台动画
  if (stage3d && sceneParts) {
    const targetAngle = state.mode === 'charge' ? 0.56 : state.mode === 'discharge' ? -0.56 : 0;
    sceneParts.bladePivot.rotation.y += (targetAngle - sceneParts.bladePivot.rotation.y) * Math.min(1, dt * 10);

    const iMax = Math.max(1, peakCurrentMa(state.params));
    const needleTarget = -(state.iCurrent / iMax) * 0.78;
    sceneParts.needlePivot.rotation.z += (needleTarget - sceneParts.needlePivot.rotation.z) * Math.min(1, dt * 12);

    const ratio = state.params.U0 > 0 ? state.uCurrent / state.params.U0 : 0;
    sceneParts.posPlateMat.emissiveIntensity = 0.04 + ratio * 0.65;
    sceneParts.negPlateMat.emissiveIntensity = 0.04 + ratio * 0.65;
    sceneParts.dielectricMat.emissiveIntensity = ratio * 0.55;
    sceneParts.dielectricMat.opacity = 0.08 + ratio * 0.34;

    const absI = Math.abs(state.iCurrent);
    if (absI > 0.04 && state.mode !== 'open') {
      const speed = (state.iCurrent / iMax) * 0.75;
      state.chargeFlowPhase = (state.chargeFlowPhase + speed * dt + 10) % 1;
      sceneParts.dotMat.color.setHex(state.mode === 'charge' ? 0x205749 : 0xb45309);
      const count = sceneParts.dots.length;
      for (let i = 0; i < count; i += 1) {
        const u = (state.chargeFlowPhase + i / count) % 1;
        const pt = sceneParts.mainBranch.getPointAt(u);
        sceneParts.dots[i].position.copy(pt);
        sceneParts.dots[i].visible = true;
      }
    } else {
      for (const dot of sceneParts.dots) dot.visible = false;
    }

    if (state.view === '3d') stage3d.render();
  }
}

// 绑定事件
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));
swCharge.addEventListener('click', () => switchMode('charge'));
swOpen.addEventListener('click', () => switchMode('open'));
swDischarge.addEventListener('click', () => switchMode('discharge'));

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});
btnReset.addEventListener('click', resetExperiment);

sliderU0.addEventListener('input', syncParamsFromSliders);
sliderR.addEventListener('input', syncParamsFromSliders);
sliderC.addEventListener('input', syncParamsFromSliders);

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-capacitor')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.35, phi: 1.12, radius: 4.5, target: [2.85, 1.1, -0.35] }));
$('cam-meter')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.0, phi: 1.24, radius: 3.8, target: [-0.3, 0.8, -1.55] }));

// 初始化
build3DLab();
syncParamsFromSliders();
// 默认开启一次充电方便教师打开即可观察现象
switchMode('charge');
requestAnimationFrame(tick);

import { clamp, formatNumber } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  R_RANGE,
  evaluateCircuit,
  fitUIPoints,
  samplePowerVsR,
  sampleTheoreticalUILine,
} from './physics.js';

const INITIAL_SWEEP_R = [8.5, 5.2, 3.4, 2.2, 1.35, 0.8];

function buildSamplesForRList(params, rList) {
  return rList.map((R) => {
    const st = evaluateCircuit({ ...params, R, switchClosed: true });
    return { R: st.R, I: st.I, U: st.U };
  });
}

const state = {
  params: { ...DEFAULT_PARAMS },
  running: false,        // 自动扫阻采集开关
  sweepProgress: 0,      // 0 -> 1
  lastSweepSampleR: null,
  view: '3d',
  samples: [],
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

const swClosed = $('sw-closed');
const swOpen = $('sw-open');
const btnSample = $('btn-sample');
const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');
const presetTypical = $('preset-typical');
const presetPmax = $('preset-pmax');
const presetOpen = $('preset-open');

const sliderR = $('slider-r');
const sliderE = $('slider-e');
const sliderIntr = $('slider-intr');
const labelR = $('label-r');
const labelE = $('label-e');
const labelIntr = $('label-intr');
const labelMeterMode = $('label-meter-mode');
const modeIdeal = $('mode-ideal');
const modeShunt = $('mode-shunt');

const readoutStatus = $('readout-status');
const valI = $('val-i');
const valU = $('val-u');
const valP = $('val-p');
const valPmax = $('val-pmax');

const plotUiHost = $('plot-ui');
const plotPrHost = $('plot-pr');
const badgeFit2d = $('badge-fit-2d');
const badgePmax2d = $('badge-pmax-2d');
const fvCount = $('fv-count');
const fvE = $('fv-e');
const fvR = $('fv-r');
const fvR2 = $('fv-r2');

// ─────────────────────────────────────────────────────────────
// 3D 伏安法实验台构建（纯仪器物理形态，无浮空文字或 ArrowHelper）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function createMeterDialMarks(THREE, radius, count = 12) {
  const group = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0x1a2b4c });
  for (let i = 0; i <= count; i += 1) {
    const angle = -0.82 + (1.64 * i) / count;
    const inner = i % 3 === 0 ? radius * 0.78 : radius * 0.86;
    const pts = [
      new THREE.Vector3(Math.sin(angle) * inner, Math.cos(angle) * inner, 0),
      new THREE.Vector3(Math.sin(angle) * radius, Math.cos(angle) * radius, 0),
    ];
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }
  return group;
}

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.36, phi: 1.02, radius: 10.2, target: [0.1, 0.7, 0] },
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

  // 1) 实验台面与网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 0.34, 6.8),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0, -0.17, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(11.0, 18, 0xcbc4b4, 0xdad4c6);
  grid.position.y = 0.005;
  scene.add(grid);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.28, metalness: 0.84 });
  const redPostMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.2 });
  const blackPostMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.35, metalness: 0.2 });

  // 2) 干电池与电池盒（左后 [-3.5, 0, -1.0]）
  const cellGroup = new THREE.Group();
  cellGroup.position.set(-3.5, 0, -1.0);

  const holderBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.24, 2.35),
    new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.6, metalness: 0.15 }),
  );
  holderBase.position.y = 0.12;
  holderBase.castShadow = true;
  cellGroup.add(holderBase);

  const cellBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 1.35, 24),
    new THREE.MeshStandardMaterial({ color: 0x205749, roughness: 0.38, metalness: 0.15 }),
  );
  cellBody.rotation.x = Math.PI / 2;
  cellBody.position.set(0, 0.66, 0.02);
  cellBody.castShadow = true;
  cellGroup.add(cellBody);

  const cellJacketCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.465, 0.465, 0.22, 24),
    new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.3, metalness: 0.72 }),
  );
  cellJacketCap.rotation.x = Math.PI / 2;
  cellJacketCap.position.set(0, 0.66, 0.6);
  cellGroup.add(cellJacketCap);

  const cellPosNub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.14, 18),
    brassMat,
  );
  cellPosNub.rotation.x = Math.PI / 2;
  cellPosNub.position.set(0, 0.66, 0.77);
  cellGroup.add(cellPosNub);

  const cellPosPost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 16), redPostMat);
  cellPosPost.position.set(0.55, 0.3, 0.9);
  cellGroup.add(cellPosPost);

  const cellNegPost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 16), blackPostMat);
  cellNegPost.position.set(-0.55, 0.3, -0.9);
  cellGroup.add(cellNegPost);
  scene.add(cellGroup);

  // 3) 单刀单掷开关 S（左前 [-2.05, 0, 1.65]）
  const swGroup = new THREE.Group();
  swGroup.position.set(-2.05, 0, 1.65);
  const swBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 0.2, 1.05),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.65 }),
  );
  swBase.position.y = 0.1;
  swBase.castShadow = true;
  swGroup.add(swBase);

  const swPivotPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 16), brassMat);
  swPivotPost.position.set(-0.52, 0.32, 0);
  swGroup.add(swPivotPost);

  const swClipPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 16), brassMat);
  swClipPost.position.set(0.52, 0.32, 0);
  swGroup.add(swClipPost);

  const bladePivot = new THREE.Group();
  bladePivot.position.set(-0.52, 0.42, 0);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 0.1), brassMat);
  blade.position.set(0.52, 0, 0);
  bladePivot.add(blade);
  const swHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.34, 14),
    new THREE.MeshStandardMaterial({ color: 0x1c2422, roughness: 0.5 }),
  );
  swHandle.rotation.z = Math.PI / 2;
  swHandle.position.set(1.12, 0.05, 0);
  bladePivot.add(swHandle);
  swGroup.add(bladePivot);
  scene.add(swGroup);

  // 4) 滑动变阻器 R（中右前 [1.65, 0, 1.55]）
  const rheoGroup = new THREE.Group();
  rheoGroup.position.set(1.65, 0, 1.55);

  const rheoBase = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.18, 1.15),
    new THREE.MeshStandardMaterial({ color: 0xd8d4c7, roughness: 0.72 }),
  );
  rheoBase.position.y = 0.09;
  rheoBase.receiveShadow = true;
  rheoGroup.add(rheoBase);

  const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.52, metalness: 0.25 });
  for (const sx of [-1.62, 1.62]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.96, 0.85), standMat);
    leg.position.set(sx, 0.66, 0);
    leg.castShadow = true;
    rheoGroup.add(leg);
  }

  // 瓷筒与绕线电阻丝
  const ceramicTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 3.05, 24),
    new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.55 }),
  );
  ceramicTube.rotation.z = Math.PI / 2;
  ceramicTube.position.set(0, 0.58, 0);
  ceramicTube.castShadow = true;
  rheoGroup.add(ceramicTube);

  const wireCoilMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.75 });
  for (let i = -14; i <= 14; i += 1) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.288, 0.016, 8, 22), wireCoilMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(i * 0.098, 0.58, 0);
    rheoGroup.add(ring);
  }

  // 滑杆
  const slideRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.88 }),
  );
  slideRod.rotation.z = Math.PI / 2;
  slideRod.position.set(0, 1.05, 0);
  rheoGroup.add(slideRod);

  // 可移动滑片组件（随 R 滑动）
  const sliderWiper = new THREE.Group();
  sliderWiper.position.set(-0.6, 1.05, 0);
  const wiperBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.24, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
  );
  sliderWiper.add(wiperBlock);
  const wiperKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.2, 18),
    new THREE.MeshStandardMaterial({ color: 0x205749, roughness: 0.4 }),
  );
  wiperKnob.position.y = 0.2;
  sliderWiper.add(wiperKnob);
  const wiperShoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.16), brassMat);
  wiperShoe.position.y = -0.18;
  sliderWiper.add(wiperShoe);
  rheoGroup.add(sliderWiper);

  // 变阻器接线柱（左下、右上）
  const rheoPostLow = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.24, 14), blackPostMat);
  rheoPostLow.position.set(-1.62, 0.32, 0.32);
  rheoGroup.add(rheoPostLow);

  const rheoPostTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.24, 14), redPostMat);
  rheoPostTop.position.set(1.62, 1.18, 0);
  rheoGroup.add(rheoPostTop);
  scene.add(rheoGroup);

  // 5) 电压表 V（中后 [-0.35, 0, -1.55]）与电流表 A（右后 [2.55, 0, -1.45]）
  function buildMeter(posX, posZ, accentHex) {
    const group = new THREE.Group();
    group.position.set(posX, 0, posZ);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 1.5, 1.12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.06 }),
    );
    body.position.y = 0.75;
    body.castShadow = true;
    group.add(body);

    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(1.88, 1.16, 0.06),
      new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.45 }),
    );
    bezel.position.set(0, 0.82, 0.54);
    group.add(bezel);

    const dialFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.72, 1.0),
      new THREE.MeshBasicMaterial({ color: 0xfffdf8 }),
    );
    dialFace.position.set(0, 0.82, 0.58);
    group.add(dialFace);

    const ticks = createMeterDialMarks(THREE, 0.65, 12);
    ticks.position.set(0, 0.44, 0.585);
    group.add(ticks);

    const needlePivot = new THREE.Group();
    needlePivot.position.set(0, 0.44, 0.595);
    const needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.66, 0.02),
      new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
    );
    needle.position.y = 0.28;
    needlePivot.add(needle);
    group.add(needlePivot);

    const pRed = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 14), redPostMat);
    pRed.rotation.x = Math.PI / 2;
    pRed.position.set(0.55, 0.2, 0.62);
    group.add(pRed);

    const pBlk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 14), blackPostMat);
    pBlk.rotation.x = Math.PI / 2;
    pBlk.position.set(-0.55, 0.2, 0.62);
    group.add(pBlk);

    const modeLedMat = new THREE.MeshStandardMaterial({
      color: 0x205749,
      emissive: 0x16a34a,
      emissiveIntensity: 0.7,
    });
    const modeLed = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), modeLedMat);
    modeLed.position.set(-0.68, 1.22, 0.58);
    group.add(modeLed);

    scene.add(group);
    return { group, needlePivot, modeLedMat };
  }

  const voltmeter = buildMeter(-0.35, -1.55, 0x1a2b4c);
  const ammeter = buildMeter(2.55, -1.45, 0x205749);

  // 6) 导联导线（红正/深灰负）+ 载流子指示球
  const wireMainMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.35 });
  const wireVoltMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.48, metalness: 0.25 });

  const makeWire = (pts, mat = wireMainMat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.04, 8, false), mat);
    scene.add(mesh);
    return curve;
  };

  // 主闭合回路曲线（供载流子球沿线流动）
  const mainLoopCurve = makeWire([
    [-2.95, 0.3, -0.1],   // 电池正极接线柱
    [-2.8, 0.22, 0.9],
    [-2.57, 0.32, 1.65],  // 开关左桩
    [-1.53, 0.32, 1.65],  // 开关右桩
    [-0.7, 0.24, 1.85],
    [0.03, 0.32, 1.87],   // 变阻器左下桩
    [0.03, 0.58, 1.55],
    [3.27, 1.18, 1.55],   // 变阻器右上桩
    [3.35, 0.45, 0.15],
    [3.1, 0.2, -0.83],    // 电流表正柱
    [2.0, 0.2, -0.83],    // 电流表负柱
    [-0.9, 0.18, -1.0],
    [-4.05, 0.3, -1.9],   // 电池负极接线柱
  ]);

  // 电压表并联支路导线
  makeWire([
    [-2.95, 0.3, -0.1],
    [-1.8, 0.2, -0.65],
    [0.2, 0.2, -0.93],
  ], wireVoltMat);
  makeWire([
    [-4.05, 0.3, -1.9],
    [-2.3, 0.2, -1.9],
    [-0.9, 0.2, -0.93],
  ], wireVoltMat);

  const dots = [];
  const dotGeo = new THREE.SphereGeometry(0.075, 12, 12);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x205749 });
  for (let i = 0; i < 12; i += 1) {
    const m = new THREE.Mesh(dotGeo, dotMat);
    m.visible = false;
    scene.add(m);
    dots.push(m);
  }

  sceneParts = {
    bladePivot,
    sliderWiper,
    voltmeter,
    ammeter,
    dots,
    dotMat,
    mainLoopCurve,
  };
}

// ─────────────────────────────────────────────────────────────
// 状态同步、数据采集与 2D 双图像渲染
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

function recordCurrentPoint() {
  const st = evaluateCircuit(state.params);
  if (!st.switchClosed) return;
  const dup = state.samples.some((s) => Math.abs(s.R - st.R) < 0.04);
  if (!dup) {
    state.samples.push({ R: st.R, I: st.I, U: st.U });
  } else {
    // 若同一阻值重复点击，更新对应点读数
    const idx = state.samples.findIndex((s) => Math.abs(s.R - st.R) < 0.04);
    state.samples[idx] = { R: st.R, I: st.I, U: st.U };
  }
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function syncControlsUI() {
  sliderR.value = String(state.params.R);
  sliderE.value = String(state.params.E);
  sliderIntr.value = String(state.params.r);
  labelR.textContent = state.params.switchClosed ? `${formatNumber(state.params.R, 2)} Ω` : '断路 (∞)';
  labelE.textContent = `${formatNumber(state.params.E, 2)} V`;
  labelIntr.textContent = `${formatNumber(state.params.r, 2)} Ω`;
  labelMeterMode.textContent = state.params.meterMode === 'voltmeter_shunt' ? '计入分流 (Rv=20Ω)' : '理想电表';
  swClosed.setAttribute('aria-pressed', String(state.params.switchClosed));
  swOpen.setAttribute('aria-pressed', String(!state.params.switchClosed));
  modeIdeal.setAttribute('aria-pressed', String(state.params.meterMode === 'ideal'));
  modeShunt.setAttribute('aria-pressed', String(state.params.meterMode === 'voltmeter_shunt'));
  btnPlayPause.textContent = state.running ? '暂停扫阻' : '自动扫阻';
}

function updateReadouts() {
  const st = evaluateCircuit(state.params);
  const fit = fitUIPoints(state.samples);

  readoutStatus.textContent = st.switchClosed ? '通电测量中' : '开关断开 · 断路';
  readoutStatus.classList.toggle('is-amber', !st.switchClosed);

  valI.textContent = `${formatNumber(st.I, 2)} A`;
  valU.textContent = `${formatNumber(st.U, 2)} V`;
  valP.textContent = `${formatNumber(st.P_out, 2)} W`;
  valPmax.textContent = `${formatNumber(st.P_max, 3)} W`;

  fvCount.textContent = `${state.samples.length} 组`;
  if (fit.valid) {
    const eStr = formatNumber(fit.E_est, 3);
    const rStr = formatNumber(fit.r_est, 3);
    badgeFit2d.textContent = `E测 = ${eStr} V · r测 = ${rStr} Ω`;
    fvE.textContent = `${eStr} V`;
    fvR.textContent = `${rStr} Ω`;
    fvR2.textContent = formatNumber(fit.r2, 4);
  } else {
    badgeFit2d.textContent = '待采集 ≥ 2 组 (I, U) 散点';
    fvE.textContent = '待采集';
    fvR.textContent = '待采集';
    fvR2.textContent = '—';
  }
  badgePmax2d.textContent = `Pmax = ${formatNumber(st.P_max, 3)} W @ R = ${formatNumber(st.r, 2)} Ω`;
}

function render2DPlots() {
  const st = evaluateCircuit(state.params);
  const fit = fitUIPoints(state.samples);

  // 1) U-I 散点与最小二乘拟合直线
  const iShortTrue = st.E / Math.max(0.1, st.r);
  const maxSampleI = state.samples.reduce((acc, s) => Math.max(acc, s.I), st.I);
  const xMaxUI = Math.max(1.2, Math.ceil((Math.max(iShortTrue * 0.85, maxSampleI * 1.25)) * 5) / 5);
  const yMaxUI = Math.max(2.0, Math.ceil((Math.max(st.E, fit.valid ? fit.E_est : 0) * 1.18) * 5) / 5);

  const trueLine = sampleTheoreticalUILine(state.params, false);
  const uiSeries = [
    { points: trueLine, color: '#94a3b8', dash: '5 4', width: 1.6 },
  ];

  if (fit.valid) {
    const iFitEnd = Math.min(xMaxUI, Math.max(maxSampleI * 1.15, xMaxUI * 0.92));
    const fitLine = [
      { x: 0, y: fit.intercept },
      { x: iFitEnd, y: fit.intercept + fit.slope * iFitEnd },
    ];
    uiSeries.push({ points: fitLine, color: '#205749', width: 2.4 });
  }

  if (state.samples.length > 0) {
    uiSeries.push({
      type: 'scatter',
      points: state.samples.map((s) => ({ x: s.I, y: s.U })),
      color: '#1A2B4C',
      radius: 4.5,
    });
  }

  renderSciPlot(plotUiHost, {
    width: 660,
    height: 215,
    xDomain: [0, xMaxUI],
    yDomain: [0, yMaxUI],
    xLabel: '回路电流 I (A)',
    yLabel: '路端电压 U (V)',
    hLines: [{ y: st.E, color: '#94a3b8', dash: '3 3' }],
    series: uiSeries,
    markers: [{ x: st.I, y: st.U, color: '#b45309', radius: 5 }],
    legend: [
      { label: '最小二乘拟合', color: '#205749' },
      { label: '理想理论线', color: '#94a3b8', dash: '5 4' },
    ],
  });

  // 2) 输出功率 P_out - R 曲线（突出 R = r 达 Pmax）
  const pCurve = samplePowerVsR(state.params, R_RANGE.max, 96);
  const yMaxPR = Math.max(0.5, st.P_max * 1.22);

  renderSciPlot(plotPrHost, {
    width: 660,
    height: 200,
    xDomain: [0, R_RANGE.max],
    yDomain: [0, yMaxPR],
    xLabel: '外电路电阻 R (Ω)',
    yLabel: '输出功率 P (W)',
    vLines: [{ x: st.r, color: '#b45309', label: `R = r (${formatNumber(st.r, 2)}Ω)` }],
    hLines: [{ y: st.P_max, color: '#b45309', dash: '4 4' }],
    series: [
      { points: pCurve, color: '#1A2B4C', fill: '#205749', fillOpacity: 0.14, baseline: 0, width: 2.3 },
    ],
    markers: st.switchClosed ? [{ x: st.R, y: st.P_out, color: '#205749', radius: 5 }] : [],
    legend: [
      { label: 'P(R) 理论曲线', color: '#1A2B4C' },
      { label: 'R = r 极值线', color: '#b45309', dash: '4 4' },
    ],
  });
}

function resetExperiment() {
  state.running = false;
  state.params = { ...DEFAULT_PARAMS };
  state.samples = buildSamplesForRList(state.params, INITIAL_SWEEP_R);
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function startAutoSweep() {
  state.running = !state.running;
  if (state.running) {
    state.params.switchClosed = true;
    state.samples = [];
    state.sweepProgress = 0;
    state.lastSweepSampleR = null;
    state.params.R = R_RANGE.max;
  }
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

// ─────────────────────────────────────────────────────────────
// 主仿真与 3D 渲染循环
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.running) {
    state.sweepProgress += dt / 6.0; // 6 秒从 10Ω 平滑扫到 0.35Ω
    const t = clamp(state.sweepProgress, 0, 1);
    const nextR = R_RANGE.max * Math.pow(0.35 / R_RANGE.max, t);
    state.params.R = Math.round(nextR * 20) / 20;

    if (state.lastSweepSampleR === null || Math.abs(state.params.R - state.lastSweepSampleR) >= 0.45 || t >= 1) {
      const stSample = evaluateCircuit(state.params);
      if (stSample.switchClosed && !state.samples.some((s) => Math.abs(s.R - stSample.R) < 0.08)) {
        state.samples.push({ R: stSample.R, I: stSample.I, U: stSample.U });
        state.lastSweepSampleR = stSample.R;
      }
    }

    if (t >= 1) {
      state.running = false;
      state.params.R = 2.2; // 扫阻完成后回到教材典型点
    }
    syncControlsUI();
    updateReadouts();
    if (state.view === '2d') render2DPlots();
  }

  if (stage3d && sceneParts) {
    const st = evaluateCircuit(state.params);

    // 开关刀闸动画：合上 0 rad，断开抬起 0.78 rad
    const bladeTarget = st.switchClosed ? 0 : 0.78;
    sceneParts.bladePivot.rotation.z += (bladeTarget - sceneParts.bladePivot.rotation.z) * Math.min(1, dt * 12);

    // 滑动变阻器滑片平滑定位（左端 -1.35 -> 右端 +1.35）
    const wiperTargetX = -1.35 + st.sliderRatio * 2.7;
    sceneParts.sliderWiper.position.x += (wiperTargetX - sceneParts.sliderWiper.position.x) * Math.min(1, dt * 14);

    // 双指针表盘偏转（量程按 0~3.2 A 与 0~3.2 V 映射）
    const aNorm = clamp(st.I / 3.2, 0, 1);
    const vNorm = clamp(st.U / 3.2, 0, 1);
    const aAngle = 0.8 - aNorm * 1.6;
    const vAngle = 0.8 - vNorm * 1.6;
    sceneParts.ammeter.needlePivot.rotation.z += (aAngle - sceneParts.ammeter.needlePivot.rotation.z) * Math.min(1, dt * 12);
    sceneParts.voltmeter.needlePivot.rotation.z += (vAngle - sceneParts.voltmeter.needlePivot.rotation.z) * Math.min(1, dt * 12);

    // 电压表模式指示灯（理想绿色 / 分流琥珀色）
    const isShunt = st.meterMode === 'voltmeter_shunt';
    sceneParts.voltmeter.modeLedMat.color.setHex(isShunt ? 0xf59e0b : 0x205749);
    sceneParts.voltmeter.modeLedMat.emissive.setHex(isShunt ? 0xd97706 : 0x16a34a);

    // 主回路电流载流子指示球（无箭头）
    if (st.switchClosed && st.I > 0.01) {
      const speed = clamp(st.I / 2.5, 0.08, 1.2) * 0.42;
      state.chargeFlowPhase = (state.chargeFlowPhase + speed * dt) % 1;
      const count = sceneParts.dots.length;
      for (let i = 0; i < count; i += 1) {
        const u = (state.chargeFlowPhase + i / count) % 1;
        sceneParts.dots[i].position.copy(sceneParts.mainLoopCurve.getPointAt(u));
        sceneParts.dots[i].visible = true;
      }
    } else {
      for (const dot of sceneParts.dots) dot.visible = false;
    }

    if (state.view === '3d') stage3d.render();
  }
}

// ─────────────────────────────────────────────────────────────
// 事件绑定
// ─────────────────────────────────────────────────────────────
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

swClosed.addEventListener('click', () => {
  state.params.switchClosed = true;
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

swOpen.addEventListener('click', () => {
  state.running = false;
  state.params.switchClosed = false;
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

btnSample.addEventListener('click', () => {
  if (!state.params.switchClosed) {
    state.params.switchClosed = true;
    syncControlsUI();
  }
  recordCurrentPoint();
});

btnPlayPause.addEventListener('click', startAutoSweep);
btnReset.addEventListener('click', resetExperiment);

presetTypical.addEventListener('click', () => {
  state.running = false;
  state.params.switchClosed = true;
  state.params.R = 2.2;
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

presetPmax.addEventListener('click', () => {
  state.running = false;
  state.params.switchClosed = true;
  state.params.R = state.params.r;
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

presetOpen.addEventListener('click', () => {
  state.running = false;
  state.params.switchClosed = false;
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

sliderR.addEventListener('input', () => {
  state.running = false;
  state.params.switchClosed = true;
  state.params.R = Number(sliderR.value);
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

function onBatteryParamChange() {
  state.running = false;
  state.params.E = Number(sliderE.value);
  state.params.r = Number(sliderIntr.value);
  // 更换电源参数后按经典档位刷新采样点，保持 2D 拟合图像即时响应
  const rStops = state.samples.length >= 2 ? state.samples.map((s) => s.R) : INITIAL_SWEEP_R;
  state.samples = buildSamplesForRList(state.params, rStops);
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

sliderE.addEventListener('input', onBatteryParamChange);
sliderIntr.addEventListener('input', onBatteryParamChange);

function setMeterMode(mode) {
  if (state.params.meterMode === mode) return;
  state.params.meterMode = mode;
  // 保留相同变阻器档位重测，直观呈现电压表分流系统误差对 E测 与 r测 的影响
  const rStops = state.samples.length >= 2 ? state.samples.map((s) => s.R) : INITIAL_SWEEP_R;
  state.samples = buildSamplesForRList(state.params, rStops);
  syncControlsUI();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

modeIdeal.addEventListener('click', () => setMeterMode('ideal'));
modeShunt.addEventListener('click', () => setMeterMode('voltmeter_shunt'));

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-rheostat')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.25, phi: 1.08, radius: 4.8, target: [1.65, 0.65, 1.55] }));
$('cam-meters')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.05, phi: 1.22, radius: 5.2, target: [1.1, 0.85, -1.5] }));

// 初始化
build3DLab();
state.samples = buildSamplesForRList(state.params, INITIAL_SWEEP_R);
syncControlsUI();
updateReadouts();
requestAnimationFrame(tick);

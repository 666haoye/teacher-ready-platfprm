import { clamp, formatNumber, lerp } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  evaluateProcess,
  normalizeParams,
  sampleProcessTrajectory,
} from './physics.js';

const PROCESS_DURATION_SINGLE = 6.5; // 单过程自动演示时长 (s)
const PROCESS_DURATION_CYCLE = 12.0; // 闭合循环自动演示时长 (s)

const state = {
  mode: 'isobaric',
  params: { ...DEFAULT_PARAMS },
  progress: 0,
  running: true,
  view: '3d',
  adiabaticBlend: 0, // 0 = 导热壁, 1 = 绝热壁
  lockBlend: 0,      // 0 = 解锁, 1 = 等容锁止
  heatPhase: 0,
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const badgeWall3d = $('badge-wall-3d');
const badgeHeat3d = $('badge-heat-3d');
const badgeStage2d = $('badge-stage-2d');
const badgeLedger2d = $('badge-ledger-2d');

const readoutProgress = $('readout-progress');
const valPv = $('val-pv');
const valT = $('val-t');
const valQ = $('val-q');
const valW = $('val-w');
const valDu = $('val-du');

const procButtons = [...document.querySelectorAll('.proc-btn[data-mode]')];
const sliderProgress = $('slider-progress');
const labelProgress = $('label-progress');
const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');
const btnPresetTextbook = $('btn-preset-textbook');

const sliderN = $('slider-n');
const sliderT0 = $('slider-t0');
const sliderV0 = $('slider-v0');
const sliderVolRatio = $('slider-vol-ratio');
const sliderTempRatio = $('slider-temp-ratio');
const rowVolRatio = $('row-vol-ratio');
const rowTempRatio = $('row-temp-ratio');

const labelN = $('label-n');
const labelT0 = $('label-t0');
const labelV0 = $('label-v0');
const labelVolRatio = $('label-vol-ratio');
const labelTempRatio = $('label-temp-ratio');

const plotPvHost = $('plot-pv');
const plotEnergyHost = $('plot-energy');
const evWInt = $('ev-w-int');
const evWExact = $('ev-w-exact');
const evQw = $('ev-qw');
const evDu = $('ev-du');

function signedStr(val, digits = 1, unit = ' J') {
  const fixed = formatNumber(val, digits);
  if (fixed === '—') return '—';
  const num = Number(fixed);
  const prefix = num > 0 ? '+' : '';
  return `${prefix}${fixed}${unit}`;
}

// ─────────────────────────────────────────────────────────────
// 3D 热力学实验台构建（纯净纸感实验室，无浮空文字或无关元素）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.44, phi: 1.06, radius: 9.2, target: [0, 1.8, 0] },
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

  // 实验台桌面与参考网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(10.8, 0.32, 6.4),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0, -0.16, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(10.2, 16, 0xcbc4b4, 0xdad4c6);
  grid.position.y = 0.005;
  scene.add(grid);

  // 1) 底部可控热源/冷源换热底座（居中）
  const heaterGroup = new THREE.Group();
  const baseStand = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.34, 2.8),
    new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.5, metalness: 0.2 }),
  );
  baseStand.position.y = 0.17;
  baseStand.castShadow = true;
  baseStand.receiveShadow = true;
  heaterGroup.add(baseStand);

  const thermalPlateMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.35,
    metalness: 0.55,
  });
  const thermalPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.24, 0.16, 36),
    thermalPlateMat,
  );
  thermalPlate.position.y = 0.42;
  thermalPlate.receiveShadow = true;
  heaterGroup.add(thermalPlate);

  // 可滑入的绝热隔热垫板（绝热模式时插入气缸底与热源之间）
  const insulatorPad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.22, 1.22, 0.12, 36),
    new THREE.MeshStandardMaterial({ color: 0xe9c46a, roughness: 0.85, metalness: 0.02 }),
  );
  insulatorPad.position.set(-2.2, 0.56, 0);
  insulatorPad.castShadow = true;
  heaterGroup.add(insulatorPad);
  scene.add(heaterGroup);

  // 2) 气缸核心组件（居中，气腔底面 y = 0.65，顶缘 y = 3.55）
  const cylGroup = new THREE.Group();
  const CYL_BOTTOM_Y = 0.65;
  const CYL_HEIGHT = 2.9;
  const CYL_INNER_R = 0.92;

  // 导热紫铜底盘
  const copperBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(1.06, 1.1, 0.14, 36),
    new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.3, metalness: 0.8 }),
  );
  copperBottom.position.y = CYL_BOTTOM_Y - 0.07;
  copperBottom.castShadow = true;
  cylGroup.add(copperBottom);

  // 透明玻璃内筒（始终可见内部气体与活塞）
  const glassCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(CYL_INNER_R + 0.05, CYL_INNER_R + 0.05, CYL_HEIGHT, 40, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glassCyl.position.y = CYL_BOTTOM_Y + CYL_HEIGHT * 0.5;
  cylGroup.add(glassCyl);

  // 气缸顶部限位金属环
  const topRing = new THREE.Mesh(
    new THREE.TorusGeometry(CYL_INNER_R + 0.06, 0.055, 14, 40),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 }),
  );
  topRing.rotation.x = Math.PI / 2;
  topRing.position.y = CYL_BOTTOM_Y + CYL_HEIGHT;
  cylGroup.add(topRing);

  // 气体内部微弱体色光柱（随体积与温度变色）
  const gasVolumeMat = new THREE.MeshBasicMaterial({
    color: 0x205749,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const gasVolume = new THREE.Mesh(
    new THREE.CylinderGeometry(CYL_INNER_R - 0.02, CYL_INNER_R - 0.02, 1, 32),
    gasVolumeMat,
  );
  gasVolume.position.y = CYL_BOTTOM_Y + 0.5;
  cylGroup.add(gasVolume);

  // 内部气体分子热运动粒子（64 个小球）
  const molecules = [];
  const molGeo = new THREE.SphereGeometry(0.052, 10, 10);
  const molMat = new THREE.MeshStandardMaterial({
    color: 0x205749,
    emissive: 0x205749,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  for (let i = 0; i < 64; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * (CYL_INNER_R - 0.12);
    const mesh = new THREE.Mesh(molGeo, molMat);
    const dirTheta = Math.random() * Math.PI * 2;
    const dirPhi = Math.acos(2 * Math.random() - 1);
    cylGroup.add(mesh);
    molecules.push({
      mesh,
      x: Math.cos(angle) * rad,
      z: Math.sin(angle) * rad,
      ny: 0.1 + Math.random() * 0.8,
      vx: Math.sin(dirPhi) * Math.cos(dirTheta),
      vy: Math.cos(dirPhi),
      vz: Math.sin(dirPhi) * Math.sin(dirTheta),
    });
  }

  // 可切换绝热护套（左右两半弧形厚绝缘外壳，绝热模式自动合拢）
  const adiabMat = new THREE.MeshStandardMaterial({
    color: 0xe6c87a,
    roughness: 0.72,
    metalness: 0.06,
    transparent: true,
    opacity: 0.92,
  });
  const adiabLeft = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.18, CYL_HEIGHT + 0.06, 28, 1, false, Math.PI * 0.56, Math.PI * 0.88),
    adiabMat,
  );
  adiabLeft.position.set(-1.35, CYL_BOTTOM_Y + CYL_HEIGHT * 0.5, 0);
  adiabLeft.castShadow = true;
  cylGroup.add(adiabLeft);

  const adiabRight = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.18, CYL_HEIGHT + 0.06, 28, 1, false, -Math.PI * 0.44, Math.PI * 0.88),
    adiabMat,
  );
  adiabRight.position.set(1.35, CYL_BOTTOM_Y + CYL_HEIGHT * 0.5, 0);
  adiabRight.castShadow = true;
  cylGroup.add(adiabRight);

  // 活塞组件（活塞头 + 密封圈 + 连杆 + 顶部托盘 + 配重砝码）
  const pistonGroup = new THREE.Group();
  const pistonHead = new THREE.Mesh(
    new THREE.CylinderGeometry(CYL_INNER_R - 0.015, CYL_INNER_R - 0.015, 0.22, 36),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.82 }),
  );
  pistonHead.position.y = 0.11;
  pistonHead.castShadow = true;
  pistonGroup.add(pistonHead);

  const sealRing = new THREE.Mesh(
    new THREE.TorusGeometry(CYL_INNER_R - 0.01, 0.025, 10, 36),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
  );
  sealRing.rotation.x = Math.PI / 2;
  sealRing.position.y = 0.06;
  pistonGroup.add(sealRing);

  const pistonRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 1.55, 18),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.88 }),
  );
  pistonRod.position.y = 0.96;
  pistonRod.castShadow = true;
  pistonGroup.add(pistonRod);

  const weightTray = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.52, 0.08, 28),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 }),
  );
  weightTray.position.y = 1.72;
  weightTray.castShadow = true;
  pistonGroup.add(weightTray);

  // 等压过程专用配重砝码
  const brassWeight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.3, 0.34, 24),
    new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.28, metalness: 0.82 }),
  );
  brassWeight.position.y = 1.93;
  brassWeight.castShadow = true;
  pistonGroup.add(brassWeight);
  cylGroup.add(pistonGroup);

  // 两侧导轨立柱与等容锁止插销
  const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.7 });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.6, 14), railMat);
    post.position.set(side * 1.48, 2.1, 0);
    post.castShadow = true;
    cylGroup.add(post);
  }
  const lockMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.45 });
  const lockPinLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.65, 14), lockMat);
  lockPinLeft.rotation.z = Math.PI / 2;
  lockPinLeft.position.set(-1.65, 2.0, 0);
  cylGroup.add(lockPinLeft);

  const lockPinRight = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.65, 14), lockMat);
  lockPinRight.rotation.z = Math.PI / 2;
  lockPinRight.position.set(1.65, 2.0, 0);
  cylGroup.add(lockPinRight);

  scene.add(cylGroup);

  // 3) 左侧精密指针气压表 + 铜管连接气缸底腔
  const gaugeGroup = new THREE.Group();
  gaugeGroup.position.set(-3.15, 0, 0.15);

  const gaugeStand = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.24, 1.3),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
  );
  gaugeStand.position.y = 0.12;
  gaugeStand.castShadow = true;
  gaugeGroup.add(gaugeStand);

  const gaugePillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 1.25, 16),
    railMat,
  );
  gaugePillar.position.y = 0.74;
  gaugeGroup.add(gaugePillar);

  const gaugeCase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.86, 0.28, 36),
    new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.3, metalness: 0.78 }),
  );
  gaugeCase.rotation.x = Math.PI / 2;
  gaugeCase.position.y = 1.68;
  gaugeCase.castShadow = true;
  gaugeGroup.add(gaugeCase);

  const gaugeDial = new THREE.Mesh(
    new THREE.CircleGeometry(0.76, 36),
    new THREE.MeshBasicMaterial({ color: 0xfffdf8 }),
  );
  gaugeDial.position.set(0, 1.68, 0.15);
  gaugeGroup.add(gaugeDial);

  // 刻度弧线（-125° 到 +125°）
  const arcPts = [];
  for (let i = 0; i <= 28; i += 1) {
    const a = -2.18 + (4.36 * i) / 28;
    arcPts.push(new THREE.Vector3(Math.sin(a) * 0.58, 1.68 + Math.cos(a) * 0.58, 0.16));
  }
  gaugeGroup.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcPts),
    new THREE.LineBasicMaterial({ color: 0x1a2b4c }),
  ));

  const gaugeNeedlePivot = new THREE.Group();
  gaugeNeedlePivot.position.set(0, 1.68, 0.17);
  const gaugeNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.56, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  gaugeNeedle.position.y = 0.22;
  gaugeNeedlePivot.add(gaugeNeedle);
  gaugeGroup.add(gaugeNeedlePivot);

  // 连接导气管
  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.05, 0.62, 0.05),
    new THREE.Vector3(-2.15, 0.62, 0.15),
    new THREE.Vector3(-2.6, 0.9, 0.15),
    new THREE.Vector3(-3.15, 1.1, 0.15),
  ]);
  const pipe = new THREE.Mesh(
    new THREE.TubeGeometry(pipeCurve, 28, 0.05, 10, false),
    new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.35, metalness: 0.75 }),
  );
  scene.add(pipe);
  scene.add(gaugeGroup);

  // 4) 右侧高精度玻璃棒温度计
  const thermGroup = new THREE.Group();
  thermGroup.position.set(2.95, 0, 0.15);

  const thermStand = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.22, 1.1),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
  );
  thermStand.position.y = 0.11;
  thermStand.castShadow = true;
  thermGroup.add(thermStand);

  const thermBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 3.0, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.5 }),
  );
  thermBack.position.set(0, 1.72, -0.05);
  thermBack.castShadow = true;
  thermGroup.add(thermBack);

  const thermBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.25 }),
  );
  thermBulb.position.set(0, 0.48, 0.06);
  thermGroup.add(thermBulb);

  const thermTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 2.55, 16),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.1 }),
  );
  thermTube.position.set(0, 1.82, 0.06);
  thermGroup.add(thermTube);

  const mercuryCol = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 1, 12),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  mercuryCol.position.set(0, 1.0, 0.06);
  thermGroup.add(mercuryCol);
  scene.add(thermGroup);

  // 5) 热流动态指示粒子（在热源盘与气缸底盘之间竖直涌入/散出）
  const heatDots = [];
  const heatDotGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const heatDotMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  for (let i = 0; i < 12; i += 1) {
    const m = new THREE.Mesh(heatDotGeo, heatDotMat);
    m.visible = false;
    scene.add(m);
    heatDots.push({ mesh: m, angle: (i / 12) * Math.PI * 2, radius: 0.35 + (i % 3) * 0.25 });
  }

  sceneParts = {
    THREE,
    CYL_BOTTOM_Y,
    CYL_HEIGHT,
    thermalPlateMat,
    insulatorPad,
    gasVolume,
    gasVolumeMat,
    molecules,
    molMat,
    adiabLeft,
    adiabRight,
    adiabMat,
    pistonGroup,
    brassWeight,
    lockPinLeft,
    lockPinRight,
    gaugeNeedlePivot,
    mercuryCol,
    heatDots,
    heatDotMat,
  };
}

// ─────────────────────────────────────────────────────────────
// 状态计算、UI 同步与 2D 绘图
// ─────────────────────────────────────────────────────────────
function getMaxScaleContext() {
  const traj = sampleProcessTrajectory(state.mode, state.params, 1.0, 80);
  let maxV = state.params.V0;
  let maxP = 100;
  for (const pt of traj.pvPoints) {
    if (pt.x > maxV) maxV = pt.x;
    if (pt.y > maxP) maxP = pt.y;
  }
  return { traj, maxV, maxP };
}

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

function syncControlVisibility() {
  const isIsochoric = state.mode === 'isochoric';
  rowVolRatio.hidden = isIsochoric;
  rowTempRatio.hidden = !isIsochoric;
}

function updateUI() {
  const cur = evaluateProcess(state.mode, state.params, state.progress);
  const pct = Math.round(state.progress * 100);
  readoutProgress.textContent = `进度 ${pct}%`;
  labelProgress.textContent = `${pct}%`;
  sliderProgress.value = String(state.progress);

  valPv.textContent = `${formatNumber(cur.P, 1)} kPa · ${formatNumber(cur.V, 1)} L`;
  valT.textContent = `${formatNumber(cur.T, 1)} K`;
  valQ.textContent = signedStr(cur.Q, 1, ' J');
  valW.textContent = signedStr(cur.W, 1, ' J');
  valDu.textContent = signedStr(cur.dU, 1, ' J');

  // 3D 角标状态更新
  const isAdiabatic = cur.wall === 'adiabatic';
  badgeWall3d.textContent = isAdiabatic ? '绝热壁（Q = 0）' : '导热气缸壁';
  badgeWall3d.classList.toggle('is-adiabatic', isAdiabatic);

  badgeHeat3d.classList.remove('is-amber', 'is-cooling', 'is-adiabatic');
  if (isAdiabatic) {
    badgeHeat3d.textContent = '绝热隔离 · 无热交换';
    badgeHeat3d.classList.add('is-adiabatic');
  } else if (cur.heatFlowSign > 0) {
    badgeHeat3d.textContent = '热源加热 · 气体吸热';
    badgeHeat3d.classList.add('is-amber');
  } else if (cur.heatFlowSign < 0) {
    badgeHeat3d.textContent = '冷源放热 · 气体放热';
    badgeHeat3d.classList.add('is-cooling');
  } else {
    badgeHeat3d.textContent = '热平衡态';
  }

  badgeStage2d.textContent = cur.stageLabel;
  if (cur.isCycle && cur.efficiency !== null) {
    badgeLedger2d.textContent = `卡诺理论效率 η = ${formatNumber(cur.efficiency * 100, 1)}%`;
  } else {
    badgeLedger2d.textContent = '单原子理想气体 · CV = 1.5nR';
  }

  if (state.view === '2d') {
    render2DPlots(cur);
  }
}

function render2DPlots(cachedCur = null) {
  const cur = cachedCur || evaluateProcess(state.mode, state.params, state.progress);
  const fullTraj = sampleProcessTrajectory(state.mode, state.params, 1.0, 160);
  const doneTraj = sampleProcessTrajectory(
    state.mode,
    state.params,
    Math.max(0.01, state.progress),
    Math.max(12, Math.round(160 * state.progress)),
  );

  // 计算 P-V 坐标轴安全范围
  let minV = Infinity;
  let maxV = -Infinity;
  let maxP = 0;
  for (const pt of fullTraj.pvPoints) {
    if (pt.x < minV) minV = pt.x;
    if (pt.x > maxV) maxV = pt.x;
    if (pt.y > maxP) maxP = pt.y;
  }
  const vPad = Math.max(2, (maxV - minV) * 0.16);
  const xDomainPV = [Math.max(0, minV - vPad), maxV + vPad];
  const yDomainPV = [0, Math.max(50, maxP * 1.18)];

  const pvSeries = [];
  if (cur.isCycle) {
    pvSeries.push({
      points: fullTraj.pvPoints,
      color: '#94a3b8',
      dash: '5 4',
      width: 1.6,
      fill: '#f59e0b',
      fillOpacity: 0.14,
      baseline: 0,
    });
    pvSeries.push({
      points: doneTraj.pvPoints,
      color: '#1A2B4C',
      width: 2.6,
    });
  } else {
    const isExpansion = cur.W <= 0;
    pvSeries.push({
      points: fullTraj.pvPoints,
      color: '#94a3b8',
      dash: '5 4',
      width: 1.6,
    });
    pvSeries.push({
      points: doneTraj.pvPoints,
      color: isExpansion ? '#b45309' : '#205749',
      fill: isExpansion ? '#f59e0b' : '#205749',
      fillOpacity: 0.22,
      baseline: 0,
      width: 2.6,
    });
  }

  renderSciPlot(plotPvHost, {
    width: 660,
    height: 220,
    xDomain: xDomainPV,
    yDomain: yDomainPV,
    xLabel: '体积 V (L)',
    yLabel: '压强 P (kPa)',
    series: pvSeries,
    markers: [
      { x: fullTraj.pvPoints[0].x, y: fullTraj.pvPoints[0].y, color: '#64748b', radius: 3.6 },
      { x: cur.V, y: cur.P, color: '#b91c1c', radius: 5.0 },
    ],
    legend: [
      { label: '当前演化轨迹', color: cur.isCycle ? '#1A2B4C' : '#b45309' },
      { label: '完整理论路径', color: '#94a3b8', dash: '5 4' },
    ],
  });

  // 能量账本随过程进度演化图
  let maxAbsE = 600;
  for (const list of [fullTraj.dUPoints, fullTraj.qPoints, fullTraj.wPoints]) {
    for (const pt of list) {
      if (Math.abs(pt.y) > maxAbsE) maxAbsE = Math.abs(pt.y);
    }
  }
  const eLim = maxAbsE * 1.18;

  renderSciPlot(plotEnergyHost, {
    width: 660,
    height: 205,
    xDomain: [0, 100],
    yDomain: [-eLim, eLim],
    xLabel: '过程进度 s (%)',
    yLabel: '能量 (J)',
    vLines: [{ x: state.progress * 100, color: '#1A2B4C', dash: '3 3', label: `${Math.round(state.progress * 100)}%` }],
    series: [
      { points: doneTraj.qPoints, color: '#b45309', width: 2.2 },
      { points: doneTraj.wPoints, color: '#205749', width: 2.2 },
      { points: doneTraj.dUPoints, color: '#1A2B4C', width: 2.6 },
    ],
    markers: [
      { x: state.progress * 100, y: cur.Q, color: '#b45309', radius: 4 },
      { x: state.progress * 100, y: cur.W, color: '#205749', radius: 4 },
      { x: state.progress * 100, y: cur.dU, color: '#1A2B4C', radius: 4.5 },
    ],
    legend: [
      { label: 'ΔU = Q+W', color: '#1A2B4C' },
      { label: '热量 Q', color: '#b45309' },
      { label: '做功 W', color: '#205749' },
    ],
  });

  // 底部能量与积分算功核对条
  const wInt = state.progress > 0.01 ? doneTraj.integralWorkJ : 0;
  evWInt.textContent = signedStr(wInt, 1, ' J');
  evWExact.textContent = signedStr(cur.W, 1, ' J');
  evQw.textContent = signedStr(cur.Q + cur.W, 1, ' J');
  evDu.textContent = signedStr(cur.dU, 1, ' J');
}

function selectMode(nextMode) {
  if (state.mode === nextMode) return;
  state.mode = nextMode;
  state.progress = 0;
  state.running = true;
  btnPlayPause.textContent = '暂停';
  for (const btn of procButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === nextMode));
  }
  syncControlVisibility();
  updateUI();
}

function syncParamsFromSliders() {
  state.params = normalizeParams({
    n: Number(sliderN.value),
    T0: Number(sliderT0.value),
    V0: Number(sliderV0.value),
    volRatio: Number(sliderVolRatio.value),
    tempRatio: Number(sliderTempRatio.value),
  });
  labelN.textContent = `${formatNumber(state.params.n, 1)} mol`;
  labelT0.textContent = `${Math.round(state.params.T0)} K`;
  labelV0.textContent = `${formatNumber(state.params.V0, 1)} L`;
  labelVolRatio.textContent = `${formatNumber(state.params.volRatio, 2)} ×`;
  labelTempRatio.textContent = `${formatNumber(state.params.tempRatio, 2)} ×`;
  updateUI();
}

function applyTextbookPreset() {
  state.mode = 'isobaric';
  for (const btn of procButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === 'isobaric'));
  }
  sliderN.value = '1.0';
  sliderT0.value = '300';
  sliderV0.value = '12';
  sliderVolRatio.value = '2.0';
  state.progress = 1.0;
  state.running = false;
  btnPlayPause.textContent = '重新播放';
  syncControlVisibility();
  syncParamsFromSliders();
}

// ─────────────────────────────────────────────────────────────
// 3D 实时物理动画帧循环
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();
let uiAccum = 0;

function update3DScene(dt, cur) {
  if (!stage3d || !sceneParts) return;
  const {
    THREE,
    CYL_BOTTOM_Y,
    CYL_HEIGHT,
    thermalPlateMat,
    insulatorPad,
    gasVolume,
    gasVolumeMat,
    molecules,
    molMat,
    adiabLeft,
    adiabRight,
    pistonGroup,
    brassWeight,
    lockPinLeft,
    lockPinRight,
    gaugeNeedlePivot,
    mercuryCol,
    heatDots,
    heatDotMat,
  } = sceneParts;

  const { maxV, maxP } = getMaxScaleContext();
  const vCap = Math.max(36, maxV * 1.15);
  const gasH = clamp((cur.V / vCap) * (CYL_HEIGHT - 0.35), 0.28, CYL_HEIGHT - 0.35);

  // 活塞高度与内部气柱同步
  pistonGroup.position.y = CYL_BOTTOM_Y + gasH;
  gasVolume.scale.y = gasH;
  gasVolume.position.y = CYL_BOTTOM_Y + gasH * 0.5;

  // 配重砝码仅在等压过程完整呈现
  brassWeight.visible = cur.segmentMode === 'isobaric';

  // 温度映射颜色（200K 冰蓝 -> 350K 青绿 -> 650K 橙红）
  const tNorm = clamp((cur.T - 180) / 480, 0, 1);
  const gasColor = new THREE.Color();
  if (tNorm < 0.45) {
    gasColor.lerpColors(new THREE.Color(0x2563eb), new THREE.Color(0x10b981), tNorm / 0.45);
  } else {
    gasColor.lerpColors(new THREE.Color(0x10b981), new THREE.Color(0xef4444), (tNorm - 0.45) / 0.55);
  }
  molMat.color.copy(gasColor);
  molMat.emissive.copy(gasColor);
  gasVolumeMat.color.copy(gasColor);
  gasVolumeMat.opacity = 0.1 + tNorm * 0.14;

  // 分子热运动更新（速度正比于 sqrt(T)）
  const speedScale = Math.sqrt(Math.max(100, cur.T) / 300) * 1.15;
  const maxR = 0.78;
  for (const m of molecules) {
    m.x += m.vx * speedScale * dt;
    m.z += m.vz * speedScale * dt;
    m.ny += (m.vy * speedScale * dt) / Math.max(0.4, gasH);

    if (m.ny < 0.08) { m.ny = 0.08; m.vy = Math.abs(m.vy); }
    else if (m.ny > 0.92) { m.ny = 0.92; m.vy = -Math.abs(m.vy); }

    const r = Math.hypot(m.x, m.z);
    if (r > maxR) {
      const nx = m.x / r;
      const nz = m.z / r;
      m.x = nx * maxR;
      m.z = nz * maxR;
      const dot = m.vx * nx + m.vz * nz;
      m.vx -= 2 * dot * nx;
      m.vz -= 2 * dot * nz;
    }
    m.mesh.position.set(m.x, CYL_BOTTOM_Y + m.ny * gasH, m.z);
  }

  // 导热壁 vs 绝热护套平滑切换
  const targetAdiab = cur.wall === 'adiabatic' ? 1 : 0;
  state.adiabaticBlend += (targetAdiab - state.adiabaticBlend) * Math.min(1, dt * 8);
  const sep = lerp(1.38, 0.02, state.adiabaticBlend);
  adiabLeft.position.x = -sep;
  adiabRight.position.x = sep;
  insulatorPad.position.x = lerp(-2.35, 0, state.adiabaticBlend);

  // 等容锁止销动画
  const targetLock = cur.locked ? 1 : 0;
  state.lockBlend += (targetLock - state.lockBlend) * Math.min(1, dt * 10);
  const pinY = pistonGroup.position.y + 0.11;
  lockPinLeft.position.y = pinY;
  lockPinRight.position.y = pinY;
  const pinX = lerp(1.68, 1.18, state.lockBlend);
  lockPinLeft.position.x = -pinX;
  lockPinRight.position.x = pinX;

  // 底部热源发光与热流微粒动效
  const activeFlow = cur.wall === 'conducting' && state.running && state.progress < 1 ? cur.heatFlowSign : 0;
  if (activeFlow > 0) {
    thermalPlateMat.color.setHex(0xea580c);
    thermalPlateMat.emissive.setHex(0xdc2626);
    thermalPlateMat.emissiveIntensity = 0.65;
  } else if (activeFlow < 0) {
    thermalPlateMat.color.setHex(0x3b82f6);
    thermalPlateMat.emissive.setHex(0x1d4ed8);
    thermalPlateMat.emissiveIntensity = 0.55;
  } else {
    thermalPlateMat.color.setHex(0x94a3b8);
    thermalPlateMat.emissive.setHex(0x000000);
    thermalPlateMat.emissiveIntensity = 0;
  }

  if (activeFlow !== 0) {
    state.heatPhase = (state.heatPhase + dt * 1.4) % 1;
    heatDotMat.color.setHex(activeFlow > 0 ? 0xf97316 : 0x38bdf8);
    for (let i = 0; i < heatDots.length; i += 1) {
      const hd = heatDots[i];
      const u = (state.heatPhase + i / heatDots.length) % 1;
      const y = activeFlow > 0 ? lerp(0.46, 0.68, u) : lerp(0.68, 0.46, u);
      hd.mesh.position.set(Math.cos(hd.angle) * hd.radius, y, Math.sin(hd.angle) * hd.radius);
      hd.mesh.visible = true;
    }
  } else {
    for (const hd of heatDots) hd.mesh.visible = false;
  }

  // 气压表指针偏转（映射 0 ~ maxP*1.2 到 -2.0 ~ +2.0 rad）
  const pCap = Math.max(120, maxP * 1.2);
  const pRatio = clamp(cur.P / pCap, 0, 1);
  const needleTarget = 2.0 - pRatio * 4.0;
  gaugeNeedlePivot.rotation.z += (needleTarget - gaugeNeedlePivot.rotation.z) * Math.min(1, dt * 12);

  // 温度计水银柱高度（150K ~ 800K）
  const hNorm = clamp((cur.T - 120) / 720, 0.08, 1);
  const colH = hNorm * 2.25;
  mercuryCol.scale.y = colH;
  mercuryCol.position.y = 0.58 + colH * 0.5;

  if (state.view === '3d') stage3d.render();
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.running) {
    const duration = state.mode.startsWith('cycle_') ? PROCESS_DURATION_CYCLE : PROCESS_DURATION_SINGLE;
    state.progress = Math.min(1, state.progress + dt / duration);
    if (state.progress >= 1) {
      state.running = false;
      btnPlayPause.textContent = '重新播放';
    }
    uiAccum += dt;
    if (uiAccum >= 0.04 || state.progress >= 1) {
      uiAccum = 0;
      updateUI();
    }
  }

  const cur = evaluateProcess(state.mode, state.params, state.progress);
  update3DScene(dt, cur);
}

// 事件绑定
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

for (const btn of procButtons) {
  btn.addEventListener('click', () => selectMode(btn.dataset.mode));
}

sliderProgress.addEventListener('input', () => {
  state.progress = clamp(Number(sliderProgress.value), 0, 1);
  state.running = false;
  btnPlayPause.textContent = state.progress >= 1 ? '重新播放' : '继续';
  updateUI();
});

btnPlayPause.addEventListener('click', () => {
  if (state.progress >= 1) {
    state.progress = 0;
    state.running = true;
    btnPlayPause.textContent = '暂停';
    updateUI();
    return;
  }
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});

btnReset.addEventListener('click', () => {
  state.progress = 0;
  state.running = true;
  btnPlayPause.textContent = '暂停';
  updateUI();
});

btnPresetTextbook.addEventListener('click', applyTextbookPreset);

for (const sl of [sliderN, sliderT0, sliderV0, sliderVolRatio, sliderTempRatio]) {
  sl.addEventListener('input', syncParamsFromSliders);
}

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-cylinder')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.25, phi: 1.15, radius: 5.8, target: [0, 1.9, 0] }));
$('cam-gauges')?.addEventListener('click', () => stage3d?.setPose({ theta: -0.18, phi: 1.24, radius: 6.4, target: [-0.2, 1.5, 0.1] }));

// 初始化启动
build3DLab();
syncControlVisibility();
syncParamsFromSliders();
requestAnimationFrame(tick);

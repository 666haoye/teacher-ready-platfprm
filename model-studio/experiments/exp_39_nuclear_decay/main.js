import { clamp, formatNumber } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  SHIELD_MATERIALS,
  countRemainingInSample,
  createSeededRng,
  evaluateDecayAt,
  evaluateRayDeflection,
  evaluateShieldTransmission,
  fitExponentialDecay,
  generateDecaySample,
  sampleRayTrajectory,
  sampleTheoreticalDecayCurve,
} from './physics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const state = {
  params: { ...DEFAULT_PARAMS },
  running: true,
  view: '3d',
  t: 0,
  seedCounter: 202605,
  sample: null,
  historySim: [],
  latticeCells: [],
  latticeColors: [],
  trajectories: {},
  transmission: evaluateShieldTransmission(DEFAULT_PARAMS.shieldMaterial, DEFAULT_PARAMS.shieldThicknessMm),
  rayPhases: { alpha: 0, beta: 0.35, gamma: 0.7 },
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const btnPlayPause = $('btn-play-pause');
const btnStepHalf = $('btn-step-half');
const btnReset = $('btn-reset');

const sliderN0 = $('slider-n0');
const sliderT = $('slider-t');
const sliderB = $('slider-b');
const sliderThickness = $('slider-thickness');

const labelN0 = $('label-n0');
const labelT = $('label-t');
const labelB = $('label-b');
const labelShield = $('label-shield');
const labelThickness = $('label-thickness');

const shieldButtons = {
  none: $('shield-none'),
  paper: $('shield-paper'),
  aluminum: $('shield-aluminum'),
  lead: $('shield-lead'),
};

const readoutTime = $('readout-time');
const valN = $('val-n');
const valRatio = $('val-ratio');
const valActivity = $('val-activity');
const valAngles = $('val-angles');
const pillAlpha = $('pill-alpha');
const pillBeta = $('pill-beta');
const pillGamma = $('pill-gamma');

const decayLatticeHost = $('decay-lattice');
const plotNtHost = $('plot-nt');
const badgeDecay2d = $('badge-decay-2d');
const badgeHalflife2d = $('badge-halflife-2d');
const badgeShield2d = $('badge-shield-2d');
const dvSimN = $('dv-sim-n');
const dvTheoN = $('dv-theo-n');
const dvFitT = $('dv-fit-t');
const dvFitR2 = $('dv-fit-r2');

const barAlpha = $('bar-alpha');
const barBeta = $('bar-beta');
const barGamma = $('bar-gamma');
const metaAlpha = $('meta-alpha');
const metaBeta = $('meta-beta');
const metaGamma = $('meta-gamma');

// ─────────────────────────────────────────────────────────────
// 3D 射线分离与屏蔽穿透实验台（学术纸感浅色风格）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.44, phi: 0.96, radius: 10.8, target: [0.1, 0.9, 0] },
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

  // 1) 实验台底板与标尺网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.34, 7.2),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0, -0.17, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(11.0, 22, 0xc9c2b2, 0xdad4c6);
  grid.position.y = 0.005;
  scene.add(grid);

  // 2) 左侧厚壁铅盒放射源（x = -3.75, 出口狭缝 x = -3.15）
  const sourceGroup = new THREE.Group();
  sourceGroup.position.set(-3.75, 0, 0);
  const leadBoxMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.6 });
  const leadDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.55 });

  // 底座与后/左/右壁
  const boxBottom = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.4), leadBoxMat);
  boxBottom.position.y = 0.275;
  boxBottom.castShadow = true;
  sourceGroup.add(boxBottom);

  const boxBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.15, 1.4), leadBoxMat);
  boxBack.position.set(-0.56, 1.125, 0);
  boxBack.castShadow = true;
  sourceGroup.add(boxBack);

  const boxLeft = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.15, 0.28), leadBoxMat);
  boxLeft.position.set(0, 1.125, -0.56);
  boxLeft.castShadow = true;
  sourceGroup.add(boxLeft);

  const boxRight = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.15, 0.28), leadBoxMat);
  boxRight.position.set(0, 1.125, 0.56);
  boxRight.castShadow = true;
  sourceGroup.add(boxRight);

  // 前壁上下两块留出中央准直狭缝（y = 1.05）
  const slitLow = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.38, 0.84), leadDarkMat);
  slitLow.position.set(0.57, 0.74, 0);
  sourceGroup.add(slitLow);
  const slitHigh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.84), leadDarkMat);
  slitHigh.position.set(0.57, 1.48, 0);
  sourceGroup.add(slitHigh);

  // 前准直通道左右挡块形成窄孔
  const slitSideA = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.32), leadDarkMat);
  slitSideA.position.set(0.57, 1.09, -0.26);
  sourceGroup.add(slitSideA);
  const slitSideB = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.32), leadDarkMat);
  slitSideB.position.set(0.57, 1.09, 0.26);
  sourceGroup.add(slitSideB);

  // 顶部透明安全观测盖，清晰看到内部发光放射源核芯
  const boxLid = new THREE.Mesh(
    new THREE.BoxGeometry(1.46, 0.12, 1.46),
    new THREE.MeshPhysicalMaterial({ color: 0xfffdf8, transparent: true, opacity: 0.38, roughness: 0.15 }),
  );
  boxLid.position.set(0, 1.76, 0);
  sourceGroup.add(boxLid);

  const sourceCoreMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xea580c,
    emissiveIntensity: 1.1,
    roughness: 0.25,
  });
  const sourceCore = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 20), sourceCoreMat);
  sourceCore.position.set(-0.08, 1.05, 0);
  sourceGroup.add(sourceCore);
  scene.add(sourceGroup);

  // 3) 屏蔽挡板导轨与动态挡板（x = -2.25）
  const shieldSlot = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.16, 2.0),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.4 }),
  );
  shieldSlot.position.set(-2.25, 0.08, 0);
  shieldSlot.receiveShadow = true;
  scene.add(shieldSlot);

  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.32,
    metalness: 0.7,
  });
  const shieldPlate = new THREE.Mesh(new THREE.BoxGeometry(1, 1.55, 1.68), shieldMat);
  shieldPlate.position.set(-2.25, 0.94, 0);
  shieldPlate.castShadow = true;
  shieldPlate.visible = false;
  scene.add(shieldPlate);

  // 4) 中段匀强电磁铁极靴（x ∈ [-1.85, 2.05], 宽 z ∈ [-2.55, 2.55]）
  // 下极靴实体（暖棕红 N 极标识），上极靴采用高透蓝调极靴玻璃确保俯视不遮挡内部三条轨迹
  const magnetGroup = new THREE.Group();
  const magCenterX = 0.1;
  const lowerPole = new THREE.Mesh(
    new THREE.BoxGeometry(3.9, 0.24, 5.1),
    new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.5, metalness: 0.25 }),
  );
  lowerPole.position.set(magCenterX, 0.12, 0);
  lowerPole.receiveShadow = true;
  magnetGroup.add(lowerPole);

  const upperPole = new THREE.Mesh(
    new THREE.BoxGeometry(3.9, 0.18, 5.1),
    new THREE.MeshPhysicalMaterial({
      color: 0x1e3a8a,
      transparent: true,
      opacity: 0.22,
      roughness: 0.12,
      depthWrite: false,
    }),
  );
  upperPole.position.set(magCenterX, 2.05, 0);
  magnetGroup.add(upperPole);

  // 上极靴边框与四角透明亚克力支柱
  const upperFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4, metalness: 0.45 });
  const frameBars = [
    [3.9, 0.12, 0.14, magCenterX, 2.05, -2.48],
    [3.9, 0.12, 0.14, magCenterX, 2.05, 2.48],
    [0.14, 0.12, 5.1, -1.78, 2.05, 0],
    [0.14, 0.12, 5.1, 1.98, 2.05, 0],
  ];
  for (const [w, h, d, px, py, pz] of frameBars) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), upperFrameMat);
    bar.position.set(px, py, pz);
    magnetGroup.add(bar);
  }

  const pillarGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.82, 12);
  const pillarMat = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.55, roughness: 0.1 });
  for (const [px, pz] of [[-1.75, -2.45], [-1.75, 2.45], [1.95, -2.45], [1.95, 2.45]]) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(px, 1.12, pz);
    magnetGroup.add(pillar);
  }
  scene.add(magnetGroup);

  // 5) 右侧荧光探测屏与盖革计数器（x = 3.28）
  const screenMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 1.9, 5.8),
    new THREE.MeshStandardMaterial({ color: 0xfefcf5, roughness: 0.65 }),
  );
  screenMesh.position.set(3.32, 0.98, 0);
  screenMesh.castShadow = true;
  screenMesh.receiveShadow = true;
  scene.add(screenMesh);

  // 中心 0° 基准刻线（与 γ 射线严格对准）
  const zeroLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 1.78, 0.04),
    new THREE.MeshBasicMaterial({ color: 0x64748b }),
  );
  zeroLine.position.set(3.23, 0.98, 0);
  scene.add(zeroLine);

  // 三种射线命中荧光屏的光斑
  const makeSpot = (color) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    mesh.rotation.z = Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  const spots = {
    alpha: makeSpot(0xdc2626),
    beta: makeSpot(0x2563eb),
    gamma: makeSpot(0x059669),
  };

  // 盖革计数器主机（右前侧）
  const gmGroup = new THREE.Group();
  gmGroup.position.set(4.15, 0, 2.25);
  gmGroup.rotation.y = -0.35;
  const gmBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.9, 0.85),
    new THREE.MeshStandardMaterial({ color: 0x1a2b4c, roughness: 0.45, metalness: 0.2 }),
  );
  gmBody.position.y = 0.45;
  gmBody.castShadow = true;
  gmGroup.add(gmBody);

  const gmDial = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.52),
    new THREE.MeshBasicMaterial({ color: 0xfffdf8 }),
  );
  gmDial.position.set(0, 0.56, 0.435);
  gmGroup.add(gmDial);

  const gmNeedlePivot = new THREE.Group();
  gmNeedlePivot.position.set(0, 0.34, 0.445);
  const gmNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.38, 0.015),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  gmNeedle.position.y = 0.17;
  gmNeedlePivot.add(gmNeedle);
  gmGroup.add(gmNeedlePivot);

  const gmLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.8,
  });
  const gmLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), gmLedMat);
  gmLed.position.set(0.35, 0.22, 0.44);
  gmGroup.add(gmLed);
  scene.add(gmGroup);

  // 6) 三束射线轨迹线条 + 粒子流槽位
  const rayConfig = {
    alpha: { color: 0xdc2626, radius: 0.072, count: 12 },
    beta: { color: 0x2563eb, radius: 0.048, count: 16 },
    gamma: { color: 0x059669, radius: 0.052, count: 14 },
  };
  const rayLines = {};
  const rayParticles = {};

  for (const [type, cfg] of Object.entries(rayConfig)) {
    const lineMat = new THREE.LineBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.78 });
    const line = new THREE.Line(new THREE.BufferGeometry(), lineMat);
    scene.add(line);
    rayLines[type] = { line, mat: lineMat, curve: null };

    const geo = type === 'gamma'
      ? new THREE.OctahedronGeometry(cfg.radius, 0)
      : new THREE.SphereGeometry(cfg.radius, 12, 12);
    const list = [];
    for (let i = 0; i < cfg.count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      scene.add(mesh);
      list.push({ mesh, mat });
    }
    rayParticles[type] = list;
  }

  sceneParts = {
    THREE,
    sourceCoreMat,
    shieldPlate,
    shieldMat,
    spots,
    gmNeedlePivot,
    gmLedMat,
    rayLines,
    rayParticles,
  };
}

function update3DTrajectoriesAndShield() {
  state.transmission = evaluateShieldTransmission(
    state.params.shieldMaterial,
    state.params.shieldThicknessMm,
  );

  for (const type of ['alpha', 'beta', 'gamma']) {
    state.trajectories[type] = sampleRayTrajectory(type, state.params.B, state.transmission[type]);
  }

  if (!sceneParts) return;
  const { THREE, shieldPlate, shieldMat, rayLines, spots } = sceneParts;

  // 更新屏蔽板材质与缩放
  const matId = state.params.shieldMaterial;
  if (matId === 'none') {
    shieldPlate.visible = false;
  } else {
    shieldPlate.visible = true;
    if (matId === 'paper') {
      shieldMat.color.setHex(0xfcfbf7);
      shieldMat.metalness = 0.02;
      shieldMat.roughness = 0.9;
      shieldPlate.scale.set(0.03, 1, 1);
    } else if (matId === 'aluminum') {
      shieldMat.color.setHex(0xcbd5e1);
      shieldMat.metalness = 0.72;
      shieldMat.roughness = 0.28;
      const sx = clamp(0.04 + state.params.shieldThicknessMm * 0.011, 0.04, 0.38);
      shieldPlate.scale.set(sx, 1, 1);
    } else {
      shieldMat.color.setHex(0x475569);
      shieldMat.metalness = 0.58;
      shieldMat.roughness = 0.52;
      const sx = clamp(0.06 + state.params.shieldThicknessMm * 0.014, 0.06, 0.48);
      shieldPlate.scale.set(sx, 1, 1);
    }
  }

  // 重建三条射线路径几何体（显式释放旧几何体防止 GPU 内存泄漏）
  for (const type of ['alpha', 'beta', 'gamma']) {
    const traj = state.trajectories[type];
    const entry = rayLines[type];
    const pts = traj.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    if (pts.length >= 2) {
      const oldGeo = entry.line.geometry;
      entry.line.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      oldGeo?.dispose?.();
      entry.curve = new THREE.CatmullRomCurve3(pts);
    }
    const trans = state.transmission[type];
    entry.mat.opacity = traj.blocked ? 0.32 : clamp(0.25 + trans * 0.65, 0.2, 0.9);

    // 荧光屏落点光斑
    const spot = spots[type];
    const hitScreen = !traj.blocked && traj.endPoint.x >= 3.05;
    spot.visible = hitScreen;
    if (hitScreen) {
      spot.position.set(3.22, traj.endPoint.y, traj.endPoint.z);
      const scale = clamp(0.55 + trans * 0.65, 0.45, 1.25);
      spot.scale.set(1, scale, scale);
      spot.material.opacity = clamp(0.2 + trans * 0.75, 0.15, 0.95);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 2D 核素随机衰变阵列（纯 SVG，只更新变动节点）与 N-t 拟合图
// ─────────────────────────────────────────────────────────────
function createSvgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function rebuildLatticeSvg() {
  const N0 = state.params.N0;
  // 按接近 2.2:1 的宽屏比例排布核素网格
  const cols = Math.max(10, Math.round(Math.sqrt(N0 * 2.1)));
  const rows = Math.ceil(N0 / cols);
  const cellPitch = 12;
  const cellSize = 9;
  const pad = 6;
  const width = cols * cellPitch + pad * 2;
  const height = rows * cellPitch + pad * 2;

  const svg = createSvgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': `由 ${N0} 个原子核组成的随机衰变点阵`,
  });

  const cells = [];
  const colors = [];
  for (let i = 0; i < N0; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const rect = createSvgEl('rect', {
      x: pad + col * cellPitch,
      y: pad + row * cellPitch,
      width: cellSize,
      height: cellSize,
      rx: 2,
      fill: '#205749',
    });
    svg.append(rect);
    cells.push(rect);
    colors.push('#205749');
  }

  decayLatticeHost.replaceChildren(svg);
  state.latticeCells = cells;
  state.latticeColors = colors;
}

function updateLatticeColors() {
  if (!state.sample || !state.latticeCells.length) return;
  const times = state.sample.decayTimes;
  const now = state.t;
  const flashWindow = 0.35;

  for (let i = 0; i < state.latticeCells.length; i += 1) {
    const dt = times[i];
    let nextColor = '#205749';
    if (dt <= now) {
      nextColor = now - dt < flashWindow ? '#d97706' : '#dfdacf';
    }
    if (state.latticeColors[i] !== nextColor) {
      state.latticeColors[i] = nextColor;
      state.latticeCells[i].setAttribute('fill', nextColor);
    }
  }
}

function render2DPlots() {
  updateLatticeColors();

  const { N0, halfLife, B, shieldMaterial, shieldThicknessMm } = state.params;
  const T = halfLife;
  const tMax = Math.max(4 * T, Math.ceil((state.t + 0.5) / T) * T);
  const theoCurve = sampleTheoreticalDecayCurve(N0, T, tMax, 100);
  const fit = fitExponentialDecay(state.historySim);
  const fitCurve = fit.valid ? fit.sampleCurve(tMax, 80) : [];

  const simRes = countRemainingInSample(state.sample, state.t);
  const theoRes = evaluateDecayAt(N0, T, state.t);

  badgeDecay2d.textContent = `剩余 ${simRes.remaining} / ${N0} (${formatNumber(simRes.ratio * 100, 1)}%)`;
  badgeHalflife2d.textContent = `T = ${formatNumber(T, 1)} s · λ = ${formatNumber(theoRes.lambda, 3)} s⁻¹`;

  const shieldName = SHIELD_MATERIALS[shieldMaterial]?.label ?? '无挡板';
  const thickText = shieldMaterial === 'none'
    ? ''
    : shieldMaterial === 'paper'
      ? ' (0.1 mm)'
      : ` (${formatNumber(shieldThicknessMm, 1)} mm)`;
  badgeShield2d.textContent = `${shieldName}${thickText} · B = ${formatNumber(B, 2)} T`;

  dvSimN.textContent = `${simRes.remaining}`;
  dvTheoN.textContent = `${formatNumber(theoRes.theoreticalN, 1)}`;
  if (fit.valid && state.t >= 0.4 * T) {
    dvFitT.textContent = `${formatNumber(fit.fittedHalfLife, 2)} s`;
    dvFitR2.textContent = `${formatNumber(fit.r2, 4)}`;
  } else {
    dvFitT.textContent = '采集中…';
    dvFitR2.textContent = '—';
  }

  const vLines = [
    { x: T, color: '#64748b', label: 'T' },
    { x: 2 * T, color: '#64748b', label: '2T' },
    { x: 3 * T, color: '#64748b', label: '3T' },
  ].filter((v) => v.x < tMax);

  const hLines = [
    { y: N0 * 0.5, color: '#cbd5e1', dash: '3 3' },
    { y: N0 * 0.25, color: '#cbd5e1', dash: '3 3' },
    { y: N0 * 0.125, color: '#cbd5e1', dash: '3 3' },
  ];

  const series = [
    { points: theoCurve, color: '#64748b', dash: '5 4', width: 1.7 },
    {
      points: state.historySim,
      color: '#205749',
      fill: '#205749',
      fillOpacity: 0.16,
      baseline: 0,
      width: 2.4,
    },
  ];
  if (fitCurve.length >= 2 && state.t >= 0.4 * T) {
    series.push({ points: fitCurve, color: '#b45309', dash: '2 3', width: 1.8 });
  }

  renderSciPlot(plotNtHost, {
    width: 660,
    height: 225,
    xDomain: [0, tMax],
    yDomain: [0, N0 * 1.08],
    xLabel: '时间 t (s)',
    yLabel: '剩余原子核数 N',
    vLines,
    hLines,
    series,
    markers: [{ x: state.t, y: simRes.remaining, color: '#1A2B4C', radius: 4.5 }],
    legend: [
      { label: '实测统计 N(t)', color: '#205749' },
      { label: '理论 N₀(1/2)^(t/T)', color: '#64748b', dash: '5 4' },
      { label: '指数拟合曲线', color: '#b45309', dash: '2 3' },
    ],
  });

  // 射线穿透与磁偏转对比条
  const aDef = evaluateRayDeflection('alpha', B, 3.9).deflectionDeg;
  const bDef = evaluateRayDeflection('beta', B, 3.9).deflectionDeg;
  const gDef = evaluateRayDeflection('gamma', B, 3.9).deflectionDeg;
  const tr = state.transmission;

  barAlpha.style.width = `${Math.round(tr.alpha * 100)}%`;
  barBeta.style.width = `${Math.round(tr.beta * 100)}%`;
  barGamma.style.width = `${Math.round(tr.gamma * 100)}%`;
  metaAlpha.textContent = `透过 ${Math.round(tr.alpha * 100)}% · ${aDef >= 0 ? '+' : ''}${formatNumber(aDef, 1)}°`;
  metaBeta.textContent = `透过 ${Math.round(tr.beta * 100)}% · ${formatNumber(bDef, 1)}°`;
  metaGamma.textContent = `透过 ${Math.round(tr.gamma * 100)}% · ${formatNumber(gDef, 1)}°`;
}

// ─────────────────────────────────────────────────────────────
// 状态控制与读数刷新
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

function updateReadouts() {
  const { N0, halfLife, B } = state.params;
  const simRes = countRemainingInSample(state.sample, state.t);
  const theoRes = evaluateDecayAt(N0, halfLife, state.t);

  readoutTime.textContent = `t = ${formatNumber(state.t, 2)} s (${formatNumber(theoRes.halfLifeElapsed, 2)} T)`;
  valN.textContent = `${simRes.remaining} / ${formatNumber(theoRes.theoreticalN, 0)}`;
  valRatio.textContent = `${formatNumber(simRes.ratio * 100, 1)}%`;
  valActivity.textContent = `${formatNumber(theoRes.lambda, 3)} s⁻¹ · ${formatNumber(theoRes.activityBq, 1)} Bq`;

  const aDef = evaluateRayDeflection('alpha', B, 3.9).deflectionDeg;
  const bDef = evaluateRayDeflection('beta', B, 3.9).deflectionDeg;
  const gDef = evaluateRayDeflection('gamma', B, 3.9).deflectionDeg;
  valAngles.textContent = `${aDef >= 0 ? '+' : ''}${formatNumber(aDef, 1)}° / ${formatNumber(bDef, 1)}° / ${formatNumber(gDef, 1)}°`;

  const tr = state.transmission;
  const updatePill = (el, name, pct) => {
    const val = Math.round(pct * 100);
    el.textContent = `${name} 透过 ${val}%`;
    el.classList.toggle('is-blocked', val <= 1);
  };
  updatePill(pillAlpha, 'α', tr.alpha);
  updatePill(pillBeta, 'β', tr.beta);
  updatePill(pillGamma, 'γ', tr.gamma);
}

function resetDecaySample(advanceSeed = true) {
  if (advanceSeed) state.seedCounter += 17;
  state.t = 0;
  const rng = createSeededRng(state.seedCounter);
  state.sample = generateDecaySample(state.params.N0, state.params.halfLife, rng);
  state.historySim = [{ x: 0, y: state.params.N0 }];
  rebuildLatticeSvg();
  update3DTrajectoriesAndShield();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function stepByOneHalfLife() {
  const T = state.params.halfLife;
  const targetT = state.t + T;
  const steps = 16;
  const dt = T / steps;
  for (let i = 1; i <= steps; i += 1) {
    const tPoint = state.t + dt * i;
    const res = countRemainingInSample(state.sample, tPoint);
    state.historySim.push({ x: tPoint, y: res.remaining });
  }
  state.t = targetT;
  if (state.historySim.length > 900) {
    state.historySim = state.historySim.slice(-900);
  }
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function syncShieldControls() {
  const mat = state.params.shieldMaterial;
  for (const [id, btn] of Object.entries(shieldButtons)) {
    btn.setAttribute('aria-pressed', String(id === mat));
  }
  labelShield.textContent = SHIELD_MATERIALS[mat]?.label ?? '无挡板';

  if (mat === 'none') {
    sliderThickness.disabled = true;
    labelThickness.textContent = '0.0 mm';
  } else if (mat === 'paper') {
    sliderThickness.disabled = true;
    labelThickness.textContent = '0.1 mm (薄纸)';
  } else {
    sliderThickness.disabled = false;
    labelThickness.textContent = `${formatNumber(state.params.shieldThicknessMm, 1)} mm`;
  }
  update3DTrajectoriesAndShield();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
}

function syncAllLabelsFromParams() {
  sliderN0.value = String(state.params.N0);
  sliderT.value = String(state.params.halfLife);
  sliderB.value = String(state.params.B);
  sliderThickness.value = String(state.params.shieldThicknessMm);
  labelN0.textContent = `${state.params.N0} 颗`;
  labelT.textContent = `${formatNumber(state.params.halfLife, 1)} s`;
  labelB.textContent = `${formatNumber(state.params.B, 2)} T`;
}

// ─────────────────────────────────────────────────────────────
// 主动画与仿真循环
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();
let sampleAccum = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.running && state.sample) {
    state.t += dt;
    sampleAccum += dt;
    if (sampleAccum >= 0.08) {
      sampleAccum = 0;
      const simRes = countRemainingInSample(state.sample, state.t);
      state.historySim.push({ x: state.t, y: simRes.remaining });
      if (state.historySim.length > 900) {
        state.historySim.shift();
      }
      updateReadouts();
      if (state.view === '2d') render2DPlots();
    }
  }

  // 更新 3D 射线粒子流与盖革计数器
  if (stage3d && sceneParts && state.sample) {
    const simRes = countRemainingInSample(state.sample, state.t);
    const ratio = simRes.ratio;
    const pulse = 0.85 + 0.15 * Math.sin(now * 0.012);
    sceneParts.sourceCoreMat.emissiveIntensity = (0.18 + ratio * 1.15) * pulse;

    const speeds = { alpha: 0.42, beta: 0.92, gamma: 1.35 };
    for (const type of ['alpha', 'beta', 'gamma']) {
      state.rayPhases[type] = (state.rayPhases[type] + speeds[type] * dt) % 1;
      const curve = sceneParts.rayLines[type].curve;
      const particles = sceneParts.rayParticles[type];
      const trans = state.transmission[type];
      const blocked = state.trajectories[type]?.blocked;
      const activeCount = ratio <= 0.002
        ? 0
        : blocked
          ? Math.max(2, Math.round(particles.length * 0.35 * Math.max(0.25, ratio)))
          : Math.max(1, Math.round(particles.length * trans * Math.max(0.2, ratio)));

      for (let i = 0; i < particles.length; i += 1) {
        const item = particles[i];
        if (!curve || i >= activeCount) {
          item.mesh.visible = false;
          continue;
        }
        const u = (state.rayPhases[type] + i / particles.length) % 1;
        const pt = curve.getPointAt(u);
        item.mesh.position.copy(pt);
        item.mesh.visible = true;
        item.mat.opacity = blocked ? 0.55 : clamp(0.35 + trans * 0.65, 0.25, 0.98);
      }
    }

    // 盖革计数器表针反映当前到达探测区的射线综合计数率，同时光斑亮度随剩余活度衰减
    for (const type of ['alpha', 'beta', 'gamma']) {
      const spot = sceneParts.spots[type];
      const traj = state.trajectories[type];
      const hitScreen = !traj?.blocked && traj?.endPoint?.x >= 3.05 && ratio > 0.002;
      spot.visible = Boolean(hitScreen);
      if (hitScreen) {
        const trans = state.transmission[type];
        spot.material.opacity = clamp((0.2 + trans * 0.75) * Math.max(0.25, ratio), 0.1, 0.95);
      }
    }

    const avgTrans = (state.transmission.alpha + state.transmission.beta + state.transmission.gamma) / 3;
    const countLevel = clamp(ratio * avgTrans, 0, 1);
    const jitter = countLevel > 0.02 ? (Math.sin(now * 0.025) * 0.03) : 0;
    const targetNeedle = 0.68 - (countLevel + jitter) * 1.36;
    sceneParts.gmNeedlePivot.rotation.z += (targetNeedle - sceneParts.gmNeedlePivot.rotation.z) * Math.min(1, dt * 10);
    sceneParts.gmLedMat.emissiveIntensity = countLevel > 0.02 ? 0.35 + countLevel * 0.95 * pulse : 0.08;

    if (state.view === '3d') stage3d.render();
  }
}

// ─────────────────────────────────────────────────────────────
// 事件绑定与初始化
// ─────────────────────────────────────────────────────────────
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});
btnStepHalf.addEventListener('click', stepByOneHalfLife);
btnReset.addEventListener('click', () => resetDecaySample(true));

sliderN0.addEventListener('input', () => {
  state.params.N0 = Number(sliderN0.value);
  syncAllLabelsFromParams();
  resetDecaySample(false);
});

sliderT.addEventListener('input', () => {
  state.params.halfLife = Number(sliderT.value);
  syncAllLabelsFromParams();
  resetDecaySample(false);
});

sliderB.addEventListener('input', () => {
  state.params.B = Number(sliderB.value);
  syncAllLabelsFromParams();
  update3DTrajectoriesAndShield();
  updateReadouts();
  if (state.view === '2d') render2DPlots();
});

sliderThickness.addEventListener('input', () => {
  state.params.shieldThicknessMm = Number(sliderThickness.value);
  syncShieldControls();
});

for (const [matId, btn] of Object.entries(shieldButtons)) {
  btn.addEventListener('click', () => {
    state.params.shieldMaterial = matId;
    if (matId === 'aluminum' && state.params.shieldThicknessMm < 0.5) {
      state.params.shieldThicknessMm = 3.0;
    } else if (matId === 'lead' && state.params.shieldThicknessMm < 1.0) {
      state.params.shieldThicknessMm = 10.0;
    }
    syncAllLabelsFromParams();
    syncShieldControls();
  });
}

$('preset-classic')?.addEventListener('click', () => {
  state.params = { ...DEFAULT_PARAMS };
  syncAllLabelsFromParams();
  syncShieldControls();
  resetDecaySample(true);
});

$('preset-shield-al')?.addEventListener('click', () => {
  state.params.shieldMaterial = 'aluminum';
  state.params.shieldThicknessMm = 3.0;
  state.params.B = 0.6;
  syncAllLabelsFromParams();
  syncShieldControls();
});

$('preset-shield-pb')?.addEventListener('click', () => {
  state.params.shieldMaterial = 'lead';
  state.params.shieldThicknessMm = 15.0;
  state.params.B = 0.6;
  syncAllLabelsFromParams();
  syncShieldControls();
});

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-top')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.0, phi: 0.22, radius: 10.8, target: [0.1, 0.85, 0] }));
$('cam-shield')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.65, phi: 1.08, radius: 4.8, target: [-2.7, 1.0, 0] }));
$('cam-detector')?.addEventListener('click', () => stage3d?.setPose({ theta: -0.58, phi: 1.08, radius: 5.8, target: [3.25, 0.95, 0] }));

// 初始化启动
build3DLab();
syncAllLabelsFromParams();
syncShieldControls();
resetDecaySample(false);
requestAnimationFrame(tick);

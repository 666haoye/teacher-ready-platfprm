import { clamp, formatNumber, formatSci } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  evaluateDeflection,
  evaluateParticleAtTime,
  sampleRelationCurve,
  sampleTrajectory,
} from './physics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// 3D 场景坐标缩放映射（保持几何严密对应，不产生穿模）
const SCENE_ORIGIN_X = -2.0;
const SCENE_AXIS_Y = 1.65;
const SCALE_X = 16.0; // 1 m -> 16 场景单位
const SCALE_Y = 30.0; // 1 m -> 30 场景单位
const SCREEN_RADIUS_M = 0.048; // 荧光屏物理可视半径 (m)
const PLATE_THICKNESS_S = 0.08;
const PLATE_DEPTH_S = 1.05;

const toSceneX = (xMeters) => SCENE_ORIGIN_X + xMeters * SCALE_X;
const toSceneY = (yMeters) => SCENE_AXIS_Y + yMeters * SCALE_Y;

const state = {
  params: { ...DEFAULT_PARAMS },
  eval: evaluateDeflection(DEFAULT_PARAMS),
  view: '3d',
  running: true,
  relMode: 'u2', // 'u2' | 'u1'
  showExtension: true,
  showEField: true,
  showParticle: true,
  flightProgress: 0, // 0..1 沿物理时间轴推进，>1 为终点停留期
  lastSparkPulse: 0,
};

const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');
const presetNormal = $('preset-normal');
const presetHit = $('preset-hit');
const presetZero = $('preset-zero');

const spElectron = $('sp-electron');
const spAnion = $('sp-anion');
const spProton = $('sp-proton');

const sliderU1 = $('slider-u1');
const sliderU2 = $('slider-u2');
const sliderL = $('slider-l');
const sliderD = $('slider-d');
const sliderLscreen = $('slider-lscreen');

const labelU1 = $('label-u1');
const labelU2 = $('label-u2');
const labelL = $('label-l');
const labelD = $('label-d');
const labelLscreen = $('label-lscreen');

const readoutTime = $('readout-time');
const valY = $('val-y');
const valTheta = $('val-theta');
const valYScreen = $('val-y-screen');
const valV0 = $('val-v0');

const badgeState2d = $('badge-state-2d');
const chkExtension = $('chk-extension');
const chkEField = $('chk-efield');
const chkParticle = $('chk-particle');
const plotGeometryHost = $('plot-geometry');
const plotRelationHost = $('plot-relation');
const relPlotTitle = $('rel-plot-title');
const btnRelU2 = $('rel-u2');
const btnRelU1 = $('rel-u1');

const vsYIdeal = $('vs-y-ideal');
const vsXExt = $('vs-x-ext');
const vsEndLabel = $('vs-end-label');
const vsEndVal = $('vs-end-val');
const vsFlight = $('vs-flight');

// ─────────────────────────────────────────────────────────────
// 3D 示波管实验台构建（无 ArrowHelper、纯净学术实验台质感）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.52, phi: 1.16, radius: 10.2, target: [0.55, 1.45, 0] },
    minDistance: 3.0,
    maxDistance: 22.0,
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

  // 1. 实验台底板与精密网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(12.4, 0.32, 5.8),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0.7, -0.16, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(12.0, 20, 0xcbc4b4, 0xdad4c6);
  grid.position.set(0.7, 0.005, 0);
  scene.add(grid);

  // 底座导轨
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.14, 1.35),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.25 }),
  );
  rail.position.set(0.6, 0.07, 0);
  rail.receiveShadow = true;
  scene.add(rail);

  const standMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.35 });

  // 2. 电子枪加速区（左侧：阴极发射源 + 阳极带孔加速板 + 高压电源底座）
  const gunGroup = new THREE.Group();
  const cathodeX = toSceneX(-0.04);
  const anodeX = toSceneX(0);

  const gunStand = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.7), standMat);
  gunStand.position.set((cathodeX + anodeX) * 0.5, 0.45, 0);
  gunStand.castShadow = true;
  gunGroup.add(gunStand);

  const gunShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, anodeX - cathodeX + 0.18, 24),
    new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.42, metalness: 0.25 }),
  );
  gunShell.rotation.z = Math.PI / 2;
  gunShell.position.set((cathodeX + anodeX) * 0.5 - 0.05, SCENE_AXIS_Y, 0);
  gunShell.castShadow = true;
  gunGroup.add(gunShell);

  // 阴极微发光灯丝头
  const cathodeTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 16, 16),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
  );
  cathodeTip.position.set(cathodeX, SCENE_AXIS_Y, 0);
  gunGroup.add(cathodeTip);

  // 阳极带中心狭缝圆环板
  const anodeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.09, 14, 28),
    new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.28, metalness: 0.8 }),
  );
  anodeRing.rotation.y = Math.PI / 2;
  anodeRing.position.set(anodeX, SCENE_AXIS_Y, 0);
  gunGroup.add(anodeRing);

  // 左侧电源模块指示灯
  const u1Box = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.72, 1.0),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.2 }),
  );
  u1Box.position.set(-2.35, 0.36, 1.45);
  u1Box.castShadow = true;
  gunGroup.add(u1Box);

  scene.add(gunGroup);

  // 3. 示波管真空玻璃罩（随总长动态缩放）
  const glassTube = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.55, 1.0, 28, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: 0xeaf4f8,
      transparent: true,
      opacity: 0.14,
      roughness: 0.08,
      metalness: 0.02,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glassTube.rotation.z = Math.PI / 2;
  glassTube.position.set(1.0, SCENE_AXIS_Y, 0);
  scene.add(glassTube);

  // 4. 平行偏转电极（上板 + 下板 + 绝缘支架 + 电场极性光晕薄层）
  const upperPlateMat = new THREE.MeshStandardMaterial({
    color: 0xd97757,
    emissive: 0xdc2626,
    emissiveIntensity: 0.08,
    metalness: 0.65,
    roughness: 0.28,
  });
  const lowerPlateMat = new THREE.MeshStandardMaterial({
    color: 0x6488b8,
    emissive: 0x2563eb,
    emissiveIntensity: 0.08,
    metalness: 0.65,
    roughness: 0.28,
  });

  const upperPlate = new THREE.Mesh(new THREE.BoxGeometry(1, PLATE_THICKNESS_S, PLATE_DEPTH_S), upperPlateMat);
  upperPlate.castShadow = true;
  scene.add(upperPlate);

  const lowerPlate = new THREE.Mesh(new THREE.BoxGeometry(1, PLATE_THICKNESS_S, PLATE_DEPTH_S), lowerPlateMat);
  lowerPlate.castShadow = true;
  scene.add(lowerPlate);

  // 极板间柔和电势场示意薄层（仅通过微弱透明度区分正负电场强弱，不用箭头）
  const fieldVolumeMat = new THREE.MeshBasicMaterial({
    color: 0x205749,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
  });
  const fieldVolume = new THREE.Mesh(new THREE.BoxGeometry(1, 1, PLATE_DEPTH_S * 0.88), fieldVolumeMat);
  scene.add(fieldVolume);

  // 极板下绝缘支撑座
  const plateStand = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, 0.55), standMat);
  plateStand.castShadow = true;
  scene.add(plateStand);

  // 5. 荧光屏装置（随 L + Lscreen 位置平滑移动）
  const screenGroup = new THREE.Group();
  const screenRadiusS = SCREEN_RADIUS_M * SCALE_Y;

  const screenRim = new THREE.Mesh(
    new THREE.TorusGeometry(screenRadiusS + 0.06, 0.065, 16, 40),
    new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.4, metalness: 0.35 }),
  );
  screenRim.rotation.y = Math.PI / 2;
  screenRim.position.y = SCENE_AXIS_Y;
  screenRim.castShadow = true;
  screenGroup.add(screenRim);

  const screenFace = new THREE.Mesh(
    new THREE.CylinderGeometry(screenRadiusS, screenRadiusS, 0.06, 40),
    new THREE.MeshStandardMaterial({
      color: 0x184739,
      emissive: 0x103329,
      emissiveIntensity: 0.6,
      roughness: 0.32,
      metalness: 0.08,
    }),
  );
  screenFace.rotation.z = Math.PI / 2;
  screenFace.position.y = SCENE_AXIS_Y;
  screenGroup.add(screenFace);

  // 荧光屏十字刻度线（水平与竖直刻度）
  const crosshairMat = new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.38 });
  const hAxis = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.036, SCENE_AXIS_Y, -screenRadiusS * 0.92),
      new THREE.Vector3(-0.036, SCENE_AXIS_Y, screenRadiusS * 0.92),
    ]),
    crosshairMat,
  );
  const vAxis = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.036, SCENE_AXIS_Y - screenRadiusS * 0.92, 0),
      new THREE.Vector3(-0.036, SCENE_AXIS_Y + screenRadiusS * 0.92, 0),
    ]),
    crosshairMat,
  );
  screenGroup.add(hAxis, vAxis);

  const screenStand = new THREE.Mesh(new THREE.BoxGeometry(0.32, SCENE_AXIS_Y - screenRadiusS, 0.48), standMat);
  screenStand.position.set(0, (SCENE_AXIS_Y - screenRadiusS) * 0.5, 0);
  screenStand.castShadow = true;
  screenGroup.add(screenStand);

  // 荧光屏落点亮斑 + 余辉光环
  const spotMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.105, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0x4ade80 }),
  );
  spotMesh.scale.set(0.35, 1, 1);
  screenGroup.add(spotMesh);

  const spotHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.21, 24),
    new THREE.MeshBasicMaterial({ color: 0x86efac, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
  );
  spotHalo.rotation.y = Math.PI / 2;
  screenGroup.add(spotHalo);

  scene.add(screenGroup);

  // 6. 极板撞击火花点（仅 hitPlate 时可见）
  const hitSpark = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
  );
  hitSpark.visible = false;
  scene.add(hitSpark);

  // 7. 粒子束轨迹发光线与动态示踪粒子组
  const trajLineMat = new THREE.LineBasicMaterial({ color: 0x205749, transparent: true, opacity: 0.72 });
  const trajLine = new THREE.Line(new THREE.BufferGeometry(), trajLineMat);
  scene.add(trajLine);

  const beamDots = [];
  const mainDotMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  for (let i = 0; i < 6; i += 1) {
    const r = i === 0 ? 0.085 : 0.052 - i * 0.005;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 14), mainDotMat);
    scene.add(dot);
    beamDots.push(dot);
  }

  sceneParts = {
    upperPlate,
    lowerPlate,
    upperPlateMat,
    lowerPlateMat,
    fieldVolume,
    fieldVolumeMat,
    plateStand,
    glassTube,
    screenGroup,
    screenRadiusS,
    spotMesh,
    spotHalo,
    hitSpark,
    trajLine,
    trajLineMat,
    beamDots,
    mainDotMat,
  };

  sync3DGeometry();
}

function sync3DGeometry() {
  if (!stage3d || !sceneParts) return;
  const { THREE } = stage3d;
  const ev = state.eval;
  const { L, d, Lscreen, U2, species } = ev.params;

  const xStartS = toSceneX(0);
  const xEndS = toSceneX(L);
  const plateLenS = Math.max(0.2, xEndS - xStartS);
  const plateMidXS = (xStartS + xEndS) * 0.5;
  const halfDS = (d * 0.5) * SCALE_Y;

  // 更新极板尺寸和间距
  sceneParts.upperPlate.scale.set(plateLenS, 1, 1);
  sceneParts.upperPlate.position.set(plateMidXS, SCENE_AXIS_Y + halfDS + PLATE_THICKNESS_S * 0.5, 0);

  sceneParts.lowerPlate.scale.set(plateLenS, 1, 1);
  sceneParts.lowerPlate.position.set(plateMidXS, SCENE_AXIS_Y - halfDS - PLATE_THICKNESS_S * 0.5, 0);

  sceneParts.plateStand.position.set(plateMidXS, (SCENE_AXIS_Y - halfDS - PLATE_THICKNESS_S) * 0.5, 0);
  sceneParts.plateStand.scale.set(1, Math.max(0.2, (SCENE_AXIS_Y - halfDS - PLATE_THICKNESS_S) / 0.72), 1);

  sceneParts.fieldVolume.scale.set(plateLenS, Math.max(0.05, halfDS * 2), 1);
  sceneParts.fieldVolume.position.set(plateMidXS, SCENE_AXIS_Y, 0);

  // 极板颜色直观反映电压极性（U2 > 0 上正下负）
  const uRatio = clamp(Math.abs(U2) / 250, 0, 1);
  if (Math.abs(U2) < 1e-6) {
    sceneParts.upperPlateMat.color.setHex(0x94a3b8);
    sceneParts.upperPlateMat.emissiveIntensity = 0.02;
    sceneParts.lowerPlateMat.color.setHex(0x94a3b8);
    sceneParts.lowerPlateMat.emissiveIntensity = 0.02;
    sceneParts.fieldVolumeMat.opacity = 0;
  } else if (U2 > 0) {
    sceneParts.upperPlateMat.color.setHex(0xd97757);
    sceneParts.upperPlateMat.emissive.setHex(0xdc2626);
    sceneParts.upperPlateMat.emissiveIntensity = 0.06 + uRatio * 0.45;
    sceneParts.lowerPlateMat.color.setHex(0x6488b8);
    sceneParts.lowerPlateMat.emissive.setHex(0x2563eb);
    sceneParts.lowerPlateMat.emissiveIntensity = 0.06 + uRatio * 0.45;
    sceneParts.fieldVolumeMat.opacity = 0.04 + uRatio * 0.14;
  } else {
    sceneParts.upperPlateMat.color.setHex(0x6488b8);
    sceneParts.upperPlateMat.emissive.setHex(0x2563eb);
    sceneParts.upperPlateMat.emissiveIntensity = 0.06 + uRatio * 0.45;
    sceneParts.lowerPlateMat.color.setHex(0xd97757);
    sceneParts.lowerPlateMat.emissive.setHex(0xdc2626);
    sceneParts.lowerPlateMat.emissiveIntensity = 0.06 + uRatio * 0.45;
    sceneParts.fieldVolumeMat.opacity = 0.04 + uRatio * 0.14;
  }

  // 更新荧光屏与玻璃管长度
  const screenXS = toSceneX(L + Lscreen);
  sceneParts.screenGroup.position.set(screenXS, 0, 0);

  const tubeStartS = toSceneX(0) - 0.15;
  const tubeLenS = Math.max(1.0, screenXS - tubeStartS);
  sceneParts.glassTube.scale.set(1, tubeLenS, 1);
  sceneParts.glassTube.position.set((tubeStartS + screenXS) * 0.5, SCENE_AXIS_Y, 0);

  // 粒子材质区分正负电荷（电子/负离子青绿，质子琥珀橙）
  if (species === 'proton') {
    sceneParts.mainDotMat.color.setHex(0xd97706);
    sceneParts.mainDotMat.emissive.setHex(0xb45309);
    sceneParts.trajLineMat.color.setHex(0xb45309);
  } else {
    sceneParts.mainDotMat.color.setHex(0x10b981);
    sceneParts.mainDotMat.emissive.setHex(0x059669);
    sceneParts.trajLineMat.color.setHex(0x205749);
  }

  // 更新 3D 轨迹几何曲线
  const traj = sampleTrajectory(ev, 42);
  const allPts = [...traj.accPoints, ...traj.platePoints.slice(1), ...traj.driftPoints.slice(1)];
  const vecPts = allPts.map((pt) => new THREE.Vector3(toSceneX(pt.x), toSceneY(pt.y), 0));
  sceneParts.trajLine.geometry.dispose();
  sceneParts.trajLine.geometry = new THREE.BufferGeometry().setFromPoints(vecPts);

  // 更新荧光屏打点 or 击中极板火花
  if (ev.hitPlate) {
    sceneParts.spotMesh.visible = false;
    sceneParts.spotHalo.visible = false;
    sceneParts.hitSpark.visible = true;
    sceneParts.hitSpark.position.set(toSceneX(ev.xExit), toSceneY(ev.yExit), 0);
  } else {
    sceneParts.hitSpark.visible = false;
    const clampedScreenY = clamp(ev.yScreen, -SCREEN_RADIUS_M, SCREEN_RADIUS_M);
    const inScreenBounds = Math.abs(ev.yScreen) <= SCREEN_RADIUS_M;
    sceneParts.spotMesh.visible = inScreenBounds;
    sceneParts.spotHalo.visible = inScreenBounds;
    const sy = toSceneY(clampedScreenY);
    sceneParts.spotMesh.position.set(-0.04, sy, 0);
    sceneParts.spotHalo.position.set(-0.045, sy, 0);
  }
}

// ─────────────────────────────────────────────────────────────
// 2D 定量分析视图：精密 SVG 几何解析 + renderSciPlot 探究曲线
// ─────────────────────────────────────────────────────────────
function svgEl(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function renderGeometrySVG() {
  const ev = state.eval;
  const { L, d, Lscreen, U2 } = ev.params;
  const width = 680;
  const height = 242;
  const pad = { top: 22, right: 32, bottom: 30, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // x 坐标采用绝对可视域，使改变 L、Lscreen 时几何尺寸直观变化
  const xMin = -0.045;
  const xMax = Math.max(0.30, L + Lscreen + 0.035);
  const absMaxY = Math.max(
    0.036,
    d * 0.72,
    ev.hitPlate ? d * 0.65 : Math.abs(ev.yScreen || 0) * 1.18,
  );
  const yMin = -absMaxY;
  const yMax = absMaxY;

  const sx = (x) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const sy = (y) => pad.top + plotH * 0.5 - (y / absMaxY) * (plotH * 0.5);

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': '带电粒子在匀强电场中类平抛偏转定量几何解析图',
  });

  // 纸感坐标背景
  svg.append(svgEl('rect', {
    x: pad.left, y: pad.top, width: plotW, height: plotH,
    fill: '#faf9f4', stroke: '#d8d4c7', 'stroke-width': 1,
  }));

  // 加速区淡色背景
  const accX0 = sx(-ev.Lacc);
  const x0Px = sx(0);
  const xLPx = sx(L);
  const xScreenPx = sx(L + Lscreen);
  const yTopPlate = sy(d * 0.5);
  const yBotPlate = sy(-d * 0.5);
  const yMid = sy(0);

  svg.append(svgEl('rect', {
    x: accX0, y: pad.top + 16, width: Math.max(10, x0Px - accX0), height: plotH - 32,
    fill: 'rgba(26, 43, 76, 0.05)', stroke: 'rgba(26, 43, 76, 0.2)', 'stroke-dasharray': '3 3',
  }));
  svg.append(svgEl('text', {
    x: (accX0 + x0Px) * 0.5, y: pad.top + 12,
    'text-anchor': 'middle', fill: '#4a5552', 'font-size': 10.5, 'font-weight': 600,
  }, '加速区 U₁'));

  // 中心轴线 y = 0
  svg.append(svgEl('line', {
    x1: pad.left, y1: yMid, x2: pad.left + plotW, y2: yMid,
    stroke: '#94a3b8', 'stroke-width': 1.1, 'stroke-dasharray': '6 4',
  }));

  // 极板间匀强电场线（2D 定量画布支持展示电场线）
  if (state.showEField && Math.abs(U2) > 1e-6) {
    const fieldCount = 6;
    const downward = U2 > 0;
    for (let i = 1; i <= fieldCount; i += 1) {
      const fx = x0Px + ((xLPx - x0Px) * i) / (fieldCount + 1);
      const yA = yTopPlate + 5;
      const yB = yBotPlate - 5;
      svg.append(svgEl('line', {
        x1: fx, y1: yA, x2: fx, y2: yB,
        stroke: 'rgba(180, 83, 9, 0.35)', 'stroke-width': 1.1,
      }));
      const tipY = downward ? yB : yA;
      const dir = downward ? -1 : 1;
      svg.append(svgEl('path', {
        d: `M ${fx - 3} ${tipY + dir * 5} L ${fx} ${tipY} L ${fx + 3} ${tipY + dir * 5}`,
        fill: 'none', stroke: 'rgba(180, 83, 9, 0.55)', 'stroke-width': 1.2,
      }));
    }
    svg.append(svgEl('text', {
      x: (x0Px + xLPx) * 0.5, y: yTopPlate - 16,
      'text-anchor': 'middle', fill: '#b45309', 'font-size': 10.5, 'font-weight': 600,
    }, `E = ${formatNumber(Math.abs(ev.electricField) / 1000, 2)} kV/m (${downward ? '↓' : '↑'})`));
  }

  // 上下平行偏转极板
  const plateFillUp = U2 > 0 ? '#d97757' : U2 < 0 ? '#6488b8' : '#94a3b8';
  const plateFillDown = U2 > 0 ? '#6488b8' : U2 < 0 ? '#d97757' : '#94a3b8';
  svg.append(svgEl('rect', {
    x: x0Px, y: yTopPlate - 8, width: Math.max(8, xLPx - x0Px), height: 8,
    fill: plateFillUp, rx: 1.5,
  }));
  svg.append(svgEl('rect', {
    x: x0Px, y: yBotPlate, width: Math.max(8, xLPx - x0Px), height: 8,
    fill: plateFillDown, rx: 1.5,
  }));

  // 极板入口 x=0、中点 x=L/2、出口 x=L 刻度线
  const xMidPx = sx(L * 0.5);
  svg.append(svgEl('line', {
    x1: xMidPx, y1: yTopPlate, x2: xMidPx, y2: yBotPlate,
    stroke: 'rgba(26, 43, 76, 0.18)', 'stroke-width': 1, 'stroke-dasharray': '2 3',
  }));

  // 荧光屏
  svg.append(svgEl('line', {
    x1: xScreenPx, y1: pad.top + 8, x2: xScreenPx, y2: pad.top + plotH - 8,
    stroke: '#205749', 'stroke-width': 3.2, 'stroke-linecap': 'round',
  }));
  svg.append(svgEl('text', {
    x: xScreenPx, y: pad.top + 6,
    'text-anchor': 'middle', fill: '#205749', 'font-size': 10.5, 'font-weight': 700,
  }, '荧光屏'));

  // 采样轨迹绘制
  const traj = sampleTrajectory(ev, 48);
  svg.append(svgEl('line', {
    x1: sx(-ev.Lacc), y1: yMid, x2: x0Px, y2: yMid,
    stroke: '#1A2B4C', 'stroke-width': 2.2,
  }));

  const plateD = traj.platePoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(pt.x).toFixed(2)} ${sy(pt.y).toFixed(2)}`)
    .join(' ');
  svg.append(svgEl('path', {
    d: plateD, fill: 'none', stroke: '#205749', 'stroke-width': 2.6, 'stroke-linecap': 'round',
  }));

  if (!ev.hitPlate) {
    // 飞出极板后的匀速直线
    const yExitPx = sy(ev.yExit);
    const yScrPx = sy(ev.yScreen);
    svg.append(svgEl('line', {
      x1: xLPx, y1: yExitPx, x2: xScreenPx, y2: yScrPx,
      stroke: '#1A2B4C', 'stroke-width': 2.3,
    }));

    // 荧光屏打点标记
    svg.append(svgEl('circle', {
      cx: xScreenPx, cy: yScrPx, r: 5,
      fill: '#16a34a', stroke: '#ffffff', 'stroke-width': 1.6,
    }));

    // 速度反向延长线过中点 (L/2, 0)
    if (state.showExtension && ev.hasTangentIntercept) {
      svg.append(svgEl('line', {
        x1: xMidPx, y1: yMid, x2: xLPx, y2: yExitPx,
        stroke: '#b45309', 'stroke-width': 1.8, 'stroke-dasharray': '5 4',
      }));
      // 中点高亮圈
      svg.append(svgEl('circle', {
        cx: xMidPx, cy: yMid, r: 4.5,
        fill: '#fffdf8', stroke: '#b45309', 'stroke-width': 2,
      }));
      const labelOffsetY = ev.yExit >= 0 ? 15 : -10;
      svg.append(svgEl('text', {
        x: xMidPx, y: yMid + labelOffsetY,
        'text-anchor': 'middle', fill: '#b45309', 'font-size': 10.5, 'font-weight': 700,
      }, '中点 (L/2, 0)'));

      // 偏转位移 y 竖直标注线
      if (Math.abs(yExitPx - yMid) > 6) {
        svg.append(svgEl('line', {
          x1: xLPx, y1: yMid, x2: xLPx, y2: yExitPx,
          stroke: '#205749', 'stroke-width': 1.4, 'stroke-dasharray': '2 2',
        }));
        svg.append(svgEl('text', {
          x: xLPx + 8, y: (yMid + yExitPx) * 0.5 + 4,
          fill: '#205749', 'font-size': 10.5, 'font-weight': 700,
        }, `y = ${formatNumber(ev.yExit * 1000, 2)} mm`));
      }

      // 偏转角 θ 标记（置于中轴线避让侧，防止与反向延长线重叠）
      svg.append(svgEl('text', {
        x: xLPx + 8, y: yMid + (ev.yExit >= 0 ? 15 : -8),
        fill: '#b45309', 'font-size': 10.5, 'font-weight': 600,
      }, `θ = ${formatNumber(Math.abs(ev.thetaDeg), 2)}°`));
    }
  } else {
    // 击中极板碰撞高亮标志
    const hitX = sx(ev.xExit);
    const hitY = sy(ev.yExit);
    svg.append(svgEl('circle', {
      cx: hitX, cy: hitY, r: 6.5,
      fill: 'rgba(185, 28, 28, 0.2)', stroke: '#b91c1c', 'stroke-width': 2,
    }));
    svg.append(svgEl('text', {
      x: hitX, y: hitY + (ev.yExit > 0 ? -13 : 18),
      'text-anchor': 'middle', fill: '#b91c1c', 'font-size': 11, 'font-weight': 700,
    }, `碰板停止 x=${formatNumber(ev.xExit * 100, 2)} cm`));
  }

  // 实时粒子位置同步（与 3D 共享时钟）
  if (state.showParticle) {
    const pNorm = clamp(state.flightProgress, 0, 1);
    const st = evaluateParticleAtTime(ev, pNorm * ev.tTotal);
    const px = sx(st.x);
    const py = sy(st.y);
    svg.append(svgEl('circle', {
      cx: px, cy: py, r: 5.5,
      fill: ev.species.id === 'proton' ? '#d97706' : '#10b981',
      stroke: '#1A2B4C', 'stroke-width': 1.5,
    }));
  }

  // 底部 x 轴关键点标注
  const axisY = pad.top + plotH + 16;
  const xMarks = [
    { x: 0, text: '0' },
    { x: L * 0.5, text: 'L/2' },
    { x: L, text: `L=${formatNumber(L * 100, 0)}cm` },
    { x: L + Lscreen, text: `L+L屏` },
  ];
  for (const m of xMarks) {
    const mx = sx(m.x);
    svg.append(svgEl('line', {
      x1: mx, y1: pad.top + plotH, x2: mx, y2: pad.top + plotH + 4,
      stroke: '#6c7673', 'stroke-width': 1,
    }));
    svg.append(svgEl('text', {
      x: mx, y: axisY,
      'text-anchor': 'middle', fill: '#4a5552', 'font-size': 10.5, 'font-family': 'var(--font-mono)',
    }, m.text));
  }

  // 左侧纵轴极限标注
  svg.append(svgEl('text', {
    x: pad.left - 6, y: yTopPlate + 4,
    'text-anchor': 'end', fill: '#6c7673', 'font-size': 10, 'font-family': 'var(--font-mono)',
  }, '+d/2'));
  svg.append(svgEl('text', {
    x: pad.left - 6, y: yMid + 4,
    'text-anchor': 'end', fill: '#6c7673', 'font-size': 10, 'font-family': 'var(--font-mono)',
  }, '0'));
  svg.append(svgEl('text', {
    x: pad.left - 6, y: yBotPlate + 4,
    'text-anchor': 'end', fill: '#6c7673', 'font-size': 10, 'font-family': 'var(--font-mono)',
  }, '-d/2'));

  plotGeometryHost.replaceChildren(svg);
}

function renderRelationPlot() {
  const ev = state.eval;
  const halfDMm = ev.halfD * 1000;
  const rel = sampleRelationCurve(state.params, state.relMode, 72);

  if (state.relMode === 'u1') {
    relPlotTitle.textContent = '偏转位移 |y| 随加速电压 U₁ 变化关系（U₁ 越大初速度越大，偏转越小）';
    const absPts = rel.points.map((pt) => ({ x: pt.x, y: Math.abs(pt.y) }));
    const maxY = Math.max(halfDMm * 1.5, ...absPts.map((pt) => pt.y), 10);
    const clampedMaxY = Math.min(maxY, Math.max(halfDMm * 3.2, 45));
    renderSciPlot(plotRelationHost, {
      width: 660,
      height: 168,
      xDomain: rel.xDomain,
      yDomain: [0, clampedMaxY],
      xLabel: '加速电压 U₁ (V)',
      yLabel: '理想偏转 |y| (mm)',
      hLines: [{ y: halfDMm, color: '#b91c1c', dash: '5 4' }],
      series: [{ points: absPts, color: '#1A2B4C', width: 2.4 }],
      markers: [{ x: ev.params.U1, y: clamp(Math.abs(ev.yIdeal * 1000), 0, clampedMaxY), color: ev.hitPlate ? '#b91c1c' : '#205749' }],
      legend: [
        { label: '|y| ∝ 1/U₁', color: '#1A2B4C' },
        { label: '碰板极限 d/2', color: '#b91c1c', dash: '5 4' },
      ],
    });
    return;
  }

  relPlotTitle.textContent = '偏转位移 y 随偏转电压 U₂ 变化关系（虚线为极板临界 ±d/2）';
  const yAbsMax = Math.max(halfDMm * 1.45, Math.abs(rel.points[0]?.y || 0) * 1.05, 12);
  renderSciPlot(plotRelationHost, {
    width: 660,
    height: 168,
    xDomain: rel.xDomain,
    yDomain: [-yAbsMax, yAbsMax],
    xLabel: '偏转电压 U₂ (V)',
    yLabel: '理想偏转 y (mm)',
    hLines: [
      { y: halfDMm, color: '#b91c1c', dash: '5 4' },
      { y: -halfDMm, color: '#b91c1c', dash: '5 4' },
    ],
    series: [{ points: rel.points, color: '#205749', width: 2.4 }],
    markers: [{ x: ev.params.U2, y: ev.yIdeal * 1000, color: ev.hitPlate ? '#b91c1c' : '#1A2B4C' }],
    legend: [
      { label: 'y ∝ U₂ 线性', color: '#205749' },
      { label: '碰板临界 ±d/2', color: '#b91c1c', dash: '5 4' },
    ],
  });
}

function render2DAll() {
  renderGeometrySVG();
  renderRelationPlot();
}

// ─────────────────────────────────────────────────────────────
// 状态同步、读数与交互事件
// ─────────────────────────────────────────────────────────────
function updateUIReadouts() {
  const ev = state.eval;
  const p = ev.params;

  labelU1.textContent = `${Math.round(p.U1)} V`;
  labelU2.textContent = `${p.U2 > 0 ? '+' : ''}${Math.round(p.U2)} V`;
  labelL.textContent = `${formatNumber(p.L, 2)} m`;
  labelD.textContent = `${formatNumber(p.d, 3)} m`;
  labelLscreen.textContent = `${formatNumber(p.Lscreen, 2)} m`;

  const yMm = ev.yExit * 1000;
  valY.textContent = `${yMm > 0 ? '+' : ''}${formatNumber(yMm, 2)} mm`;
  valY.className = `readout-value tabular-nums ${ev.hitPlate ? 'is-danger' : 'is-highlight'}`;

  valTheta.textContent = `${formatNumber(ev.thetaDeg, 2)}° (${formatNumber(ev.tanTheta, 3)})`;

  if (ev.hitPlate) {
    valYScreen.textContent = `碰板 (${ev.hitDirection === 'upper' ? '上板' : '下板'})`;
    valYScreen.className = 'readout-value tabular-nums is-danger';
  } else {
    const yScrMm = ev.yScreen * 1000;
    valYScreen.textContent = `${yScrMm > 0 ? '+' : ''}${formatNumber(yScrMm, 2)} mm`;
    valYScreen.className = 'readout-value tabular-nums';
  }

  valV0.textContent = `${formatSci(ev.v0, 2)} m/s`;

  // 2D 卡片状态胶囊与定量验算条
  let statusText = '正常射出打屏';
  let statusClass = 'status-chip';
  if (ev.hitPlate) {
    statusText = ev.hitDirection === 'upper' ? '击中上极板 (|y| ≥ d/2)' : '击中下极板 (|y| ≥ d/2)';
    statusClass = 'status-chip is-danger';
  } else if (Math.abs(p.U2) < 1e-6) {
    statusText = 'U₂ = 0 匀速直线穿出';
    statusClass = 'status-chip is-amber';
  }
  badgeState2d.textContent = statusText;
  badgeState2d.className = statusClass;

  vsYIdeal.textContent = `${formatNumber(ev.yIdeal * 1000, 2)} mm`;
  vsXExt.textContent = ev.hasTangentIntercept
    ? `${formatNumber(ev.tangentXIntercept * 100, 2)} cm (L/2)`
    : ev.hitPlate
      ? '已碰板（无出射）'
      : '平行中轴 (θ=0)';

  if (ev.hitPlate) {
    vsEndLabel.textContent = '极板撞击位置 x_hit';
    vsEndVal.textContent = `${formatNumber(ev.xExit * 100, 2)} cm`;
  } else {
    vsEndLabel.textContent = '荧光屏打点偏移 Y';
    vsEndVal.textContent = `${ev.yScreen > 0 ? '+' : ''}${formatNumber(ev.yScreen * 1000, 2)} mm`;
  }
  vsFlight.textContent = `${formatNumber(ev.tInPlate * 1e9, 2)} ns`;
}

function applyParams(next) {
  state.params = { ...state.params, ...next };
  state.eval = evaluateDeflection(state.params);

  // 同步滑块与按钮状态
  sliderU1.value = String(state.params.U1);
  sliderU2.value = String(state.params.U2);
  sliderL.value = String(state.params.L);
  sliderD.value = String(state.params.d);
  sliderLscreen.value = String(state.params.Lscreen);

  spElectron.setAttribute('aria-pressed', String(state.params.species === 'electron'));
  spAnion.setAttribute('aria-pressed', String(state.params.species === 'heavy_anion'));
  spProton.setAttribute('aria-pressed', String(state.params.species === 'proton'));

  sync3DGeometry();
  updateUIReadouts();
  if (state.view === '2d') render2DAll();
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
    render2DAll();
  }
}

// ─────────────────────────────────────────────────────────────
// 主仿真循环（3D/2D 共享仿真时钟）
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();
const REF_V0 = evaluateDeflection(DEFAULT_PARAMS).v0;

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.running) {
    // 动画相对速度随真实 v0 比例合理缩放（钳位防止极慢或过快）
    const speedRatio = clamp(state.eval.v0 / REF_V0, 0.28, 1.85);
    state.flightProgress += (dt * speedRatio) / 2.1;
    if (state.flightProgress > 1.24) {
      state.flightProgress = 0;
    }
    if (state.view === '2d' && state.showParticle) {
      renderGeometrySVG();
    }
  }

  // 更新粒子当前所属运动阶段标签
  const pClamped = clamp(state.flightProgress, 0, 1);
  const particleNow = evaluateParticleAtTime(state.eval, pClamped * state.eval.tTotal);
  const phaseLabelMap = {
    accelerate: '加速区 (U₁)',
    deflect: '偏转区 (类平抛)',
    drift: '漂移区 (匀速)',
    screen: '击中荧光屏',
    hit: '击中极板停止',
  };
  readoutTime.textContent = phaseLabelMap[particleNow.phase] || '仿真中';

  // 更新 3D 粒子束与荧光屏/碰板微闪
  if (stage3d && sceneParts) {
    const { beamDots, spotHalo, hitSpark } = sceneParts;
    const nDots = beamDots.length;
    for (let i = 0; i < nDots; i += 1) {
      const lag = i * 0.06;
      const pDot = (pClamped - lag + 1.24) % 1.24;
      if (pDot > 1.02) {
        beamDots[i].visible = false;
      } else {
        const st = evaluateParticleAtTime(state.eval, clamp(pDot, 0, 1) * state.eval.tTotal);
        beamDots[i].position.set(toSceneX(st.x), toSceneY(st.y), 0);
        beamDots[i].visible = true;
      }
    }

    state.lastSparkPulse += dt * 5.2;
    const pulse = 0.85 + 0.25 * Math.sin(state.lastSparkPulse);
    spotHalo.scale.setScalar(pulse);
    if (hitSpark.visible) {
      hitSpark.scale.setScalar(0.85 + 0.35 * Math.abs(Math.sin(state.lastSparkPulse * 1.4)));
    }

    if (state.view === '3d') stage3d.render();
  }
}

// 事件绑定
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});

btnReset.addEventListener('click', () => {
  state.flightProgress = 0;
  if (!state.running) {
    state.running = true;
    btnPlayPause.textContent = '暂停';
  }
  if (state.view === '2d') renderGeometrySVG();
});

presetNormal.addEventListener('click', () => {
  state.flightProgress = 0;
  applyParams({ U1: 1000, U2: 60, L: 0.1, d: 0.02, Lscreen: 0.15, species: 'electron' });
});
presetHit.addEventListener('click', () => {
  state.flightProgress = 0;
  applyParams({ U1: 1000, U2: 200, L: 0.1, d: 0.02, Lscreen: 0.15, species: 'electron' });
});
presetZero.addEventListener('click', () => {
  state.flightProgress = 0;
  applyParams({ U1: 1000, U2: 0, L: 0.1, d: 0.02, Lscreen: 0.15, species: 'electron' });
});

spElectron.addEventListener('click', () => applyParams({ species: 'electron' }));
spAnion.addEventListener('click', () => applyParams({ species: 'heavy_anion' }));
spProton.addEventListener('click', () => applyParams({ species: 'proton' }));

const syncFromSliders = () => {
  applyParams({
    U1: Number(sliderU1.value),
    U2: Number(sliderU2.value),
    L: Number(sliderL.value),
    d: Number(sliderD.value),
    Lscreen: Number(sliderLscreen.value),
  });
};

sliderU1.addEventListener('input', syncFromSliders);
sliderU2.addEventListener('input', syncFromSliders);
sliderL.addEventListener('input', syncFromSliders);
sliderD.addEventListener('input', syncFromSliders);
sliderLscreen.addEventListener('input', syncFromSliders);

chkExtension.addEventListener('change', () => {
  state.showExtension = chkExtension.checked;
  if (state.view === '2d') renderGeometrySVG();
});
chkEField.addEventListener('change', () => {
  state.showEField = chkEField.checked;
  if (state.view === '2d') renderGeometrySVG();
});
chkParticle.addEventListener('change', () => {
  state.showParticle = chkParticle.checked;
  if (state.view === '2d') renderGeometrySVG();
});

btnRelU2.addEventListener('click', () => {
  state.relMode = 'u2';
  btnRelU2.setAttribute('aria-pressed', 'true');
  btnRelU1.setAttribute('aria-pressed', 'false');
  if (state.view === '2d') renderRelationPlot();
});
btnRelU1.addEventListener('click', () => {
  state.relMode = 'u1';
  btnRelU2.setAttribute('aria-pressed', 'false');
  btnRelU1.setAttribute('aria-pressed', 'true');
  if (state.view === '2d') renderRelationPlot();
});

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-side')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.0, phi: Math.PI * 0.48, radius: 9.6, target: [0.4, 1.55, 0] }));
$('cam-screen')?.addEventListener('click', () => {
  const screenX = toSceneX(state.params.L + state.params.Lscreen);
  stage3d?.setPose({ theta: -1.15, phi: 1.32, radius: 5.2, target: [screenX, SCENE_AXIS_Y, 0] });
});

// 初始化
build3DLab();
applyParams(DEFAULT_PARAMS);
requestAnimationFrame(tick);

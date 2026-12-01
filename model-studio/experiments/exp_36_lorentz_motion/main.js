import { clamp, formatNumber, formatSci } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  PARTICLE_PRESETS,
  PHYSICAL_SECONDS_PER_ANIM_SEC,
  computeCyclotronMetrics,
  evaluateParticleState,
  sampleIsotopeComparison,
  samplePeriodVsB,
  sampleRadiusVsVelocity,
  sampleTrajectory,
} from './physics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// 3D 实验台坐标映射（1 m = 11 场景单位，物理 +x -> +X，物理 +y -> -Z，垂直向外 -> +Y）
const SCENE_SCALE = 11.0;
const SCENE_ORIGIN_Z = 1.25;
const ORBIT_HEIGHT_Y = 1.15;
const MAX_TRAIL_POINTS = 140;

const toSceneX = (xM) => xM * SCENE_SCALE;
const toSceneZ = (yM) => SCENE_ORIGIN_Z - yM * SCENE_SCALE;

const state = {
  params: { ...DEFAULT_PARAMS },
  metrics: computeCyclotronMetrics(DEFAULT_PARAMS),
  view: '3d',
  running: true,
  relMode: 'rv', // 'rv' | 'tb'
  showRadius: true,
  showFullCircle: true,
  showIsotopes: true,
  showRefV: true,
  physTime: 0,
  pauseHold: 0, // 单发到达终点后停留展示时间 (s)
  trail: [],
  last2DRenderTs: 0,
};

const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const modeSpectrometer = $('mode-spectrometer');
const modeBounded = $('mode-bounded');
const modeFull = $('mode-full');
const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');
const presetTextbook = $('preset-textbook');
const presetDoubleV = $('preset-double-v');
const presetCritical = $('preset-critical');

const spProton = $('sp-proton');
const spDeuteron = $('sp-deuteron');
const spTriton = $('sp-triton');
const qPos = $('q-pos');
const qNeg = $('q-neg');
const bOut = $('b-out');
const bIn = $('b-in');

const sliderQm = $('slider-qm');
const sliderV = $('slider-v');
const sliderB = $('slider-b');
const sliderD = $('slider-d');
const rowWidthD = $('row-width-d');

const labelQm = $('label-qm');
const labelV = $('label-v');
const labelB = $('label-b');
const labelD = $('label-d');

const readoutPhase = $('readout-phase');
const valR = $('val-r');
const valT = $('val-t');
const lblReadoutGeo = $('lbl-readout-geo');
const valGeo = $('val-geo');
const lblReadoutTime = $('lbl-readout-time');
const valTime = $('val-time');

const geomTitle = $('geom-title');
const badgeState2d = $('badge-state-2d');
const chkRadius = $('chk-radius');
const chkFullCircle = $('chk-full-circle');
const chkIsotopes = $('chk-isotopes');
const chkRefV = $('chk-ref-v');
const plotGeometryHost = $('plot-geometry');
const plotRelationHost = $('plot-relation');
const relPlotTitle = $('rel-plot-title');
const btnRelRv = $('rel-rv');
const btnRelTb = $('rel-tb');

const vsR = $('vs-r');
const vsT = $('vs-t');
const vsGeoLabel = $('vs-geo-label');
const vsGeoVal = $('vs-geo-val');
const vsTimeLabel = $('vs-time-label');
const vsTimeVal = $('vs-time-val');

// ─────────────────────────────────────────────────────────────
// 3D 实验台场景构建（纯净学术纸感浅色风格，无 ArrowHelper）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function createMagneticFluxNeedle(THREE, matStem, matTip) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.32, 10), matStem);
  g.add(stem);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.19, 12), matTip);
  tip.position.y = 0.72;
  g.add(tip);
  return g;
}

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.36, phi: 0.92, radius: 11.4, target: [0.3, 0.85, 0.15] },
    minDistance: 3.5,
    maxDistance: 24.0,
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

  // 1. 实验台底板与坐标网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(13.6, 0.32, 10.6),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0, -0.16, 0.2);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(13.0, 22, 0xcbc4b4, 0xdad4c6);
  grid.position.set(0, 0.005, 0.2);
  scene.add(grid);

  // 2. 电磁铁下磁极底座与铜绕组（铺于台面，中心覆盖偏转区）
  const yokeMat = new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.45, metalness: 0.32 });
  const coilMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.38, metalness: 0.48 });

  const lowerPole = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.34, 7.6), yokeMat);
  lowerPole.position.set(0, 0.17, -0.8);
  lowerPole.receiveShadow = true;
  lowerPole.castShadow = true;
  scene.add(lowerPole);

  const lowerCoil = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.18, 7.9), coilMat);
  lowerCoil.position.set(0, 0.1, -0.8);
  scene.add(lowerCoil);

  // 开放式上极框（四周金属方框 + 玻璃极窗，不遮挡俯视视线）
  const upperFrameGroup = new THREE.Group();
  upperFrameGroup.position.set(0, 2.08, -0.8);
  const frameBarThick = 0.22;
  const fw = 10.8;
  const fd = 7.6;
  const makeBar = (w, h, d, x, z) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), yokeMat);
    bar.position.set(x, 0, z);
    bar.castShadow = true;
    upperFrameGroup.add(bar);
  };
  makeBar(fw, 0.18, frameBarThick, 0, fd * 0.5);
  makeBar(fw, 0.18, frameBarThick, 0, -fd * 0.5);
  makeBar(frameBarThick, 0.18, fd, -fw * 0.5, 0);
  makeBar(frameBarThick, 0.18, fd, fw * 0.5, 0);

  const pillarOffsets = [
    [-fw * 0.48, -fd * 0.48],
    [fw * 0.48, -fd * 0.48],
    [-fw * 0.48, fd * 0.48],
    [fw * 0.48, fd * 0.48],
  ];
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.5 });
  for (const [px, pz] of pillarOffsets) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.78, 16), pillarMat);
    pillar.position.set(px, -0.92, pz);
    pillar.castShadow = true;
    upperFrameGroup.add(pillar);
  }
  scene.add(upperFrameGroup);

  // 3. 动态有界/无界磁场区半透明空间框（随 fieldMode 与 d 变化）
  const chamberMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.16,
    roughness: 0.1,
    depthWrite: false,
  });
  const chamberBox = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.45, 6.2), chamberMat);
  chamberBox.position.set(0, ORBIT_HEIGHT_Y, -1.85);
  scene.add(chamberBox);

  const farBoundaryBar = new THREE.Mesh(
    new THREE.BoxGeometry(10.3, 0.14, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x205749, emissive: 0x0f766e, emissiveIntensity: 0.25 }),
  );
  farBoundaryBar.position.set(0, ORBIT_HEIGHT_Y, -0.5);
  scene.add(farBoundaryBar);

  // 4. 匀强磁场方向指示针阵列（静态空间场线柱，不叠加在运动粒子上）
  const fluxNeedles = [];
  const stemMat = new THREE.MeshStandardMaterial({
    color: 0x205749,
    transparent: true,
    opacity: 0.34,
    roughness: 0.3,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x205749,
    transparent: true,
    opacity: 0.55,
    roughness: 0.25,
  });
  const needleCols = [-3.8, -1.9, 0, 1.9, 3.8];
  const needleRows = [-3.2, -1.3, 0.4];
  for (const nx of needleCols) {
    for (const nz of needleRows) {
      const needle = createMagneticFluxNeedle(THREE, stemMat, tipMat);
      needle.position.set(nx, ORBIT_HEIGHT_Y, nz);
      scene.add(needle);
      fluxNeedles.push(needle);
    }
  }

  // 5. 质谱仪照相底片探测条 + 窄缝准直器 S3
  const filmGroup = new THREE.Group();
  filmGroup.position.set(0, ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z);
  const filmBoard = new THREE.Mesh(
    new THREE.BoxGeometry(10.4, 0.62, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.2 }),
  );
  filmBoard.position.set(0, 0, 0.06);
  filmBoard.castShadow = true;
  filmGroup.add(filmBoard);

  // 底片中心狭缝开口高亮块
  const slitPlateL = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.72, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.6, roughness: 0.3 }),
  );
  slitPlateL.position.set(-0.32, 0, 0.06);
  filmGroup.add(slitPlateL);
  const slitPlateR = slitPlateL.clone();
  slitPlateR.position.set(0.32, 0, 0.06);
  filmGroup.add(slitPlateR);

  // 刻度标尺线
  for (let i = -5; i <= 5; i += 1) {
    if (i === 0) continue;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.18, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
    );
    tick.position.set(i * 1.0, 0.22, 0.06);
    filmGroup.add(tick);
  }
  scene.add(filmGroup);

  // 离子源加速发射管道（位于狭缝前侧）
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0, ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z + 1.05);
  const gunTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 1.75, 20),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.45, roughness: 0.35 }),
  );
  gunTube.rotation.x = Math.PI / 2;
  gunTube.castShadow = true;
  gunGroup.add(gunTube);
  const gunPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 1.05, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
  );
  gunPedestal.position.set(0, -0.62, 0.05);
  gunPedestal.castShadow = true;
  gunGroup.add(gunPedestal);
  scene.add(gunGroup);

  // 6. 理论轨道虚线（主粒子）与同位素对比细线（质谱仪模式）
  const theoryPts = new Float32Array(128 * 3);
  const theoryGeo = new THREE.BufferGeometry();
  theoryGeo.setAttribute('position', new THREE.BufferAttribute(theoryPts, 3));
  const theoryLine = new THREE.Line(
    theoryGeo,
    new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: 0.18, gapSize: 0.12 }),
  );
  scene.add(theoryLine);

  const exitRayPts = new Float32Array(2 * 3);
  const exitRayGeo = new THREE.BufferGeometry();
  exitRayGeo.setAttribute('position', new THREE.BufferAttribute(exitRayPts, 3));
  const exitRayLine = new THREE.Line(
    exitRayGeo,
    new THREE.LineDashedMaterial({ color: 0xb45309, dashSize: 0.16, gapSize: 0.1 }),
  );
  scene.add(exitRayLine);

  // 同位素对比轨道 + 照相底片荧光打点斑
  const isotopeLines = {};
  const isotopeSpots = {};
  for (const preset of Object.values(PARTICLE_PRESETS)) {
    const pts = new Float32Array(60 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: preset.colorHex, transparent: true, opacity: 0.42 }),
    );
    scene.add(line);
    isotopeLines[preset.key] = line;

    const spot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.04, 20),
      new THREE.MeshStandardMaterial({
        color: preset.colorHex,
        emissive: preset.colorHex,
        emissiveIntensity: 0.85,
      }),
    );
    spot.rotation.x = Math.PI / 2;
    spot.position.set(0, ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z + 0.005);
    scene.add(spot);
    isotopeSpots[preset.key] = spot;
  }

  // 主粒子活动轨迹尾迹线
  const trailPts = new Float32Array(MAX_TRAIL_POINTS * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPts, 3));
  trailGeo.setDrawRange(0, 0);
  const trailMat = new THREE.LineBasicMaterial({ color: 0xd97706 });
  const trailLine = new THREE.Line(trailGeo, trailMat);
  scene.add(trailLine);

  // 主运动带电粒子球体 + 晕环
  const particleMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xd97706,
    emissiveIntensity: 0.6,
    roughness: 0.22,
  });
  const particleMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 22, 22), particleMat);
  particleMesh.castShadow = true;
  scene.add(particleMesh);

  const haloMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 18, 18),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  particleMesh.add(haloMesh);

  // 主粒子在底片上的实时显影亮斑
  const mainFilmSpot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.05, 22),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 1.0 }),
  );
  mainFilmSpot.rotation.x = Math.PI / 2;
  scene.add(mainFilmSpot);

  sceneParts = {
    chamberBox,
    farBoundaryBar,
    fluxNeedles,
    stemMat,
    tipMat,
    filmGroup,
    theoryLine,
    exitRayLine,
    isotopeLines,
    isotopeSpots,
    trailLine,
    trailMat,
    particleMesh,
    particleMat,
    haloMesh,
    mainFilmSpot,
  };

  sync3DGeometryFromParams();
}

function sync3DGeometryFromParams() {
  if (!stage3d || !sceneParts) return;
  const m = state.metrics;
  const p = state.params;

  // 1. 磁场区盒体与边界栏同步
  const { chamberBox, farBoundaryBar, filmGroup, fluxNeedles, stemMat, tipMat } = sceneParts;
  if (p.fieldMode === 'bounded') {
    const depthScene = Math.max(0.3, p.d * SCENE_SCALE);
    chamberBox.scale.set(1, 1, depthScene / 6.2);
    chamberBox.position.set(0, ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z - depthScene * 0.5);
    farBoundaryBar.visible = true;
    farBoundaryBar.position.set(0, ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z - depthScene);
    filmGroup.visible = true;
  } else if (p.fieldMode === 'spectrometer') {
    chamberBox.scale.set(1, 1, 1);
    chamberBox.position.set(0, ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z - 3.1);
    farBoundaryBar.visible = false;
    filmGroup.visible = true;
  } else {
    chamberBox.scale.set(1, 1, 1.24);
    chamberBox.position.set(0, ORBIT_HEIGHT_Y, -0.55);
    farBoundaryBar.visible = false;
    filmGroup.visible = false;
  }

  // 2. 磁场方向箭头柱朝向与强度透明度
  const bAlpha = clamp(0.2 + (p.B / 0.5) * 0.5, 0.2, 0.72);
  stemMat.opacity = bAlpha * 0.65;
  tipMat.opacity = bAlpha;
  const rotZ = p.bDir > 0 ? 0 : Math.PI;
  for (const needle of fluxNeedles) {
    needle.rotation.z = rotZ;
    if (p.fieldMode === 'bounded') {
      const zMin = SCENE_ORIGIN_Z - p.d * SCENE_SCALE + 0.15;
      needle.visible = needle.position.z <= SCENE_ORIGIN_Z - 0.15 && needle.position.z >= zMin;
    } else if (p.fieldMode === 'spectrometer') {
      needle.visible = needle.position.z <= SCENE_ORIGIN_Z - 0.15;
    } else {
      needle.visible = true;
    }
  }

  // 3. 粒子与尾迹色彩（正电暖琥珀 / 负电青绿）
  const colorHex = p.qSign > 0 ? 0xd97706 : 0x0f766e;
  sceneParts.particleMat.color.setHex(colorHex);
  sceneParts.particleMat.emissive.setHex(colorHex);
  sceneParts.haloMesh.material.color.setHex(p.qSign > 0 ? 0xfbbf24 : 0x2dd4bf);
  sceneParts.trailMat.color.setHex(colorHex);

  // 4. 理论轨迹线更新
  const { arcPoints, exitRayPoints } = sampleTrajectory(p, 110);
  const tAttr = sceneParts.theoryLine.geometry.getAttribute('position');
  const count = Math.min(arcPoints.length, tAttr.count);
  for (let i = 0; i < count; i += 1) {
    tAttr.setXYZ(i, toSceneX(arcPoints[i].x), ORBIT_HEIGHT_Y, toSceneZ(arcPoints[i].y));
  }
  tAttr.needsUpdate = true;
  sceneParts.theoryLine.geometry.setDrawRange(0, count);
  sceneParts.theoryLine.computeLineDistances();

  if (exitRayPoints.length >= 2) {
    const rAttr = sceneParts.exitRayLine.geometry.getAttribute('position');
    rAttr.setXYZ(0, toSceneX(exitRayPoints[0].x), ORBIT_HEIGHT_Y, toSceneZ(exitRayPoints[0].y));
    rAttr.setXYZ(1, toSceneX(exitRayPoints[1].x), ORBIT_HEIGHT_Y, toSceneZ(exitRayPoints[1].y));
    rAttr.needsUpdate = true;
    sceneParts.exitRayLine.geometry.setDrawRange(0, 2);
    sceneParts.exitRayLine.computeLineDistances();
    sceneParts.exitRayLine.visible = true;
  } else {
    sceneParts.exitRayLine.visible = false;
  }

  // 5. 同位素对照轨迹与底片荧光斑
  const showIso = p.fieldMode === 'spectrometer' && state.showIsotopes;
  const isotopes = sampleIsotopeComparison(p, 52);
  for (const item of isotopes) {
    const line = sceneParts.isotopeLines[item.preset.key];
    const spot = sceneParts.isotopeSpots[item.preset.key];
    line.visible = showIso;
    spot.visible = showIso;
    if (showIso) {
      const attr = line.geometry.getAttribute('position');
      const n = Math.min(item.arcPoints.length, attr.count);
      for (let i = 0; i < n; i += 1) {
        attr.setXYZ(i, toSceneX(item.arcPoints[i].x), ORBIT_HEIGHT_Y, toSceneZ(item.arcPoints[i].y));
      }
      attr.needsUpdate = true;
      line.geometry.setDrawRange(0, n);
      spot.position.set(toSceneX(item.metrics.filmHitX), ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z - 0.01);
    }
  }

  sceneParts.mainFilmSpot.visible = p.fieldMode === 'spectrometer';
  sceneParts.mainFilmSpot.position.set(toSceneX(m.filmHitX), ORBIT_HEIGHT_Y, SCENE_ORIGIN_Z - 0.015);
}

// ─────────────────────────────────────────────────────────────
// 2D 定量视图构建：等比例 SVG 几何圆心图 + renderSciPlot 规律曲线
// ─────────────────────────────────────────────────────────────
function svgEl(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function render2DGeometry(particleState) {
  const W = 680;
  const H = 335;
  const m = state.metrics;
  const p = state.params;

  // 计算 1:1 等比例视窗范围（m）
  let maxSpanX = Math.max(0.28, m.radius * 2.35);
  if (p.fieldMode === 'spectrometer' && state.showIsotopes) {
    const isotopes = sampleIsotopeComparison(p, 24);
    const maxR = Math.max(...isotopes.map((it) => it.metrics.radius));
    maxSpanX = Math.max(maxSpanX, maxR * 2.25);
  }
  const refVMetrics = computeCyclotronMetrics({ ...p, v_1e6: 2.0 });
  if (state.showRefV) {
    maxSpanX = Math.max(maxSpanX, refVMetrics.radius * 2.2);
  }

  // 确定 xMin, xMax 与 yMin, yMax（保持正圆 1:1 比例）
  const needLeft = m.turnSign < 0;
  const xMinPhys = needLeft ? -maxSpanX : -Math.max(0.10, maxSpanX * 0.25);
  const xMaxPhys = needLeft ? Math.max(0.10, maxSpanX * 0.25) : maxSpanX;

  let yMinPhys = -0.06;
  let yMaxPhys = Math.max(0.22, m.radius * 1.32);
  if (p.fieldMode === 'full') {
    yMinPhys = -Math.max(0.14, m.radius * 1.24);
  } else if (p.fieldMode === 'bounded') {
    yMaxPhys = Math.max(p.d * 1.55, m.radius * 1.28, 0.22);
    yMinPhys = -0.07;
  } else if (state.showIsotopes) {
    const isotopes = sampleIsotopeComparison(p, 12);
    const maxIsoR = Math.max(...isotopes.map((it) => it.metrics.radius));
    yMaxPhys = Math.max(yMaxPhys, maxIsoR * 1.2);
  }
  if (state.showFullCircle && p.fieldMode !== 'full') {
    yMinPhys = Math.min(yMinPhys, -m.radius * 1.12);
  }

  const pad = { top: 26, right: 24, bottom: 32, left: 42 };
  const availW = W - pad.left - pad.right;
  const availH = H - pad.top - pad.bottom;
  const spanX = Math.max(0.1, xMaxPhys - xMinPhys);
  const spanY = Math.max(0.1, yMaxPhys - yMinPhys);
  const pxPerM = Math.min(availW / spanX, availH / spanY);

  const usedW = spanX * pxPerM;
  const usedH = spanY * pxPerM;
  const offX = pad.left + (availW - usedW) * 0.5;
  const offY = pad.top + (availH - usedH) * 0.5;

  const px = (x) => offX + (x - xMinPhys) * pxPerM;
  const py = (y) => offY + (yMaxPhys - y) * pxPerM;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': '带电粒子在匀强磁场中圆周运动 2D 定量几何视图',
  });

  // 裁剪区
  const defs = svgEl('defs');
  const clip = svgEl('clipPath', { id: 'lorentz-2d-clip' });
  clip.append(svgEl('rect', { x: pad.left - 8, y: pad.top - 8, width: availW + 16, height: availH + 16 }));
  defs.append(clip);
  svg.append(defs);

  // 背景纸面框
  svg.append(svgEl('rect', {
    x: pad.left - 8,
    y: pad.top - 8,
    width: availW + 16,
    height: availH + 16,
    rx: 6,
    fill: '#faf9f4',
    stroke: '#d8d4c7',
    'stroke-width': 1,
  }));

  const content = svgEl('g', { 'clip-path': 'url(#lorentz-2d-clip)' });

  // 1. 匀强磁场区域阴影与 × / • 阵列
  const fieldTopY = p.fieldMode === 'bounded' ? py(p.d) : pad.top - 8;
  const fieldBotY = p.fieldMode === 'full' ? pad.top + availH + 8 : py(0);
  const fieldH = Math.max(0, fieldBotY - fieldTopY);

  content.append(svgEl('rect', {
    x: pad.left - 8,
    y: fieldTopY,
    width: availW + 16,
    height: fieldH,
    fill: '#e6f0ec',
    opacity: 0.52,
  }));

  const stepPx = 44;
  for (let gx = pad.left + 16; gx <= pad.left + availW - 10; gx += stepPx) {
    for (let gy = fieldTopY + 18; gy <= fieldBotY - 12; gy += stepPx) {
      if (p.bDir < 0) {
        // ⊗ 向里
        content.append(svgEl('circle', { cx: gx, cy: gy, r: 5.5, fill: 'none', stroke: '#88a39a', 'stroke-width': 1 }));
        content.append(svgEl('line', { x1: gx - 3.4, y1: gy - 3.4, x2: gx + 3.4, y2: gy + 3.4, stroke: '#88a39a', 'stroke-width': 1.1 }));
        content.append(svgEl('line', { x1: gx - 3.4, y1: gy + 3.4, x2: gx + 3.4, y2: gy - 3.4, stroke: '#88a39a', 'stroke-width': 1.1 }));
      } else {
        // ⊙ 向外
        content.append(svgEl('circle', { cx: gx, cy: gy, r: 5.5, fill: 'none', stroke: '#88a39a', 'stroke-width': 1 }));
        content.append(svgEl('circle', { cx: gx, cy: gy, r: 1.8, fill: '#5b7a70' }));
      }
    }
  }

  // 2. 边界线（y = 0 底片/下边界，y = d 上边界）
  if (p.fieldMode !== 'full') {
    const y0Px = py(0);
    content.append(svgEl('line', {
      x1: pad.left - 8, y1: y0Px, x2: pad.left + availW + 8, y2: y0Px,
      stroke: '#1A2B4C', 'stroke-width': p.fieldMode === 'spectrometer' ? 2.6 : 1.6,
    }));
    content.append(svgEl('text', {
      x: pad.left + 4, y: y0Px + 14,
      fill: '#1A2B4C', 'font-size': 11, 'font-weight': 600,
    }, p.fieldMode === 'spectrometer' ? '照相底片 (y = 0)' : '磁场下边界 (y = 0)'));
  }

  if (p.fieldMode === 'bounded') {
    const ydPx = py(p.d);
    content.append(svgEl('line', {
      x1: pad.left - 8, y1: ydPx, x2: pad.left + availW + 8, y2: ydPx,
      stroke: '#205749', 'stroke-width': 1.8, 'stroke-dasharray': '6 4',
    }));
    content.append(svgEl('text', {
      x: pad.left + 4, y: ydPx - 6,
      fill: '#205749', 'font-size': 11, 'font-weight': 600,
    }, `磁场上边界 y = d = ${formatNumber(p.d, 3)} m`));

    // 左侧宽度标尺 d
    const rulerX = pad.left + 12;
    content.append(svgEl('line', { x1: rulerX, y1: py(0), x2: rulerX, y2: ydPx, stroke: '#205749', 'stroke-width': 1.4 }));
    content.append(svgEl('text', {
      x: rulerX + 5, y: (py(0) + ydPx) * 0.5 + 4,
      fill: '#205749', 'font-size': 11, 'font-weight': 700,
    }, `d`));
  }

  // 3. 典型初速 v0 = 2.0×10^6 参考圆（方便验证速度加倍半径加倍）
  if (state.showRefV && Math.abs(p.v_1e6 - 2.0) > 0.05) {
    content.append(svgEl('circle', {
      cx: px(refVMetrics.centerX),
      cy: py(refVMetrics.centerY),
      r: refVMetrics.radius * pxPerM,
      fill: 'none',
      stroke: '#94a3b8',
      'stroke-width': 1.2,
      'stroke-dasharray': '3 4',
    }));
    content.append(svgEl('text', {
      x: px(refVMetrics.centerX),
      y: py(refVMetrics.radius) - 5,
      'text-anchor': 'middle',
      fill: '#64748b',
      'font-size': 10.5,
    }, `参考圆(v₀=2×10⁶)`));
  }

  // 4. 完整理论轨迹圆
  if (state.showFullCircle) {
    content.append(svgEl('circle', {
      cx: px(m.centerX),
      cy: py(m.centerY),
      r: m.radius * pxPerM,
      fill: 'none',
      stroke: '#64748b',
      'stroke-width': 1.4,
      'stroke-dasharray': '5 4',
    }));
  }

  // 5. 质谱仪同位素对照弧线与底片落点
  if (p.fieldMode === 'spectrometer' && state.showIsotopes) {
    const isotopes = sampleIsotopeComparison(p, 48);
    for (const item of isotopes) {
      const dPath = item.arcPoints
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${px(pt.x).toFixed(1)} ${py(pt.y).toFixed(1)}`)
        .join(' ');
      content.append(svgEl('path', {
        d: dPath,
        fill: 'none',
        stroke: item.preset.color,
        'stroke-width': 1.5,
        opacity: 0.55,
      }));
      const hitPx = px(item.metrics.filmHitX);
      const hitPy = py(0);
      content.append(svgEl('circle', {
        cx: hitPx, cy: hitPy, r: 4,
        fill: item.preset.color, stroke: '#ffffff', 'stroke-width': 1.2,
      }));
      content.append(svgEl('text', {
        x: hitPx, y: hitPy + 24,
        'text-anchor': 'middle',
        fill: item.preset.color,
        'font-size': 10.5,
        'font-weight': 700,
      }, item.preset.shortLabel));
    }
  }

  // 6. 主粒子理论轨道路段 + 已飞行实线轨迹
  const { arcPoints, exitRayPoints } = sampleTrajectory(p, 88);
  const fullPathD = arcPoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${px(pt.x).toFixed(1)} ${py(pt.y).toFixed(1)}`)
    .join(' ');
  content.append(svgEl('path', {
    d: fullPathD,
    fill: 'none',
    stroke: p.qSign > 0 ? '#d97706' : '#0f766e',
    'stroke-width': 1.7,
    opacity: 0.35,
  }));

  if (exitRayPoints.length >= 2) {
    content.append(svgEl('line', {
      x1: px(exitRayPoints[0].x), y1: py(exitRayPoints[0].y),
      x2: px(exitRayPoints[1].x), y2: py(exitRayPoints[1].y),
      stroke: '#b45309', 'stroke-width': 1.8, 'stroke-dasharray': '5 3',
    }));
  }

  // 实时已走过的高亮实线轨迹
  const activeColor = p.qSign > 0 ? '#d97706' : '#0f766e';
  if (state.trail.length >= 2) {
    const trailD = state.trail
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${px(pt.x).toFixed(1)} ${py(pt.y).toFixed(1)}`)
      .join(' ');
    content.append(svgEl('path', {
      d: trailD,
      fill: 'none',
      stroke: activeColor,
      'stroke-width': 2.8,
      'stroke-linecap': 'round',
    }));
  }

  // 7. 圆心 O'、半径 R 与有界偏转角 θ 几何标注
  const cxPx = px(m.centerX);
  const cyPx = py(m.centerY);
  if (state.showRadius) {
    // 入射半径线 O -> O'
    content.append(svgEl('line', {
      x1: px(0), y1: py(0), x2: cxPx, y2: cyPx,
      stroke: '#1A2B4C', 'stroke-width': 1.2, 'stroke-dasharray': '3 3',
    }));

    // 连接圆心 O' 到特征点（有界模式连出射点以清晰体现偏转角 θ；否则连当前粒子或顶端）
    const targetPt = p.fieldMode === 'bounded'
      ? { x: m.exitX, y: m.exitY }
      : particleState.inField
        ? { x: particleState.x, y: particleState.y }
        : { x: m.centerX, y: m.radius };

    content.append(svgEl('line', {
      x1: cxPx, y1: cyPx, x2: px(targetPt.x), y2: py(targetPt.y),
      stroke: '#1A2B4C', 'stroke-width': 1.7,
    }));

    // 半径文字标注在连线中点附近
    const midX = (cxPx + px(targetPt.x)) * 0.5;
    const midY = (cyPx + py(targetPt.y)) * 0.5;
    content.append(svgEl('text', {
      x: midX + (m.turnSign > 0 ? 6 : -6),
      y: midY - 6,
      'text-anchor': m.turnSign > 0 ? 'start' : 'end',
      fill: '#1A2B4C',
      'font-size': 11.5,
      'font-weight': 700,
    }, `R = ${formatNumber(m.radius, 4)} m`));

    // 圆心 O' 十字与圆点
    content.append(svgEl('circle', { cx: cxPx, cy: cyPx, r: 3.6, fill: '#1A2B4C' }));
    content.append(svgEl('text', {
      x: cxPx + (m.turnSign > 0 ? 7 : -7),
      y: cyPx - 6,
      'text-anchor': m.turnSign > 0 ? 'start' : 'end',
      fill: '#1A2B4C',
      'font-size': 11.5,
      'font-weight': 700,
    }, `O′`));

    // 有界磁场圆心角/偏转角 θ 扇形小弧
    if (p.fieldMode === 'bounded') {
      const arcR = Math.min(34, m.radius * pxPerM * 0.38);
      const startAng = m.turnSign > 0 ? Math.PI : 0; // O' 指向 O(0,0) 的屏幕角
      const endAng = Math.atan2(py(m.exitY) - cyPx, px(m.exitX) - cxPx);
      const sx = cxPx + arcR * Math.cos(startAng);
      const sy = cyPx + arcR * Math.sin(startAng);
      const ex = cxPx + arcR * Math.cos(endAng);
      const ey = cyPx + arcR * Math.sin(endAng);
      const sweep = m.turnSign > 0 ? 1 : 0;
      content.append(svgEl('path', {
        d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${arcR} ${arcR} 0 0 ${sweep} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
        fill: 'none',
        stroke: '#b45309',
        'stroke-width': 2.0,
      }));
      const midAng = m.turnSign > 0 ? Math.PI + m.deflectionAngleRad * 0.5 : -m.deflectionAngleRad * 0.5;
      content.append(svgEl('text', {
        x: cxPx + (arcR + 14) * Math.cos(midAng),
        y: cyPx + (arcR + 14) * Math.sin(midAng) + 4,
        'text-anchor': 'middle',
        fill: '#b45309',
        'font-size': 11.5,
        'font-weight': 700,
      }, `θ=${formatNumber(m.deflectionAngleDeg, 1)}°`));
    }
  }

  // 8. 狭缝入射点 O(0,0) 与初速度箭头指示（仅 2D 纸面几何示意图）
  content.append(svgEl('circle', { cx: px(0), cy: py(0), r: 3.5, fill: '#205749' }));
  content.append(svgEl('line', {
    x1: px(0), y1: py(0), x2: px(0), y2: py(0) - 24,
    stroke: '#205749', 'stroke-width': 2,
  }));
  content.append(svgEl('polygon', {
    points: `${px(0)},${py(0) - 29} ${px(0) - 4},${py(0) - 21} ${px(0) + 4},${py(0) - 21}`,
    fill: '#205749',
  }));
  content.append(svgEl('text', {
    x: px(0) + 6, y: py(0) - 18,
    fill: '#205749', 'font-size': 11, 'font-weight': 700,
  }, 'v₀'));

  // 9. 实时粒子光点
  content.append(svgEl('circle', {
    cx: px(particleState.x),
    cy: py(particleState.y),
    r: 5.5,
    fill: activeColor,
    stroke: '#ffffff',
    'stroke-width': 1.8,
  }));

  svg.append(content);

  // 右上角简要物理摘要角标
  svg.append(svgEl('text', {
    x: pad.left + availW,
    y: pad.top + 8,
    'text-anchor': 'end',
    fill: '#4a5552',
    'font-size': 11,
    'font-weight': 600,
  }, `T = ${formatSci(m.period, 3)} s · B = ${formatNumber(p.B, 2)} T (${p.bDir > 0 ? '⊙向外' : '⊗向里'})`));

  plotGeometryHost.replaceChildren(svg);
}

function render2DRelation() {
  const p = state.params;
  const m = state.metrics;

  if (state.relMode === 'rv') {
    relPlotTitle.textContent = '轨道半径 R 随速率 v 线性变化（且周期 T 与 v 无关保持恒定）';
    const pts = sampleRadiusVsVelocity(p, 0.5, 5.0, 40);
    const maxR = Math.max(0.25, pts[pts.length - 1].y * 1.12);
    renderSciPlot(plotRelationHost, {
      width: 660,
      height: 195,
      xDomain: [0.5, 5.0],
      yDomain: [0, maxR],
      xLabel: '入射速率 v (×10⁶ m/s)',
      yLabel: '轨道半径 R (m)',
      vLines: [{ x: p.v_1e6, color: '#205749', label: `当前 v=${formatNumber(p.v_1e6, 2)}` }],
      hLines: [{ y: m.radius, color: '#b45309', dash: '4 4' }],
      series: [{ points: pts, color: '#1A2B4C', width: 2.4 }],
      markers: [{ x: p.v_1e6, y: m.radius, color: '#d97706', radius: 5 }],
      legend: [
        { label: `R = mv/(qB) 线性`, color: '#1A2B4C' },
        { label: `恒定周期 T = ${formatSci(m.period, 3)} s`, color: '#b45309', dash: '4 4' },
      ],
    });
  } else {
    relPlotTitle.textContent = '运动周期 T 随磁感应强度 B 变化关系（T = 2πm/(qB) 反比曲线）';
    const pts = samplePeriodVsB(p, 0.05, 0.50, 48);
    const maxT1e7 = Math.max(4.0, Math.min(25, pts[0].y * 1.05));
    renderSciPlot(plotRelationHost, {
      width: 660,
      height: 195,
      xDomain: [0.05, 0.50],
      yDomain: [0, maxT1e7],
      xLabel: '磁感应强度 B (T)',
      yLabel: '周期 T (×10⁻⁷ s)',
      vLines: [{ x: p.B, color: '#205749', label: `B=${formatNumber(p.B, 2)} T` }],
      series: [{ points: pts, color: '#205749', width: 2.4 }],
      markers: [{ x: p.B, y: m.period * 1e7, color: '#d97706', radius: 5 }],
      legend: [{ label: 'T = 2πm/(qB)', color: '#205749' }],
    });
  }
}

// ─────────────────────────────────────────────────────────────
// 状态同步、读数与主循环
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
    const st = evaluateParticleState(state.params, state.physTime);
    render2DGeometry(st);
    render2DRelation();
  }
}

function resetFlight() {
  state.physTime = 0;
  state.pauseHold = 0;
  const st0 = evaluateParticleState(state.params, 0);
  state.trail = [{ x: st0.x, y: st0.y }];
  updateReadouts(st0);
  if (state.view === '2d') render2DGeometry(st0);
}

function syncUIState() {
  const p = state.params;
  state.metrics = computeCyclotronMetrics(p);
  const m = state.metrics;

  // 分段按钮状态
  modeSpectrometer.setAttribute('aria-pressed', String(p.fieldMode === 'spectrometer'));
  modeBounded.setAttribute('aria-pressed', String(p.fieldMode === 'bounded'));
  modeFull.setAttribute('aria-pressed', String(p.fieldMode === 'full'));

  spProton.setAttribute('aria-pressed', String(p.species === 'proton'));
  spDeuteron.setAttribute('aria-pressed', String(p.species === 'deuteron'));
  spTriton.setAttribute('aria-pressed', String(p.species === 'triton'));

  qPos.setAttribute('aria-pressed', String(p.qSign > 0));
  qNeg.setAttribute('aria-pressed', String(p.qSign < 0));
  bOut.setAttribute('aria-pressed', String(p.bDir > 0));
  bIn.setAttribute('aria-pressed', String(p.bDir < 0));

  rowWidthD.classList.toggle('is-dimmed', p.fieldMode !== 'bounded');
  sliderD.disabled = p.fieldMode !== 'bounded';

  // 滑块值与标签
  sliderQm.value = String(p.qOverM_1e7);
  sliderV.value = String(p.v_1e6);
  sliderB.value = String(p.B);
  sliderD.value = String(p.d);

  labelQm.textContent = `${formatNumber(p.qOverM_1e7, 2)}×10⁷ C/kg`;
  labelV.textContent = `${formatNumber(p.v_1e6, 2)}×10⁶ m/s`;
  labelB.textContent = `${formatNumber(p.B, 2)} T`;
  labelD.textContent = `${formatNumber(p.d, 3)} m`;

  // 2D 状态角标
  if (p.fieldMode === 'spectrometer') {
    badgeState2d.textContent = '质谱仪半圆打点 (2R)';
    geomTitle.textContent = '2D 质谱仪圆周轨迹、圆心 O′ 与底片落点分布';
  } else if (p.fieldMode === 'bounded') {
    badgeState2d.textContent = m.exitsFarBoundary
      ? `穿出上边界 · θ = ${formatNumber(m.deflectionAngleDeg, 1)}°`
      : '未穿出上边界 · 180° 半圆回旋';
    geomTitle.textContent = '2D 有界磁场圆弧、圆心 O′ 与偏转角 θ 几何图';
  } else {
    badgeState2d.textContent = '无界匀强磁场 · 连续圆周';
    geomTitle.textContent = '2D 匀强磁场匀速圆周轨迹、圆心 O′ 与半径 R';
  }

  sync3DGeometryFromParams();
  resetFlight();
  if (state.view === '2d') {
    render2DRelation();
  }
}

function updateReadouts(particleState) {
  const m = state.metrics;
  const p = state.params;

  readoutPhase.textContent = particleState.phaseLabel;
  valR.textContent = `${formatNumber(m.radius, 4)} m`;
  valT.textContent = `${formatSci(m.period, 3)} s`;

  vsR.textContent = `${formatNumber(m.radius, 4)} m`;
  vsT.textContent = `${formatSci(m.period, 3)} s`;

  if (p.fieldMode === 'bounded') {
    lblReadoutGeo.textContent = '磁场偏转角 θ';
    valGeo.textContent = `${formatNumber(m.deflectionAngleDeg, 1)}° (${formatNumber(m.deflectionAngleRad, 3)} rad)`;
    lblReadoutTime.textContent = '磁场内时间 tB';
    valTime.textContent = `${formatSci(m.timeInBoundedField, 3)} s`;

    vsGeoLabel.textContent = m.exitsFarBoundary ? '偏转角 θ = arcsin(d/R)' : '临界未穿出 (R ≤ d)';
    vsGeoVal.textContent = `${formatNumber(m.deflectionAngleDeg, 1)}°`;
    vsTimeLabel.textContent = '磁场运动时间 (θ/2π)T';
    vsTimeVal.textContent = `${formatSci(m.timeInBoundedField, 3)} s`;
  } else if (p.fieldMode === 'spectrometer') {
    lblReadoutGeo.textContent = '底片落点 x (2R)';
    const signStr = m.filmHitX >= 0 ? '+' : '';
    valGeo.textContent = `${signStr}${formatNumber(m.filmHitX, 4)} m`;
    lblReadoutTime.textContent = '半圆飞行时间 T/2';
    valTime.textContent = `${formatSci(m.tHalf, 3)} s`;

    vsGeoLabel.textContent = '底片落点距 2R';
    vsGeoVal.textContent = `${formatNumber(m.filmDistance, 4)} m`;
    vsTimeLabel.textContent = '半圆飞行时间 T/2';
    vsTimeVal.textContent = `${formatSci(m.tHalf, 3)} s`;
  } else {
    lblReadoutGeo.textContent = '圆心坐标 O′(x, y)';
    const signStr = m.centerX >= 0 ? '+' : '';
    valGeo.textContent = `(${signStr}${formatNumber(m.centerX, 3)}, 0) m`;
    lblReadoutTime.textContent = '已转圈数 φ/2π';
    valTime.textContent = `${formatNumber(particleState.turns, 2)} 圈`;

    vsGeoLabel.textContent = '轨迹直径 2R';
    vsGeoVal.textContent = `${formatNumber(m.filmDistance, 4)} m`;
    vsTimeLabel.textContent = '角速度 ω = qB/m';
    vsTimeVal.textContent = `${formatSci(m.omega, 3)} rad/s`;
  }
}

let lastAnimTs = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dtReal = Math.min(0.05, Math.max(0, (now - lastAnimTs) / 1000));
  lastAnimTs = now;

  let st = evaluateParticleState(state.params, state.physTime);
  if (state.running) {
    if (st.finished) {
      state.pauseHold += dtReal;
      if (state.pauseHold >= 0.95) {
        resetFlight();
        st = evaluateParticleState(state.params, 0);
      }
    } else {
      state.physTime += dtReal * PHYSICAL_SECONDS_PER_ANIM_SEC;
      st = evaluateParticleState(state.params, state.physTime);
      const last = state.trail[state.trail.length - 1];
      if (!last || Math.hypot(st.x - last.x, st.y - last.y) >= 0.004) {
        state.trail.push({ x: st.x, y: st.y });
        if (state.trail.length > MAX_TRAIL_POINTS) {
          state.trail.shift();
        }
      }
    }
  }

  // 更新 3D 粒子与实时轨迹
  if (stage3d && sceneParts) {
    sceneParts.particleMesh.position.set(toSceneX(st.x), ORBIT_HEIGHT_Y, toSceneZ(st.y));
    const attr = sceneParts.trailLine.geometry.getAttribute('position');
    const n = Math.min(state.trail.length, MAX_TRAIL_POINTS);
    for (let i = 0; i < n; i += 1) {
      attr.setXYZ(i, toSceneX(state.trail[i].x), ORBIT_HEIGHT_Y, toSceneZ(state.trail[i].y));
    }
    attr.needsUpdate = true;
    sceneParts.trailLine.geometry.setDrawRange(0, n);

    if (state.view === '3d') {
      stage3d.render();
    }
  }

  // 节流更新读数与 2D 画布（每 ~45ms 一帧）
  if (now - state.last2DRenderTs >= 45) {
    state.last2DRenderTs = now;
    updateReadouts(st);
    if (state.view === '2d') {
      render2DGeometry(st);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 事件绑定
// ─────────────────────────────────────────────────────────────
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

modeSpectrometer.addEventListener('click', () => {
  state.params.fieldMode = 'spectrometer';
  syncUIState();
});
modeBounded.addEventListener('click', () => {
  state.params.fieldMode = 'bounded';
  syncUIState();
});
modeFull.addEventListener('click', () => {
  state.params.fieldMode = 'full';
  syncUIState();
});

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});
btnReset.addEventListener('click', resetFlight);

function applySpecies(key) {
  const preset = PARTICLE_PRESETS[key];
  if (!preset) return;
  state.params.species = key;
  state.params.qOverM_1e7 = preset.qOverM_1e7;
  state.params.qSign = preset.qSign;
  syncUIState();
}
spProton.addEventListener('click', () => applySpecies('proton'));
spDeuteron.addEventListener('click', () => applySpecies('deuteron'));
spTriton.addEventListener('click', () => applySpecies('triton'));

qPos.addEventListener('click', () => {
  state.params.qSign = 1;
  syncUIState();
});
qNeg.addEventListener('click', () => {
  state.params.qSign = -1;
  syncUIState();
});
bOut.addEventListener('click', () => {
  state.params.bDir = 1;
  syncUIState();
});
bIn.addEventListener('click', () => {
  state.params.bDir = -1;
  syncUIState();
});

sliderQm.addEventListener('input', () => {
  state.params.qOverM_1e7 = Number(sliderQm.value);
  // 匹配预设高亮，无匹配则标记为自定义
  const matched = Object.values(PARTICLE_PRESETS).find(
    (item) => Math.abs(item.qOverM_1e7 - state.params.qOverM_1e7) < 0.02,
  );
  state.params.species = matched ? matched.key : 'custom';
  syncUIState();
});
sliderV.addEventListener('input', () => {
  state.params.v_1e6 = Number(sliderV.value);
  syncUIState();
});
sliderB.addEventListener('input', () => {
  state.params.B = Number(sliderB.value);
  syncUIState();
});
sliderD.addEventListener('input', () => {
  state.params.d = Number(sliderD.value);
  syncUIState();
});

// 典型教学探究预设按钮
presetTextbook.addEventListener('click', () => {
  state.params = { ...DEFAULT_PARAMS, fieldMode: state.params.fieldMode };
  syncUIState();
});

presetDoubleV.addEventListener('click', () => {
  state.params = {
    ...DEFAULT_PARAMS,
    v_1e6: 4.0,
    fieldMode: state.params.fieldMode === 'bounded' ? 'full' : state.params.fieldMode,
  };
  syncUIState();
});

presetCritical.addEventListener('click', () => {
  state.params = {
    ...DEFAULT_PARAMS,
    fieldMode: 'bounded',
    d: 0.105, // 略大于质子半径 0.1044 m，展示临界半圆回旋边界
  };
  syncUIState();
});

// 2D 开关与曲线切换
chkRadius.addEventListener('change', () => {
  state.showRadius = chkRadius.checked;
  if (state.view === '2d') render2DGeometry(evaluateParticleState(state.params, state.physTime));
});
chkFullCircle.addEventListener('change', () => {
  state.showFullCircle = chkFullCircle.checked;
  if (state.view === '2d') render2DGeometry(evaluateParticleState(state.params, state.physTime));
});
chkIsotopes.addEventListener('change', () => {
  state.showIsotopes = chkIsotopes.checked;
  sync3DGeometryFromParams();
  if (state.view === '2d') render2DGeometry(evaluateParticleState(state.params, state.physTime));
});
chkRefV.addEventListener('change', () => {
  state.showRefV = chkRefV.checked;
  if (state.view === '2d') render2DGeometry(evaluateParticleState(state.params, state.physTime));
});

btnRelRv.addEventListener('click', () => {
  state.relMode = 'rv';
  btnRelRv.setAttribute('aria-pressed', 'true');
  btnRelTb.setAttribute('aria-pressed', 'false');
  render2DRelation();
});
btnRelTb.addEventListener('click', () => {
  state.relMode = 'tb';
  btnRelRv.setAttribute('aria-pressed', 'false');
  btnRelTb.setAttribute('aria-pressed', 'true');
  render2DRelation();
});

// 3D 相机快捷按钮
$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-top')?.addEventListener('click', () => {
  stage3d?.setPose({ theta: 0.0, phi: 0.22, radius: 11.8, target: [0.3, 1.0, -0.2] });
});
$('cam-film')?.addEventListener('click', () => {
  stage3d?.setPose({ theta: 0.18, phi: 1.06, radius: 7.4, target: [1.1, 1.15, 0.9] });
});

// 初始化
build3DLab();
syncUIState();
requestAnimationFrame(tick);

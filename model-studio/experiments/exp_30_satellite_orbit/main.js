import { formatNumber, formatSci } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  EARTH_RADIUS_KM,
  computeHohmannTransfer,
  evaluateOrbitState,
  preBurnDurationSec,
  sampleEnergyCurve,
  sampleVelocityCurve,
} from './physics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const KM_PER_UNIT = EARTH_RADIUS_KM / 2.15;
const TRAIL_MAX_POINTS = 96;

const state = {
  params: { ...DEFAULT_PARAMS },
  mode: 'hohmann', // 'orbit1' | 'hohmann' | 'ellipse' | 'orbit2'
  running: true,
  view: '3d',
  tSim: 0,
  trail: [],
  lastTrailSample: -1,
};

const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const modeOrbit1 = $('mode-orbit1');
const modeHohmann = $('mode-hohmann');
const modeEllipse = $('mode-ellipse');
const modeOrbit2 = $('mode-orbit2');
const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');

const sliderR1 = $('slider-r1');
const sliderR2 = $('slider-r2');
const sliderSpeed = $('slider-speed');
const labelR1 = $('label-r1');
const labelR2 = $('label-r2');
const labelSpeed = $('label-speed');

const readoutTime = $('readout-time');
const valR = $('val-r');
const valV = $('val-v');
const valPeriod = $('val-period');
const valEps = $('val-eps');
const phaseBanner = $('phase-banner');

const svgOrbitHost = $('svg-orbit-diagram');
const plotVelHost = $('plot-velocity');
const plotEnergyHost = $('plot-energy');
const badgePhase2d = $('badge-phase-2d');
const badgeVel2d = $('badge-vel-2d');
const badgeEnergy2d = $('badge-energy-2d');
const kvAe = $('kv-ae');
const kvRatio = $('kv-ratio');
const kvTheory = $('kv-theory');
const kvDv = $('kv-dv');

// ─────────────────────────────────────────────────────────────
// 3D 纯净轨道演示舞台（无矢量箭头、无浮空文字标注）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function createEarthTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // 深邃海洋渐变
  const ocean = ctx.createLinearGradient(0, 0, 0, 256);
  ocean.addColorStop(0, '#c8dff0');
  ocean.addColorStop(0.12, '#1d4ed8');
  ocean.addColorStop(0.5, '#1e40af');
  ocean.addColorStop(0.88, '#1d4ed8');
  ocean.addColorStop(1, '#dcebf7');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, 512, 256);

  // 风格化大陆板块（零外部贴图依赖）
  const continents = [
    { cx: 112, cy: 86, rx: 46, ry: 28, rot: -0.25, color: '#4d7c4f' },
    { cx: 150, cy: 155, rx: 28, ry: 44, rot: 0.2, color: '#588157' },
    { cx: 268, cy: 120, rx: 32, ry: 42, rot: 0.08, color: '#a38d58' },
    { cx: 315, cy: 76, rx: 78, ry: 34, rot: 0.1, color: '#4a7c59' },
    { cx: 382, cy: 112, rx: 44, ry: 24, rot: -0.15, color: '#6b8f5e' },
    { cx: 416, cy: 174, rx: 28, ry: 20, rot: -0.2, color: '#9c7a4c' },
  ];
  for (const c of continents) {
    ctx.save();
    ctx.translate(c.cx, c.cy);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, c.rx, c.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 稀薄云带纹理
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let i = 0; i < 26; i += 1) {
    const x = (i * 73 + 19) % 512;
    const y = 32 + ((i * 47) % 192);
    const w = 34 + (i % 4) * 18;
    ctx.beginPath();
    ctx.ellipse(x, y, w, 5 + (i % 3) * 2, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function kmToUnit(km) {
  return km / KM_PER_UNIT;
}

function buildOrbitLoopGeometry(THREE, r1Km, r2Km, kind) {
  const segments = 160;
  const pts = [];
  if (kind === 'circle1') {
    const rad = kmToUnit(r1Km);
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(rad * Math.cos(a), 0, -rad * Math.sin(a)));
    }
  } else if (kind === 'circle2') {
    const rad = kmToUnit(r2Km);
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(rad * Math.cos(a), 0, -rad * Math.sin(a)));
    }
  } else {
    const aUnit = kmToUnit(0.5 * (r1Km + r2Km));
    const bUnit = kmToUnit(Math.sqrt(r1Km * r2Km));
    const xcUnit = kmToUnit(0.5 * (r1Km - r2Km));
    for (let i = 0; i < segments; i += 1) {
      const ang = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(xcUnit + aUnit * Math.cos(ang), 0, -bUnit * Math.sin(ang)));
    }
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function computeOverviewPose(h) {
  const maxR = kmToUnit(Math.max(h.r1Km, h.r2Km));
  const xc = kmToUnit(0.5 * (h.r1Km - h.r2Km));
  return {
    theta: 0.42,
    phi: 0.78,
    radius: Math.max(8.5, maxR * 2.25),
    target: [xc * 0.45, 0, 0],
  };
}

function build3DStage() {
  const initH = computeHohmannTransfer(state.params);
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0x0b1322,
    minDistance: 3.0,
    maxDistance: 46,
    minPolar: 0.08,
    maxPolar: Math.PI * 0.49,
    defaultPose: computeOverviewPose(initH),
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

  // 星空背景点云
  const starCount = 420;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const u = ((i * 97 + 13) % 1000) / 1000;
    const v = ((i * 53 + 29) % 1000) / 1000;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const dist = 62 + (i % 7) * 4;
    starPositions[i * 3] = dist * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = dist * Math.cos(phi);
    starPositions[i * 3 + 2] = dist * Math.sin(phi) * Math.sin(theta);
    const tint = 0.78 + (i % 5) * 0.05;
    starColors[i * 3] = tint;
    starColors[i * 3 + 1] = tint + 0.04;
    starColors[i * 3 + 2] = 1.0;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  scene.add(new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.78 }),
  ));

  // 微弱太阳平行光补充，凸显地球昼夜明暗分界
  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
  sunLight.position.set(16, 8, 12);
  scene.add(sunLight);

  // 地球本体 + 大气层光晕
  const earthRadius = kmToUnit(EARTH_RADIUS_KM);
  const earthTex = new THREE.CanvasTexture(createEarthTexture());
  earthTex.colorSpace = THREE.SRGBColorSpace;
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius, 48, 36),
    new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );
  scene.add(earth);

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius * 1.045, 40, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.BackSide,
    }),
  );
  scene.add(atmosphere);

  // 三条轨道曲线（无任何箭头或文字标注）
  const orbit1Mat = new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.85 });
  const orbit2Mat = new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.85 });
  const transferMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.92 });

  const orbit1Line = new THREE.LineLoop(buildOrbitLoopGeometry(THREE, initH.r1Km, initH.r2Km, 'circle1'), orbit1Mat);
  const orbit2Line = new THREE.LineLoop(buildOrbitLoopGeometry(THREE, initH.r1Km, initH.r2Km, 'circle2'), orbit2Mat);
  const transferLine = new THREE.LineLoop(buildOrbitLoopGeometry(THREE, initH.r1Km, initH.r2Km, 'transfer'), transferMat);
  scene.add(orbit1Line, orbit2Line, transferLine);

  // 近地与远地点变轨信标小圆环（纯几何点位标记）
  const beaconGeo = new THREE.TorusGeometry(0.14, 0.025, 12, 24);
  const burn1BeaconMat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.78 });
  const burn2BeaconMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.78 });
  const burn1Beacon = new THREE.Mesh(beaconGeo, burn1BeaconMat);
  const burn2Beacon = new THREE.Mesh(beaconGeo, burn2BeaconMat);
  burn1Beacon.rotation.x = Math.PI / 2;
  burn2Beacon.rotation.x = Math.PI / 2;
  burn1Beacon.position.set(kmToUnit(initH.r1Km), 0, 0);
  burn2Beacon.position.set(-kmToUnit(initH.r2Km), 0, 0);
  scene.add(burn1Beacon, burn2Beacon);

  // 卫星实体模型（卫星沿局部 +X 前进）
  const satGroup = new THREE.Group();
  const bus = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.09, 0.11),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.72, roughness: 0.28 }),
  );
  satGroup.add(bus);

  const wingGeo = new THREE.BoxGeometry(0.07, 0.012, 0.42);
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    emissive: 0x0f172a,
    metalness: 0.55,
    roughness: 0.25,
  });
  const wings = new THREE.Mesh(wingGeo, wingMat);
  satGroup.add(wings);

  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.018, 0.04, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.4 }),
  );
  dish.position.set(0.03, 0.065, 0);
  satGroup.add(dish);

  // 推进器尾焰等离子光晕（仅点火瞬间亮起，纯发光球体）
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0,
  });
  const plume = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), plumeMat);
  plume.scale.set(1.8, 0.85, 0.85);
  plume.position.set(-0.16, 0, 0);
  satGroup.add(plume);
  scene.add(satGroup);

  // 运动尾迹线（定性呈现近地点快、远地点慢）
  const trailPositions = new Float32Array(TRAIL_MAX_POINTS * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setDrawRange(0, 0);
  const trailLine = new THREE.Line(
    trailGeo,
    new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.72 }),
  );
  scene.add(trailLine);

  sceneParts = {
    earth,
    orbit1Line,
    orbit2Line,
    transferLine,
    orbit1Mat,
    orbit2Mat,
    transferMat,
    burn1Beacon,
    burn2Beacon,
    burn1BeaconMat,
    burn2BeaconMat,
    satGroup,
    plume,
    plumeMat,
    trailGeo,
    trailPositions,
  };
}

function rebuild3DOrbits() {
  if (!stage3d || !sceneParts) return;
  const { THREE } = stage3d;
  const { r1Km, r2Km } = state.params;

  sceneParts.orbit1Line.geometry.dispose();
  sceneParts.orbit1Line.geometry = buildOrbitLoopGeometry(THREE, r1Km, r2Km, 'circle1');

  sceneParts.orbit2Line.geometry.dispose();
  sceneParts.orbit2Line.geometry = buildOrbitLoopGeometry(THREE, r1Km, r2Km, 'circle2');

  sceneParts.transferLine.geometry.dispose();
  sceneParts.transferLine.geometry = buildOrbitLoopGeometry(THREE, r1Km, r2Km, 'transfer');

  sceneParts.burn1Beacon.position.set(kmToUnit(r1Km), 0, 0);
  sceneParts.burn2Beacon.position.set(-kmToUnit(r2Km), 0, 0);
}

// ─────────────────────────────────────────────────────────────
// 2D 定量分析视图：SVG 轨道几何图 + 双定量曲线 + 开普勒验算条
// ─────────────────────────────────────────────────────────────
function svgEl(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function renderOrbitDiagram2D(st) {
  const h = st.hohmann;
  const W = 660;
  const H = 286;
  const plotCx = 228;
  const plotCy = 143;
  const maxR = Math.max(h.r1Km, h.r2Km);
  const scale = 114 / maxR; // 保证外轨距边界留出充足标注余量

  const mapX = (xKm) => plotCx + xKm * scale;
  const mapY = (yKm) => plotCy - yKm * scale;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': '轨道半长轴、偏心率与瞬时位置定量几何示意图',
  });

  // 箭标定义（仅用于 2D 定量分析图的矢量表示）
  const defs = svgEl('defs');
  const addMarker = (id, color) => {
    const marker = svgEl('marker', {
      id,
      viewBox: '0 0 10 10',
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto-start-reverse',
    });
    marker.append(svgEl('path', { d: 'M 0 1 L 9 5 L 0 9 z', fill: color }));
    defs.append(marker);
  };
  addMarker('vec-vel', '#205749');
  addMarker('vec-grav', '#b91c1c');
  svg.append(defs);

  // 背景与坐标十字虚线
  svg.append(svgEl('rect', { x: 8, y: 8, width: 432, height: H - 16, rx: 10, fill: '#faf9f4', stroke: '#d8d4c7' }));
  svg.append(svgEl('line', { x1: 18, y1: plotCy, x2: 430, y2: plotCy, stroke: '#e2ded0', 'stroke-dasharray': '4 4' }));
  svg.append(svgEl('line', { x1: plotCx, y1: 18, x2: plotCx, y2: H - 18, stroke: '#e2ded0', 'stroke-dasharray': '4 4' }));

  // 目标圆轨 r2、初始圆轨 r1、转移椭圆
  svg.append(svgEl('circle', {
    cx: plotCx,
    cy: plotCy,
    r: h.r2Km * scale,
    fill: 'none',
    stroke: '#1A2B4C',
    'stroke-width': st.activeOrbit === 'orbit2' ? 2.4 : 1.4,
    'stroke-dasharray': st.activeOrbit === 'orbit2' ? null : '5 4',
    opacity: st.activeOrbit === 'orbit2' ? 0.95 : 0.55,
  }));

  svg.append(svgEl('circle', {
    cx: plotCx,
    cy: plotCy,
    r: h.r1Km * scale,
    fill: 'none',
    stroke: '#205749',
    'stroke-width': st.activeOrbit === 'orbit1' ? 2.4 : 1.5,
    'stroke-dasharray': st.activeOrbit === 'orbit1' ? null : '5 4',
    opacity: st.activeOrbit === 'orbit1' ? 0.95 : 0.65,
  }));

  const ellCx = mapX(0.5 * (h.r1Km - h.r2Km));
  svg.append(svgEl('ellipse', {
    cx: ellCx,
    cy: plotCy,
    rx: h.aKm * scale,
    ry: h.bKm * scale,
    fill: 'none',
    stroke: '#b45309',
    'stroke-width': st.activeOrbit === 'transfer' ? 2.5 : 1.6,
    opacity: st.activeOrbit === 'transfer' ? 0.96 : 0.72,
  }));

  // 半长轴 a 标尺线置于底部空白区，避免遮挡地球本体
  const rulerY = H - 22;
  const r1PxX = mapX(h.r1Km);
  svg.append(svgEl('circle', { cx: ellCx, cy: plotCy, r: 2.5, fill: '#b45309' }));
  svg.append(svgEl('line', {
    x1: ellCx,
    y1: plotCy + 4,
    x2: ellCx,
    y2: rulerY,
    stroke: '#b45309',
    'stroke-width': 0.9,
    'stroke-dasharray': '2 3',
    opacity: 0.6,
  }));
  svg.append(svgEl('line', {
    x1: r1PxX,
    y1: plotCy + 4,
    x2: r1PxX,
    y2: rulerY,
    stroke: '#b45309',
    'stroke-width': 0.9,
    'stroke-dasharray': '2 3',
    opacity: 0.6,
  }));
  svg.append(svgEl('line', {
    x1: ellCx,
    y1: rulerY,
    x2: r1PxX,
    y2: rulerY,
    stroke: '#b45309',
    'stroke-width': 1.4,
  }));
  svg.append(svgEl('text', {
    x: 0.5 * (ellCx + r1PxX),
    y: rulerY - 5,
    'text-anchor': 'middle',
    fill: '#b45309',
    'font-size': 10.5,
    'font-weight': 700,
    'font-family': 'var(--font-mono)',
  }, `a=${Math.round(h.aKm)}km`));

  // 地球（等比例半径 R_E）
  const rEarthPx = Math.max(8, EARTH_RADIUS_KM * scale);
  svg.append(svgEl('circle', { cx: plotCx, cy: plotCy, r: rEarthPx + 2.5, fill: 'rgba(56, 189, 248, 0.2)' }));
  svg.append(svgEl('circle', { cx: plotCx, cy: plotCy, r: rEarthPx, fill: '#1d4ed8', stroke: '#1e3a8a', 'stroke-width': 1 }));

  // 变轨点火点 1 与 2 标注
  const b1x = mapX(h.r1Km);
  const b2x = mapX(-h.r2Km);
  svg.append(svgEl('circle', { cx: b1x, cy: plotCy, r: 4, fill: '#205749', stroke: '#fff', 'stroke-width': 1.2 }));
  svg.append(svgEl('text', {
    x: Math.min(426, b1x + 6),
    y: plotCy - 8,
    fill: '#205749',
    'font-size': 10.5,
    'font-weight': 700,
  }, '点火1 (r₁)'));

  svg.append(svgEl('circle', { cx: b2x, cy: plotCy, r: 4, fill: '#1A2B4C', stroke: '#fff', 'stroke-width': 1.2 }));
  svg.append(svgEl('text', {
    x: Math.max(16, b2x - 4),
    y: plotCy - 8,
    'text-anchor': b2x < 75 ? 'start' : 'end',
    fill: '#1A2B4C',
    'font-size': 10.5,
    'font-weight': 700,
  }, '点火2 (r₂)'));

  // 卫星实时矢径 r、引力方向 F_g 与瞬时切向速度 v
  const sx = mapX(st.xKm);
  const sy = mapY(st.yKm);
  svg.append(svgEl('line', {
    x1: plotCx,
    y1: plotCy,
    x2: sx,
    y2: sy,
    stroke: '#6c7673',
    'stroke-width': 1.2,
    'stroke-dasharray': '3 3',
  }));

  // 2D 定量受力（万有引力指向地心）
  const rMag = Math.hypot(plotCx - sx, plotCy - sy) || 1;
  const gLen = Math.min(28, Math.max(14, rMag * 0.45));
  svg.append(svgEl('line', {
    x1: sx,
    y1: sy,
    x2: sx + ((plotCx - sx) / rMag) * gLen,
    y2: sy + ((plotCy - sy) / rMag) * gLen,
    stroke: '#b91c1c',
    'stroke-width': 2,
    'marker-end': 'url(#vec-grav)',
  }));

  // 2D 定量瞬时速度矢量 v（注意 SVG Y 轴向下，故 y 取反）
  const vLen = 14 + (st.vKms / 11) * 28;
  svg.append(svgEl('line', {
    x1: sx,
    y1: sy,
    x2: sx + st.tangentUnit.x * vLen,
    y2: sy - st.tangentUnit.y * vLen,
    stroke: '#205749',
    'stroke-width': 2.2,
    'marker-end': 'url(#vec-vel)',
  }));

  svg.append(svgEl('circle', { cx: sx, cy: sy, r: 5.5, fill: '#f59e0b', stroke: '#1A2B4C', 'stroke-width': 1.6 }));

  // 右侧定量参数摘要框
  const boxX = 450;
  svg.append(svgEl('rect', { x: boxX, y: 8, width: 202, height: H - 16, rx: 10, fill: '#fffdf8', stroke: '#d8d4c7' }));

  const rows = [
    { label: '近地/初始圆轨 r₁', val: `${Math.round(h.r1Km)} km`, color: '#205749' },
    { label: '高轨/目标圆轨 r₂', val: `${Math.round(h.r2Km)} km`, color: '#1A2B4C' },
    { label: '转移半长轴 a=(r₁+r₂)/2', val: `${Math.round(h.aKm)} km`, color: '#b45309' },
    { label: '转移偏心率 e', val: formatNumber(h.e, 4), color: '#b45309' },
    { label: '圆轨1速度 v_c1', val: `${formatNumber(h.vc1Kms, 2)} km/s`, color: '#205749' },
    { label: '转移起点速度 v_t1', val: `${formatNumber(h.vt1Kms, 2)} km/s`, color: '#b45309' },
    { label: '转移终点速度 v_t2', val: `${formatNumber(h.vt2Kms, 2)} km/s`, color: '#b45309' },
    { label: '圆轨2速度 v_c2', val: `${formatNumber(h.vc2Kms, 2)} km/s`, color: '#1A2B4C' },
    { label: '单程转移时间 ½T_trans', val: `${formatNumber(h.tHalfTransSec / 60, 1)} min`, color: '#4a5552' },
    { label: '瞬时引力加速度 g', val: `${formatNumber(st.gAccMs2, 2)} m/s²`, color: '#b91c1c' },
  ];

  rows.forEach((row, idx) => {
    const ry = 28 + idx * 25;
    svg.append(svgEl('text', {
      x: boxX + 10,
      y: ry,
      fill: '#4a5552',
      'font-size': 11,
    }, row.label));
    svg.append(svgEl('text', {
      x: boxX + 192,
      y: ry,
      'text-anchor': 'end',
      fill: row.color,
      'font-size': 11.5,
      'font-weight': 700,
      'font-family': 'var(--font-mono)',
    }, row.val));
  });

  svgOrbitHost.replaceChildren(svg);
}

function render2DPlots(st) {
  const h = st.hohmann;
  renderOrbitDiagram2D(st);

  const velData = sampleVelocityCurve(state.params, 160);
  const vMax = Math.max(h.firstCosmicKms, h.vt1Kms, h.vc1Kms, h.vc2Kms) * 1.15;

  renderSciPlot(plotVelHost, {
    width: 660,
    height: 205,
    xDomain: [0, 360],
    yDomain: [0, Math.max(9, Math.ceil(vMax))],
    xLabel: '极角 θ (°)',
    yLabel: '线速度 v (km/s)',
    vLines: [
      { x: 0, color: '#205749', label: '0° 点火1' },
      { x: 180, color: '#b45309', label: '180° 点火2' },
    ],
    hLines: [{ y: h.firstCosmicKms, color: '#b91c1c', dash: '3 3' }],
    series: [
      { points: velData.orbit1, color: '#205749', dash: '5 4', width: 1.6 },
      { points: velData.orbit2, color: '#1A2B4C', dash: '5 4', width: 1.6 },
      { points: velData.transfer, color: '#b45309', width: 2.5 },
    ],
    markers: [{ x: st.thetaDeg, y: st.vKms, color: '#1A2B4C', radius: 5 }],
    legend: [
      { label: '转移椭圆 v(θ)', color: '#b45309' },
      { label: '圆轨 v_c1', color: '#205749', dash: '5 4' },
      { label: '圆轨 v_c2', color: '#1A2B4C', dash: '5 4' },
    ],
  });

  const engData = sampleEnergyCurve(state.params, 160);
  const minEp = Math.min(...engData.ep.map((p) => p.y), h.eps1MjKg, h.eps2MjKg);
  const maxEk = Math.max(...engData.ek.map((p) => p.y), 10);

  renderSciPlot(plotEnergyHost, {
    width: 660,
    height: 205,
    xDomain: [0, 360],
    yDomain: [Math.floor(minEp * 1.12), Math.ceil(maxEk * 1.18)],
    xLabel: '极角 θ (°)',
    yLabel: '比能量 (MJ/kg)',
    vLines: [{ x: 180, color: '#b45309', label: '180° 远/近点' }],
    hLines: [
      { y: h.eps1MjKg, color: '#205749', dash: '4 4' },
      { y: h.eps2MjKg, color: '#1A2B4C', dash: '4 4' },
    ],
    series: [
      { points: engData.ek, color: '#205749', width: 2.0 },
      { points: engData.ep, color: '#64748b', width: 2.0 },
      { points: engData.epsTransfer, color: '#b45309', width: 2.5 },
    ],
    markers: [{ x: st.thetaDeg, y: st.epsMjKg, color: '#b91c1c', radius: 5 }],
    legend: [
      { label: '比动能 e_k', color: '#205749' },
      { label: '比势能 e_p', color: '#64748b' },
      { label: '比机械能 ε', color: '#b45309' },
    ],
  });
}

// ─────────────────────────────────────────────────────────────
// 状态同步与 UI 更新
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
    const st = evaluateOrbitState(state.params, state.mode, state.tSim);
    render2DPlots(st);
  }
}

function updateModeButtons() {
  modeOrbit1.setAttribute('aria-pressed', String(state.mode === 'orbit1'));
  modeHohmann.setAttribute('aria-pressed', String(state.mode === 'hohmann'));
  modeEllipse.setAttribute('aria-pressed', String(state.mode === 'ellipse'));
  modeOrbit2.setAttribute('aria-pressed', String(state.mode === 'orbit2'));
}

function clearTrail() {
  state.trail = [];
  state.lastTrailSample = -1;
  if (sceneParts) {
    sceneParts.trailGeo.setDrawRange(0, 0);
  }
}

function setMode(nextMode) {
  state.mode = nextMode;
  state.tSim = 0;
  clearTrail();
  updateModeButtons();
  const st = updateUI();
  if (state.view === '2d') render2DPlots(st);
}

function resetMission() {
  state.tSim = 0;
  clearTrail();
  const st = updateUI();
  if (state.view === '2d') render2DPlots(st);
}

function applyPreset(r1Km, r2Km) {
  sliderR1.value = String(r1Km);
  sliderR2.value = String(r2Km);
  syncParamsFromSliders(true);
}

function syncParamsFromSliders(resetTime = false) {
  state.params.r1Km = Number(sliderR1.value);
  state.params.r2Km = Number(sliderR2.value);
  state.params.timeScale = Number(sliderSpeed.value);

  const alt1 = Math.round(state.params.r1Km - EARTH_RADIUS_KM);
  const alt2 = Math.round(state.params.r2Km - EARTH_RADIUS_KM);
  labelR1.textContent = `${Math.round(state.params.r1Km)} km（高 ${alt1} km）`;
  labelR2.textContent = `${Math.round(state.params.r2Km)} km（高 ${alt2} km）`;
  labelSpeed.textContent = `${Math.round(state.params.timeScale)}×`;

  if (resetTime) {
    state.tSim = 0;
  }
  clearTrail();
  rebuild3DOrbits();
  const st = updateUI();
  if (state.view === '2d') render2DPlots(st);
}

function updateUI() {
  const st = evaluateOrbitState(state.params, state.mode, state.tSim);
  const h = st.hohmann;

  readoutTime.textContent = `t = ${formatNumber(state.tSim / 60, 1)} min`;
  valR.textContent = `${Math.round(st.rKm)} km`;
  valV.textContent = `${formatNumber(st.vKms, 2)} km/s`;
  valPeriod.textContent = `${formatNumber(st.activePeriodSec / 60, 1)} min`;
  valEps.textContent = `${formatNumber(st.epsMjKg, 2)} MJ/kg`;

  phaseBanner.textContent = st.phaseLabel;
  const isBurning = st.burn1Intensity > 0.05 || st.burn2Intensity > 0.05;
  phaseBanner.classList.toggle('is-burn', isBurning);

  badgePhase2d.textContent = st.phaseLabel;
  badgeVel2d.textContent = `第一宇宙速度 ${formatNumber(h.firstCosmicKms, 2)} km/s`;
  badgeEnergy2d.textContent = `转移轨 ε = ${formatNumber(h.epsTransMjKg, 2)} MJ/kg`;

  kvAe.textContent = `${Math.round(h.aKm)} km · e=${formatNumber(h.e, 3)}`;
  kvRatio.textContent = `${formatSci(h.keplerRatioSi, 3)} s²/m³`;
  kvTheory.textContent = `${formatSci(h.keplerTheorySi, 3)} (${formatNumber(h.keplerRelErr * 100, 3)}%)`;

  const sign1 = h.dv1Kms > 0 ? '+' : '';
  const sign2 = h.dv2Kms > 0 ? '+' : '';
  kvDv.textContent = `${sign1}${formatNumber(h.dv1Kms, 2)} / ${sign2}${formatNumber(h.dv2Kms, 2)} km/s`;

  return st;
}

// ─────────────────────────────────────────────────────────────
// 主仿真循环（3D/2D 共享仿真时钟）
// ─────────────────────────────────────────────────────────────
let lastNow = performance.now();
let uiAccum = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dtWall = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;

  if (state.running) {
    state.tSim += dtWall * state.params.timeScale;
  }

  const st = evaluateOrbitState(state.params, state.mode, state.tSim);

  uiAccum += dtWall;
  if (uiAccum >= 0.06) {
    uiAccum = 0;
    updateUI();
    if (state.view === '2d') render2DPlots(st);
  }

  if (stage3d && sceneParts) {
    // 地球缓慢自转营造空间尺度感
    if (state.running) {
      sceneParts.earth.rotation.y += dtWall * 0.08;
    }

    // 卫星位置与切向姿态（物理坐标 (x, y) 映射到 3D XZ 平面 (x, 0, -y)）
    const sx = kmToUnit(st.xKm);
    const sz = -kmToUnit(st.yKm);
    sceneParts.satGroup.position.set(sx, 0, sz);

    sceneParts.satGroup.rotation.y = Math.atan2(st.tangentUnit.y, st.tangentUnit.x);

    // 轨道高亮随当前阶段平滑变化
    sceneParts.orbit1Mat.opacity = st.activeOrbit === 'orbit1' ? 0.95 : 0.34;
    sceneParts.orbit2Mat.opacity = st.activeOrbit === 'orbit2' ? 0.95 : 0.34;
    sceneParts.transferMat.opacity = st.activeOrbit === 'transfer' ? 0.96 : 0.42;

    // 点火尾焰光晕与变轨信标脉冲
    const burnMax = Math.max(st.burn1Intensity, st.burn2Intensity);
    sceneParts.plumeMat.opacity = burnMax * 0.88;
    sceneParts.plume.scale.set(1.3 + burnMax * 1.1, 0.7 + burnMax * 0.35, 0.7 + burnMax * 0.35);

    sceneParts.burn1BeaconMat.opacity = 0.55 + st.burn1Intensity * 0.45;
    sceneParts.burn1Beacon.scale.setScalar(1 + st.burn1Intensity * 0.65);
    sceneParts.burn2BeaconMat.opacity = 0.55 + st.burn2Intensity * 0.45;
    sceneParts.burn2Beacon.scale.setScalar(1 + st.burn2Intensity * 0.65);

    // 卫星尾迹采样
    if (state.running && (state.lastTrailSample < 0 || Math.abs(state.tSim - state.lastTrailSample) >= 45)) {
      state.lastTrailSample = state.tSim;
      state.trail.push([sx, 0, sz]);
      if (state.trail.length > TRAIL_MAX_POINTS) {
        state.trail.shift();
      }
      const arr = sceneParts.trailPositions;
      for (let i = 0; i < state.trail.length; i += 1) {
        arr[i * 3] = state.trail[i][0];
        arr[i * 3 + 1] = state.trail[i][1];
        arr[i * 3 + 2] = state.trail[i][2];
      }
      sceneParts.trailGeo.attributes.position.needsUpdate = true;
      sceneParts.trailGeo.setDrawRange(0, state.trail.length);
    }

    if (state.view === '3d') stage3d.render();
  }
}

// 事件绑定
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

modeOrbit1.addEventListener('click', () => setMode('orbit1'));
modeHohmann.addEventListener('click', () => setMode('hohmann'));
modeEllipse.addEventListener('click', () => setMode('ellipse'));
modeOrbit2.addEventListener('click', () => setMode('orbit2'));

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});
btnReset.addEventListener('click', resetMission);

$('preset-typical')?.addEventListener('click', () => applyPreset(6800, 20400));
$('preset-geo')?.addEventListener('click', () => applyPreset(6800, 42200));
$('preset-circular')?.addEventListener('click', () => applyPreset(6800, 6800));

sliderR1.addEventListener('input', () => syncParamsFromSliders(false));
sliderR2.addEventListener('input', () => syncParamsFromSliders(false));
sliderSpeed.addEventListener('input', () => syncParamsFromSliders(false));

$('cam-overview')?.addEventListener('click', () => {
  const h = computeHohmannTransfer(state.params);
  stage3d?.setPose(computeOverviewPose(h), true);
});
$('cam-top')?.addEventListener('click', () => {
  const h = computeHohmannTransfer(state.params);
  const maxR = kmToUnit(Math.max(h.r1Km, h.r2Km));
  const xc = kmToUnit(0.5 * (h.r1Km - h.r2Km));
  stage3d?.setPose({
    theta: 0,
    phi: 0.1,
    radius: Math.max(8.5, maxR * 2.45),
    target: [xc * 0.5, 0, 0],
  }, true);
});
$('cam-burn1')?.addEventListener('click', () => {
  const r1u = kmToUnit(state.params.r1Km);
  stage3d?.setPose({
    theta: 0.52,
    phi: 1.05,
    radius: 5.2,
    target: [r1u * 0.72, 0, 0],
  }, true);
});
$('cam-burn2')?.addEventListener('click', () => {
  const r2u = kmToUnit(state.params.r2Km);
  stage3d?.setPose({
    theta: -0.45,
    phi: 0.96,
    radius: Math.max(5.5, r2u * 0.7),
    target: [-r2u * 0.85, 0, 0],
  }, true);
});

// 初始化
build3DStage();
syncParamsFromSliders(true);
// 霍曼演示模式默认靠近第一次点火前，便于教师打开即可观察变轨点火现象
state.tSim = Math.max(0, preBurnDurationSec(computeHohmannTransfer(state.params)) * 0.35);
updateUI();
requestAnimationFrame(tick);

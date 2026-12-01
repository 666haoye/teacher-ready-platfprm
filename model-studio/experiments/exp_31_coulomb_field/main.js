import { clamp, formatNumber } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  PRESET_CONFIGS,
  buildCharges,
  evaluateFieldAt,
  generateEquipotentialContours2D,
  generateFieldLines2D,
  generateFieldLines3D,
  sampleProfile1D,
} from './physics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STAGE_PLANE_Y = 1.42; // 3D 中电荷中心与水平切面所在高度
const VIEW_BOUNDS = { xMin: -3.6, xMax: 3.6, yMin: -2.2, yMax: 2.2 };
const SVG_W = 680;
const SVG_H = 416;

const state = {
  params: { ...DEFAULT_PARAMS },
  showFieldLines: true,
  showEquipotentials: true,
  running: true,
  view: '3d',
  profileAxis: 'x_axis', // 'x_axis' | 'mid_perp' | 'probe_line'
  flowPhase: 0,
  cachedLines2D: [],
  cachedContours2D: [],
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const presetDipole = $('preset-dipole');
const presetSame = $('preset-same');
const presetSingle = $('preset-single');
const chkFieldLines = $('chk-field-lines');
const chkEquipotentials = $('chk-equipotentials');
const btnPlayPause = $('btn-play-pause');
const btnReset = $('btn-reset');

const sliderQ1 = $('slider-q1');
const sliderQ2 = $('slider-q2');
const sliderDist = $('slider-dist');
const sliderPx = $('slider-px');
const sliderPy = $('slider-py');
const rowQ2 = $('row-q2');
const rowDist = $('row-dist');

const labelQ1 = $('label-q1');
const labelQ2 = $('label-q2');
const labelDist = $('label-dist');
const labelPx = $('label-px');
const labelPy = $('label-py');

const readoutPos = $('readout-pos');
const valE = $('val-e');
const valPhi = $('val-phi');
const valEx = $('val-ex');
const valEy = $('val-ey');
const probeTip = $('probe-tip');

const fieldSvgHost = $('field-svg-host');
const plotEHost = $('plot-e');
const plotPhiHost = $('plot-phi');
const profXAxis = $('prof-xaxis');
const profMidPerp = $('prof-midperp');
const profProbe = $('prof-probe');

// ─────────────────────────────────────────────────────────────
// 物理量教学友好格式化（含上标科学计数法）
// ─────────────────────────────────────────────────────────────
const SUP_MAP = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

function toSup(numStr) {
  return String(numStr)
    .split('')
    .map((ch) => SUP_MAP[ch] ?? ch)
    .join('');
}

function formatFieldVal(v, signed = false) {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 1e-5) return '0.00 N/C';
  const sign = v < 0 ? '−' : signed ? '+' : '';
  const abs = Math.abs(v);
  if (abs < 1000) {
    return `${sign}${formatNumber(abs, 2)} N/C`;
  }
  const exp = Math.floor(Math.log10(abs));
  const mant = abs / (10 ** exp);
  const digits = exp >= 4 ? 3 : 2;
  return `${sign}${mant.toFixed(digits)}×10${toSup(exp)} N/C`;
}

function formatPotentialVal(v) {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 1e-4) return '0.00 V';
  const sign = v < 0 ? '−' : '+';
  const abs = Math.abs(v);
  if (abs < 1000) {
    return `${sign}${formatNumber(abs, 1)} V`;
  }
  return `${sign}${formatNumber(abs / 1000, 2)} kV`;
}

// ─────────────────────────────────────────────────────────────
// 3D 静电实验台构建与动态更新
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let dynamicGroup = null;
let probeMeshGroup = null;
let flowTracks = []; // { curve, dots: Mesh[] }

function disposeGroup(group) {
  if (!group) return;
  const children = [...group.children];
  for (const obj of children) {
    obj.traverse((node) => {
      node.geometry?.dispose?.();
      if (Array.isArray(node.material)) {
        node.material.forEach((m) => m?.dispose?.());
      } else {
        node.material?.dispose?.();
      }
    });
    group.remove(obj);
  }
}

function physTo3D(x, y, z = 0) {
  // 物理 2D 平面 (x, y) 映射到水平观测平面 y_3d = STAGE_PLANE_Y，且俯视下 +x 向右、+y 朝屏幕上方 (-z_3d)
  return { x, y: STAGE_PLANE_Y + z, z: -y };
}

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    minDistance: 3.4,
    maxDistance: 18,
    defaultPose: { theta: 0.42, phi: 0.96, radius: 9.4, target: [0, 1.32, 0] },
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

  // 1) 学术实验台木质/浅石膏底座
  const tableGeo = new THREE.BoxGeometry(8.8, 0.28, 5.8);
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.8, metalness: 0.04 });
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.position.set(0, -0.14, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(8.2, 16, 0xc7c0b0, 0xd9d3c5);
  grid.position.y = 0.005;
  scene.add(grid);

  // 滑轨导槽（表明电荷沿 x 轴滑轨可调间距）
  const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.55 });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.24), railMat);
  rail.position.set(0, 0.03, 0);
  rail.receiveShadow = true;
  scene.add(rail);

  // 水平等势观测薄玻璃参考台面（处于电极球心高度）
  const sliceGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 4.4),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  sliceGlass.rotation.x = -Math.PI / 2;
  sliceGlass.position.set(0, STAGE_PLANE_Y, 0);
  scene.add(sliceGlass);

  // 动态场分布容器
  dynamicGroup = new THREE.Group();
  scene.add(dynamicGroup);

  // 3D 检验探针组件（移动不重建几何体）
  probeMeshGroup = new THREE.Group();
  const probeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.17, 0.08, 18),
    new THREE.MeshStandardMaterial({ color: 0x205749, roughness: 0.45, metalness: 0.2 }),
  );
  probeBase.position.y = 0.04;
  probeBase.castShadow = true;
  probeMeshGroup.add(probeBase);

  const probeStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, STAGE_PLANE_Y - 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, transparent: true, opacity: 0.85 }),
  );
  probeStem.position.y = 0.04 + (STAGE_PLANE_Y - 0.08) * 0.5;
  probeMeshGroup.add(probeStem);

  const probeTipSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 18, 18),
    new THREE.MeshStandardMaterial({
      color: 0x205749,
      emissive: 0x10b981,
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.4,
    }),
  );
  probeTipSphere.position.y = STAGE_PLANE_Y;
  probeMeshGroup.add(probeTipSphere);

  const probeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.12, 0.155, 24),
    new THREE.MeshBasicMaterial({ color: 0x205749, side: THREE.DoubleSide }),
  );
  probeRing.rotation.x = -Math.PI / 2;
  probeRing.position.y = STAGE_PLANE_Y + 0.006;
  probeMeshGroup.add(probeRing);

  scene.add(probeMeshGroup);
}

function update3DProbePosition() {
  if (!probeMeshGroup) return;
  probeMeshGroup.position.set(state.params.probeX, 0, -state.params.probeY);
}

function rebuild3DField() {
  if (!stage3d || !dynamicGroup) return;
  const { THREE } = stage3d;

  disposeGroup(dynamicGroup);
  flowTracks = [];

  const charges = buildCharges(state.params);

  // 1) 渲染金属点电荷电极与绝缘玻璃立柱
  for (const c of charges) {
    const pos = physTo3D(c.x, c.y, 0);
    const isZero = Math.abs(c.qUc) < 0.05;
    const isPos = c.qUc > 0;
    const radius = isZero ? 0.14 : 0.16 + Math.min(0.08, Math.abs(c.qUc) * 0.015);

    const standGroup = new THREE.Group();

    const foot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
    );
    foot.position.set(pos.x, 0.09, pos.z);
    foot.castShadow = true;
    standGroup.add(foot);

    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, STAGE_PLANE_Y - radius - 0.1, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0xeef2f6,
        roughness: 0.15,
        transparent: true,
        opacity: 0.72,
      }),
    );
    rod.position.set(pos.x, 0.15 + (STAGE_PLANE_Y - radius - 0.1) * 0.5, pos.z);
    standGroup.add(rod);

    const sphereMat = isZero
      ? new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45, roughness: 0.5 })
      : new THREE.MeshStandardMaterial({
          color: isPos ? 0xdc2626 : 0x2563eb,
          emissive: isPos ? 0x991b1b : 0x1e40af,
          emissiveIntensity: 0.25 + Math.abs(c.qUc) * 0.05,
          roughness: 0.22,
          metalness: 0.45,
        });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 24), sphereMat);
    sphere.position.set(pos.x, pos.y, pos.z);
    sphere.castShadow = true;
    standGroup.add(sphere);

    dynamicGroup.add(standGroup);
  }

  // 2) 立体电场线 + 流光示踪微粒
  if (state.showFieldLines) {
    const lines3D = generateFieldLines3D(charges);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x1a2b4c,
      transparent: true,
      opacity: 0.52,
    });
    const dotGeo = new THREE.SphereGeometry(0.036, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });

    lines3D.forEach((pts, idx) => {
      const vectors = pts.map((p) => {
        const v = physTo3D(p.x, p.y, p.z);
        return new THREE.Vector3(v.x, v.y, v.z);
      });
      const geo = new THREE.BufferGeometry().setFromPoints(vectors);
      const line = new THREE.Line(geo, lineMat);
      dynamicGroup.add(line);

      // 挑选一部分长线挂载流光示踪点，表现电场方向（正->负），并过滤近重合点防退化
      if (idx % 2 === 0 && vectors.length >= 6) {
        const cleanVecs = [vectors[0]];
        for (let k = 1; k < vectors.length; k += 1) {
          if (vectors[k].distanceToSquared(cleanVecs[cleanVecs.length - 1]) > 1e-6) {
            cleanVecs.push(vectors[k]);
          }
        }
        if (cleanVecs.length >= 4) {
          const curve = new THREE.CatmullRomCurve3(cleanVecs);
          const dot = new THREE.Mesh(dotGeo, dotMat);
          dynamicGroup.add(dot);
          flowTracks.push({ curve, dot, offset: (idx * 0.17) % 1 });
        }
      }
    });
  }

  // 3) 等势面切片（水平切面等势环 + 零电势面/立体参考壳层）
  if (state.showEquipotentials) {
    const contours = state.cachedContours2D;
    for (const group of contours) {
      const isZero = Math.abs(group.levelV) < 1e-3;
      const color = isZero ? 0x205749 : group.levelV > 0 ? 0xb45309 : 0x2563eb;
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: isZero ? 0.92 : 0.62,
      });

      for (const poly of group.polylines) {
        if (poly.length < 2) continue;
        const vecs = poly.map((p) => {
          const v = physTo3D(p.x, p.y, 0.008);
          return new THREE.Vector3(v.x, v.y, v.z);
        });
        const geo = new THREE.BufferGeometry().setFromPoints(vecs);
        dynamicGroup.add(new THREE.Line(geo, mat));
      }
    }

    // 等量异种（或任意等大异号）存在严格零势平面 x = 0 时，立起一块淡薄荷绿透明零等势面
    if (
      charges.length === 2 &&
      Math.abs(charges[0].qUc + charges[1].qUc) < 1e-6 &&
      Math.abs(charges[0].qUc) > 0.05
    ) {
      const zeroPlane = new THREE.Mesh(
        new THREE.CircleGeometry(1.75, 40),
        new THREE.MeshBasicMaterial({
          color: 0x205749,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      zeroPlane.rotation.y = Math.PI / 2;
      zeroPlane.position.set(0, STAGE_PLANE_Y + 0.05, 0);
      dynamicGroup.add(zeroPlane);

      const zeroBorder = new THREE.LineLoop(
        new THREE.EdgesGeometry(new THREE.CircleGeometry(1.75, 40)),
        new THREE.LineBasicMaterial({ color: 0x205749, transparent: true, opacity: 0.55 }),
      );
      zeroBorder.rotation.y = Math.PI / 2;
      zeroBorder.position.set(0, STAGE_PLANE_Y + 0.05, 0);
      dynamicGroup.add(zeroBorder);
    } else if (charges.length === 1 && Math.abs(charges[0].qUc) > 0.05) {
      // 单电荷：半透明同心球等势壳（半圆拱穹示形）
      const color = charges[0].qUc > 0 ? 0xb45309 : 0x2563eb;
      for (const rad of [0.75, 1.35]) {
        const shell = new THREE.Mesh(
          new THREE.SphereGeometry(rad, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.09,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        shell.position.set(0, STAGE_PLANE_Y, 0);
        dynamicGroup.add(shell);
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 2D 交互截面（SVG）与 1D 剖面定量曲线（plot.js）
// ─────────────────────────────────────────────────────────────
let svgEl = null;
let svgFieldLayer = null;
let svgProbeLayer = null;

function svgNode(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function physToSvg(x, y) {
  const pad = { left: 44, right: 16, top: 16, bottom: 32 };
  const w = SVG_W - pad.left - pad.right;
  const h = SVG_H - pad.top - pad.bottom;
  const px = pad.left + ((x - VIEW_BOUNDS.xMin) / (VIEW_BOUNDS.xMax - VIEW_BOUNDS.xMin)) * w;
  const py = pad.top + h - ((y - VIEW_BOUNDS.yMin) / (VIEW_BOUNDS.yMax - VIEW_BOUNDS.yMin)) * h;
  return { px, py, pad, w, h };
}

function svgClientToPhys(clientX, clientY) {
  if (!svgEl) return null;
  const rect = svgEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const vx = ((clientX - rect.left) / rect.width) * SVG_W;
  const vy = ((clientY - rect.top) / rect.height) * SVG_H;
  const pad = { left: 44, right: 16, top: 16, bottom: 32 };
  const w = SVG_W - pad.left - pad.right;
  const h = SVG_H - pad.top - pad.bottom;
  const x = VIEW_BOUNDS.xMin + ((vx - pad.left) / w) * (VIEW_BOUNDS.xMax - VIEW_BOUNDS.xMin);
  const y = VIEW_BOUNDS.yMin + ((pad.top + h - vy) / h) * (VIEW_BOUNDS.yMax - VIEW_BOUNDS.yMin);
  return {
    x: clamp(Math.round(x * 20) / 20, -3.0, 3.0),
    y: clamp(Math.round(y * 20) / 20, -1.8, 1.8),
  };
}

function init2DFieldSvg() {
  const pad = { left: 44, right: 16, top: 16, bottom: 32 };
  const w = SVG_W - pad.left - pad.right;
  const h = SVG_H - pad.top - pad.bottom;

  svgEl = svgNode('svg', {
    viewBox: `0 0 ${SVG_W} ${SVG_H}`,
    role: 'img',
    'aria-label': '点电荷二维截面电场线与等势线交互图，可拖动探针',
  });

  const defs = svgNode('defs');
  const clip = svgNode('clipPath', { id: 'field-clip' });
  clip.append(svgNode('rect', { x: pad.left, y: pad.top, width: w, height: h }));
  defs.append(clip);

  // 2D 电场线小箭头标记
  const marker = svgNode('marker', {
    id: 'ef-arrow',
    viewBox: '0 0 10 10',
    refX: 6,
    refY: 5,
    markerWidth: 5.5,
    markerHeight: 5.5,
    orient: 'auto-start-reverse',
  });
  marker.append(svgNode('path', { d: 'M 0 1.5 L 8.5 5 L 0 8.5 z', fill: '#1A2B4C' }));
  defs.append(marker);

  svgEl.append(defs);

  // 底板与科研坐标网格
  svgEl.append(svgNode('rect', {
    x: pad.left,
    y: pad.top,
    width: w,
    height: h,
    fill: '#faf9f4',
    stroke: '#d8d4c7',
    'stroke-width': 1,
  }));

  for (let gx = -3; gx <= 3; gx += 1) {
    const { px } = physToSvg(gx, 0);
    svgEl.append(svgNode('line', {
      x1: px, y1: pad.top, x2: px, y2: pad.top + h,
      stroke: gx === 0 ? '#b9b3a2' : '#eae6db',
      'stroke-width': gx === 0 ? 1.2 : 1,
    }));
    svgEl.append(svgNode('text', {
      x: px, y: pad.top + h + 15,
      'text-anchor': 'middle', fill: '#6c7673', 'font-size': 11, 'font-family': 'var(--font-mono)',
    }, String(gx)));
  }

  for (let gy = -2; gy <= 2; gy += 1) {
    const { py } = physToSvg(0, gy);
    svgEl.append(svgNode('line', {
      x1: pad.left, y1: py, x2: pad.left + w, y2: py,
      stroke: gy === 0 ? '#b9b3a2' : '#eae6db',
      'stroke-width': gy === 0 ? 1.2 : 1,
    }));
    svgEl.append(svgNode('text', {
      x: pad.left - 7, y: py + 4,
      'text-anchor': 'end', fill: '#6c7673', 'font-size': 11, 'font-family': 'var(--font-mono)',
    }, String(gy)));
  }

  // 坐标轴标题
  svgEl.append(svgNode('text', {
    x: pad.left + w / 2, y: SVG_H - 4,
    'text-anchor': 'middle', fill: '#1A2B4C', 'font-size': 11.5, 'font-weight': 600,
  }, '水平坐标 x (m)'));
  svgEl.append(svgNode('text', {
    x: 13, y: pad.top + h / 2,
    'text-anchor': 'middle', fill: '#1A2B4C', 'font-size': 11.5, 'font-weight': 600,
    transform: `rotate(-90 13 ${pad.top + h / 2})`,
  }, '截面纵坐标 y (m)'));

  svgFieldLayer = svgNode('g', { 'clip-path': 'url(#field-clip)' });
  svgProbeLayer = svgNode('g', { 'clip-path': 'url(#field-clip)' });
  svgEl.append(svgFieldLayer);
  svgEl.append(svgProbeLayer);

  // 指针拖拽检验探针
  let dragging = false;
  const applyPointer = (e) => {
    const pos = svgClientToPhys(e.clientX, e.clientY);
    if (!pos) return;
    setProbePosition(pos.x, pos.y);
  };

  svgEl.addEventListener('pointerdown', (e) => {
    dragging = true;
    svgEl.setPointerCapture?.(e.pointerId);
    applyPointer(e);
  });
  svgEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    applyPointer(e);
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    svgEl.releasePointerCapture?.(e.pointerId);
  };
  svgEl.addEventListener('pointerup', endDrag);
  svgEl.addEventListener('pointercancel', endDrag);

  fieldSvgHost.replaceChildren(svgEl);
}

function render2DFieldLayer() {
  if (!svgFieldLayer) return;
  const charges = buildCharges(state.params);
  const frag = document.createDocumentFragment();

  // 1) 等势线
  if (state.showEquipotentials) {
    for (const c of state.cachedContours2D) {
      const isZero = Math.abs(c.levelV) < 1e-3;
      const stroke = isZero ? '#205749' : c.levelV > 0 ? '#b45309' : '#2563eb';
      for (const poly of c.polylines) {
        if (poly.length < 2) continue;
        const d = poly
          .map((pt, idx) => {
            const s = physToSvg(pt.x, pt.y);
            return `${idx === 0 ? 'M' : 'L'} ${s.px.toFixed(1)} ${s.py.toFixed(1)}`;
          })
          .join(' ');
        frag.append(svgNode('path', {
          d,
          fill: 'none',
          stroke,
          'stroke-width': isZero ? 2.2 : 1.25,
          'stroke-dasharray': isZero ? null : '5 4',
          opacity: isZero ? 0.92 : 0.72,
        }));
      }
      if (isZero && c.polylines[0]?.length > 2) {
        const midPt = c.polylines[0][Math.floor(c.polylines[0].length * 0.15)];
        const sp = physToSvg(midPt.x, midPt.y);
        frag.append(svgNode('text', {
          x: sp.px + 6, y: Math.max(30, sp.py),
          fill: '#205749', 'font-size': 11, 'font-weight': 700,
        }, 'φ = 0 V'));
      }
    }
  }

  // 2) 电场线（带方向箭头）
  if (state.showFieldLines) {
    for (const line of state.cachedLines2D) {
      const pts = line.points;
      if (pts.length < 3) continue;
      // 截取前半与后半以在中段放方向箭头
      const midIdx = Math.max(1, Math.min(pts.length - 2, Math.floor(pts.length * 0.48)));
      const d1 = pts
        .slice(0, midIdx + 1)
        .map((pt, idx) => {
          const s = physToSvg(pt.x, pt.y);
          return `${idx === 0 ? 'M' : 'L'} ${s.px.toFixed(1)} ${s.py.toFixed(1)}`;
        })
        .join(' ');
      const d2 = pts
        .slice(midIdx)
        .map((pt, idx) => {
          const s = physToSvg(pt.x, pt.y);
          return `${idx === 0 ? 'M' : 'L'} ${s.px.toFixed(1)} ${s.py.toFixed(1)}`;
        })
        .join(' ');

      frag.append(svgNode('path', {
        d: d1,
        fill: 'none',
        stroke: '#1A2B4C',
        'stroke-width': 1.35,
        opacity: 0.72,
        'marker-end': 'url(#ef-arrow)',
      }));
      frag.append(svgNode('path', {
        d: d2,
        fill: 'none',
        stroke: '#1A2B4C',
        'stroke-width': 1.35,
        opacity: 0.72,
      }));
    }
  }

  // 3) 源点电荷圆球图标
  for (const c of charges) {
    const sp = physToSvg(c.x, c.y);
    const isZero = Math.abs(c.qUc) < 0.05;
    const isPos = c.qUc > 0;
    const fill = isZero ? '#94a3b8' : isPos ? '#dc2626' : '#2563eb';
    frag.append(svgNode('circle', {
      cx: sp.px, cy: sp.py, r: 11.5,
      fill, stroke: '#ffffff', 'stroke-width': 2,
    }));
    frag.append(svgNode('text', {
      x: sp.px, y: sp.py + 4,
      'text-anchor': 'middle', fill: '#ffffff', 'font-size': 12, 'font-weight': 700,
    }, isZero ? '0' : isPos ? '+' : '−'));
    frag.append(svgNode('text', {
      x: sp.px, y: sp.py + 24,
      'text-anchor': 'middle', fill: '#1A2B4C', 'font-size': 11, 'font-weight': 700,
    }, `${c.label} (${c.qUc > 0 ? '+' : ''}${c.qUc.toFixed(1)}μC)`));
  }

  svgFieldLayer.replaceChildren(frag);
}

function render2DProbeLayer() {
  if (!svgProbeLayer) return;
  const charges = buildCharges(state.params);
  const res = evaluateFieldAt(charges, state.params.probeX, state.params.probeY, 0);
  const sp = physToSvg(state.params.probeX, state.params.probeY);
  const frag = document.createDocumentFragment();

  // 探针实时合场强方向短指示标（仅在 2D 定量视图显示，方便验证叠加方向）
  if (res.eMag > 1e-3) {
    const ux = res.ex / res.eMag;
    const uy = res.ey / res.eMag;
    const lenPx = 28;
    const tx = sp.px + ux * lenPx;
    const ty = sp.py - uy * lenPx; // SVG y 向下
    frag.append(svgNode('line', {
      x1: sp.px, y1: sp.py, x2: tx, y2: ty,
      stroke: '#205749', 'stroke-width': 2.4, 'stroke-linecap': 'round',
    }));
    const ang = Math.atan2(ty - sp.py, tx - sp.px);
    const a1 = ang + Math.PI * 0.8;
    const a2 = ang - Math.PI * 0.8;
    frag.append(svgNode('polygon', {
      points: `${tx.toFixed(1)},${ty.toFixed(1)} ${(tx + Math.cos(a1) * 7).toFixed(1)},${(ty + Math.sin(a1) * 7).toFixed(1)} ${(tx + Math.cos(a2) * 7).toFixed(1)},${(ty + Math.sin(a2) * 7).toFixed(1)}`,
      fill: '#205749',
    }));
  }

  // 探针可拖拽靶环
  const g = svgNode('g', { class: 'field-probe-handle' });
  g.append(svgNode('circle', {
    cx: sp.px, cy: sp.py, r: 12,
    fill: 'rgba(32, 87, 73, 0.16)', stroke: '#205749', 'stroke-width': 1.5,
  }));
  g.append(svgNode('circle', {
    cx: sp.px, cy: sp.py, r: 5.5,
    fill: '#205749', stroke: '#ffffff', 'stroke-width': 1.8,
  }));
  frag.append(g);

  svgProbeLayer.replaceChildren(frag);
}

function renderProfilePlots() {
  const charges = buildCharges(state.params);
  const profile = sampleProfile1D(charges, state.profileAxis, state.params.probeY, 160);
  const isMidPerp = state.profileAxis === 'mid_perp';

  // 计算探针在当前剖面轴上的参考值（若投影在剖面上）
  const probeS = isMidPerp ? state.params.probeY : state.params.probeX;
  const fProbeOnAxis = evaluateFieldAt(
    charges,
    isMidPerp ? 0 : probeS,
    isMidPerp ? probeS : state.profileAxis === 'probe_line' ? state.params.probeY : 0,
    0,
  );
  const eMarkerY = clamp(fProbeOnAxis.eMag / 1000, 0, 180);
  const phiMarkerY = clamp(fProbeOnAxis.phi / 1000, -140, 140);

  const eMax = Math.max(40, ...profile.ePoints.map((p) => p.y));
  const phiAbsMax = Math.max(40, ...profile.phiPoints.map((p) => Math.abs(p.y)));

  renderSciPlot(plotEHost, {
    width: 340,
    height: 205,
    padding: { top: 22, right: 14, bottom: 36, left: 48 },
    xDomain: [profile.spanMin, profile.spanMax],
    yDomain: [0, Math.min(190, Math.ceil(eMax * 1.12))],
    xLabel: profile.xLabel,
    yLabel: '场强 E (kN/C)',
    vLines: [{ x: 0, color: '#8a9490', dash: '3 3', label: isMidPerp ? '中点' : 'x=0' }],
    series: [{ points: profile.ePoints, color: '#205749', width: 2.2, fill: '#205749', fillOpacity: 0.14, baseline: 0 }],
    markers: [{ x: probeS, y: eMarkerY, color: '#1A2B4C', radius: 4.5 }],
    legend: [{ label: 'E 剖面', color: '#205749' }],
  });

  renderSciPlot(plotPhiHost, {
    width: 340,
    height: 205,
    padding: { top: 22, right: 14, bottom: 36, left: 48 },
    xDomain: [profile.spanMin, profile.spanMax],
    yDomain: [-Math.min(150, Math.ceil(phiAbsMax * 1.12)), Math.min(150, Math.ceil(phiAbsMax * 1.12))],
    xLabel: profile.xLabel,
    yLabel: '电势 φ (kV)',
    vLines: [{ x: 0, color: '#8a9490', dash: '3 3' }],
    hLines: [{ y: 0, color: '#205749', dash: '4 4' }],
    series: [{ points: profile.phiPoints, color: '#1A2B4C', width: 2.2 }],
    markers: [{ x: probeS, y: phiMarkerY, color: '#b45309', radius: 4.5 }],
    legend: [{ label: 'φ 剖面', color: '#1A2B4C' }],
  });
}

// ─────────────────────────────────────────────────────────────
// 状态同步与 UI 事件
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
    render2DFieldLayer();
    render2DProbeLayer();
    renderProfilePlots();
  }
}

function updateProbeReadouts() {
  const charges = buildCharges(state.params);
  const f = evaluateFieldAt(charges, state.params.probeX, state.params.probeY, 0);

  readoutPos.textContent = `(${formatNumber(state.params.probeX, 2)}, ${formatNumber(state.params.probeY, 2)}) m`;
  valE.textContent = formatFieldVal(f.eMag, false);
  valPhi.textContent = formatPotentialVal(f.phi);
  valEx.textContent = formatFieldVal(f.ex, true);
  valEy.textContent = formatFieldVal(f.ey, true);
  probeTip.hidden = !f.nearCharge;

  labelPx.textContent = `${formatNumber(state.params.probeX, 2)} m`;
  labelPy.textContent = `${formatNumber(state.params.probeY, 2)} m`;
  sliderPx.value = String(state.params.probeX);
  sliderPy.value = String(state.params.probeY);
}

function setProbePosition(x, y) {
  state.params.probeX = clamp(x, -3.0, 3.0);
  state.params.probeY = clamp(y, -1.8, 1.8);
  updateProbeReadouts();
  update3DProbePosition();
  if (state.view === '2d') {
    render2DProbeLayer();
    renderProfilePlots();
  }
}

function syncPresetButtons() {
  const p = state.params.preset;
  presetDipole.setAttribute('aria-pressed', String(p === 'dipole'));
  presetSame.setAttribute('aria-pressed', String(p === 'same'));
  presetSingle.setAttribute('aria-pressed', String(p === 'single'));

  const isSingle = p === 'single';
  sliderQ2.disabled = isSingle;
  sliderDist.disabled = isSingle;
  rowQ2.classList.toggle('is-disabled', isSingle);
  rowDist.classList.toggle('is-disabled', isSingle);
}

function syncChargeLabels() {
  const q1 = state.params.q1Uc;
  const q2 = state.params.q2Uc;
  labelQ1.textContent = `${q1 > 0 ? '+' : ''}${formatNumber(q1, 1)} μC`;
  labelQ2.textContent = state.params.preset === 'single' ? '未使用' : `${q2 > 0 ? '+' : ''}${formatNumber(q2, 1)} μC`;
  labelDist.textContent = `${formatNumber(state.params.distanceM, 1)} m`;
  sliderQ1.value = String(q1);
  sliderQ2.value = String(q2);
  sliderDist.value = String(state.params.distanceM);
}

function refreshFieldDataAndViews() {
  const charges = buildCharges(state.params);
  state.cachedLines2D = generateFieldLines2D(charges);
  state.cachedContours2D = generateEquipotentialContours2D(charges, VIEW_BOUNDS);

  syncPresetButtons();
  syncChargeLabels();
  updateProbeReadouts();
  update3DProbePosition();
  rebuild3DField();

  if (state.view === '2d') {
    render2DFieldLayer();
    render2DProbeLayer();
    renderProfilePlots();
  }
}

function applyPreset(presetKey) {
  const cfg = PRESET_CONFIGS[presetKey];
  if (!cfg) return;
  state.params.preset = presetKey;
  state.params.q1Uc = cfg.q1Uc;
  state.params.q2Uc = cfg.q2Uc;
  state.params.distanceM = cfg.distanceM;
  refreshFieldDataAndViews();
}

function setProfileAxis(axis) {
  state.profileAxis = axis;
  profXAxis.setAttribute('aria-pressed', String(axis === 'x_axis'));
  profMidPerp.setAttribute('aria-pressed', String(axis === 'mid_perp'));
  profProbe.setAttribute('aria-pressed', String(axis === 'probe_line'));
  if (state.view === '2d') renderProfilePlots();
}

// ─────────────────────────────────────────────────────────────
// 动画主循环
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.running && flowTracks.length > 0) {
    state.flowPhase = (state.flowPhase + dt * 0.34) % 1;
    for (const tr of flowTracks) {
      const u = (state.flowPhase + tr.offset) % 1;
      tr.curve.getPointAt(u, tr.dot.position);
    }
  }

  if (stage3d && state.view === '3d') {
    stage3d.render();
  }
}

// ─────────────────────────────────────────────────────────────
// 事件绑定与初始化
// ─────────────────────────────────────────────────────────────
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

presetDipole.addEventListener('click', () => applyPreset('dipole'));
presetSame.addEventListener('click', () => applyPreset('same'));
presetSingle.addEventListener('click', () => applyPreset('single'));

chkFieldLines.addEventListener('change', () => {
  state.showFieldLines = chkFieldLines.checked;
  rebuild3DField();
  if (state.view === '2d') render2DFieldLayer();
});

chkEquipotentials.addEventListener('change', () => {
  state.showEquipotentials = chkEquipotentials.checked;
  rebuild3DField();
  if (state.view === '2d') render2DFieldLayer();
});

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停场流光' : '继续场流光';
});

btnReset.addEventListener('click', () => {
  state.params = { ...DEFAULT_PARAMS };
  state.showFieldLines = true;
  state.showEquipotentials = true;
  chkFieldLines.checked = true;
  chkEquipotentials.checked = true;
  refreshFieldDataAndViews();
});

sliderQ1.addEventListener('input', () => {
  state.params.q1Uc = Number(sliderQ1.value);
  refreshFieldDataAndViews();
});
sliderQ2.addEventListener('input', () => {
  state.params.q2Uc = Number(sliderQ2.value);
  refreshFieldDataAndViews();
});
sliderDist.addEventListener('input', () => {
  state.params.distanceM = Number(sliderDist.value);
  refreshFieldDataAndViews();
});
sliderPx.addEventListener('input', () => {
  setProbePosition(Number(sliderPx.value), state.params.probeY);
});
sliderPy.addEventListener('input', () => {
  setProbePosition(state.params.probeX, Number(sliderPy.value));
});

$('probe-mid')?.addEventListener('click', () => setProbePosition(0, 0));
$('probe-perp')?.addEventListener('click', () => setProbePosition(0, 1.0));
$('probe-outer')?.addEventListener('click', () => setProbePosition(2.0, 0));

profXAxis.addEventListener('click', () => setProfileAxis('x_axis'));
profMidPerp.addEventListener('click', () => setProfileAxis('mid_perp'));
profProbe.addEventListener('click', () => setProfileAxis('probe_line'));

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-top')?.addEventListener('click', () => stage3d?.setPose({ theta: 0, phi: 0.19, radius: 9.2, target: [0, STAGE_PLANE_Y, 0] }));
$('cam-midplane')?.addEventListener('click', () => stage3d?.setPose({ theta: 1.57, phi: 1.24, radius: 7.4, target: [0, STAGE_PLANE_Y, 0] }));

init2DFieldSvg();
build3DLab();
refreshFieldDataAndViews();
requestAnimationFrame(tick);

import { formatNumber } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  buildControlVariableAnalysis,
  evaluateAmpereEquilibrium,
  sampleEquilibriumCurve,
  stepPendulumState,
} from './physics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const state = {
  params: { ...DEFAULT_PARAMS },
  running: true,
  view: '3d',
  activeVar: 'I', // 'I' | 'L' | 'sinTheta'
  recordedByVar: {
    I: [],
    L: [],
    sinTheta: [],
  },
  pendulum: {
    angle: 0,
    omega: 0,
  },
  flowPhase: 0,
  tiltVisualRad: 0,
  polarityVisualRad: 0,
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const dirForwardBtn = $('dir-forward');
const dirOffBtn = $('dir-off');
const dirReverseBtn = $('dir-reverse');
const polNsBtn = $('pol-ns');
const polSnBtn = $('pol-sn');
const magBtns = [$('mag-1'), $('mag-2'), $('mag-3')];

const btnPlayPause = $('btn-play-pause');
const btnPresetTypical = $('btn-preset-typical');
const btnPresetParallel = $('btn-preset-parallel');
const btnReset = $('btn-reset');

const sliderB = $('slider-b');
const sliderI = $('slider-i');
const sliderL = $('slider-l');
const sliderTheta = $('slider-theta');
const sliderM = $('slider-m');

const labelB = $('label-b');
const labelI = $('label-i');
const labelL = $('label-l');
const labelTheta = $('label-theta');
const labelM = $('label-m');

const readoutDir = $('readout-dir');
const valForce = $('val-force');
const valAlpha = $('val-alpha');
const valTan = $('val-tan');
const valTension = $('val-tension');

const varIBtn = $('var-I');
const varLBtn = $('var-L');
const varSinBtn = $('var-sin');
const btnRecordPoint = $('btn-record-point');
const btnClearPoints = $('btn-clear-points');

const plotControlVarHost = $('plot-control-var');
const plotAlphaHost = $('plot-alpha');
const fbdHost = $('fbd-diagram');
const fitEq = $('fit-eq');
const fitR2 = $('fit-r2');
const fitMeaning = $('fit-meaning');
const badgeDir2d = $('badge-dir-2d');
const badgeTan2d = $('badge-tan-2d');

// ─────────────────────────────────────────────────────────────
// 3D 实验台构建（纯净物理装置，无 ArrowHelper、无浮空文字）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function createMagnetUnit(THREE, redMat, blueMat, yokeMat) {
  const unit = new THREE.Group();
  // 上磁极板（默认 N 极红色，y = +0.56）
  const topPole = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 0.56), redMat);
  topPole.position.set(-0.2, 0.56, 0);
  topPole.castShadow = true;
  topPole.receiveShadow = true;
  unit.add(topPole);

  // 下磁极板（默认 S 极蓝色，y = -0.56）
  const bottomPole = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 0.56), blueMat);
  bottomPole.position.set(-0.2, -0.56, 0);
  bottomPole.castShadow = true;
  bottomPole.receiveShadow = true;
  unit.add(bottomPole);

  // 左侧背轭（充分外扩至 x = -1.95，避免与偏摆导体棒发生穿模）
  const topArm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.56), yokeMat);
  topArm.position.set(-1.38, 0.56, 0);
  topArm.castShadow = true;
  unit.add(topArm);

  const bottomArm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.56), yokeMat);
  bottomArm.position.set(-1.38, -0.56, 0);
  bottomArm.castShadow = true;
  unit.add(bottomArm);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.34, 0.56), yokeMat);
  spine.position.set(-1.86, 0, 0);
  spine.castShadow = true;
  unit.add(spine);

  return unit;
}

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.48, phi: 1.04, radius: 9.6, target: [0, 1.4, 0.15] },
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

  // 1) 实验台桌面与网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.34, 7.2),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0, -0.17, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(11.2, 18, 0xcbc4b4, 0xdad4c6);
  grid.position.y = 0.004;
  scene.add(grid);

  // 2) 中心绝缘底座与前后龙门悬架（立柱在 ±z 两侧，完全不遮挡 ±x 偏摆）
  const rigBase = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.18, 4.8),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.58, metalness: 0.12 }),
  );
  rigBase.position.set(0, 0.09, 0);
  rigBase.receiveShadow = true;
  rigBase.castShadow = true;
  scene.add(rigBase);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.65 });
  const frontPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 3.2, 16), pillarMat);
  frontPillar.position.set(0, 1.78, 2.08);
  frontPillar.castShadow = true;
  scene.add(frontPillar);

  const backPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 3.2, 16), pillarMat);
  backPillar.position.set(0, 1.78, -2.08);
  backPillar.castShadow = true;
  scene.add(backPillar);

  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 4.45), pillarMat);
  topBeam.position.set(0, 3.36, 0);
  topBeam.castShadow = true;
  scene.add(topBeam);

  // 实体量角刻度弧板（安装在后悬点附近，直观读取偏摆角 α）
  const arcBoard = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.48, 36, 1, -Math.PI * 0.78, Math.PI * 0.56),
    new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.45, side: THREE.DoubleSide }),
  );
  arcBoard.position.set(0, 3.26, -1.32);
  scene.add(arcBoard);

  // 刻度线（每 15° 一条，0° 中心红色）
  for (let deg = -45; deg <= 45; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const rIn = deg === 0 ? 0.68 : deg % 30 === 0 ? 0.92 : 1.08;
    const rOut = 1.42;
    const pts = [
      new THREE.Vector3(Math.sin(rad) * rIn, -Math.cos(rad) * rIn, 0.015),
      new THREE.Vector3(Math.sin(rad) * rOut, -Math.cos(rad) * rOut, 0.015),
    ];
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: deg === 0 ? 0xb91c1c : 0x1a2b4c }),
    );
    line.position.set(0, 3.26, -1.32);
    scene.add(line);
  }

  // 3) 摆动组件（两根轻质悬线 + 水平通电铜棒 + 量角指针）
  const pendulumPivot = new THREE.Group();
  pendulumPivot.position.set(0, 3.26, 0);

  const wireHangMat = new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.7, roughness: 0.3 });
  const ropeLen = 1.72;
  const ropeGeo = new THREE.CylinderGeometry(0.018, 0.018, ropeLen, 10);

  const wireFront = new THREE.Mesh(ropeGeo, wireHangMat);
  wireFront.position.set(0, -ropeLen / 2, 1.12);
  pendulumPivot.add(wireFront);

  const wireBack = new THREE.Mesh(ropeGeo, wireHangMat);
  wireBack.position.set(0, -ropeLen / 2, -1.12);
  pendulumPivot.add(wireBack);

  // 水平铜导体棒（静止时中心位于 y = 3.26 - 1.72 = 1.54）
  const rodMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.22 });
  const conductorRod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.52, 20), rodMat);
  conductorRod.rotation.x = Math.PI / 2;
  conductorRod.position.set(0, -ropeLen, 0);
  conductorRod.castShadow = true;
  pendulumPivot.add(conductorRod);

  // 量角指示指针（对应后方刻度板）
  const arcPointer = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 1.38, 0.02),
    new THREE.MeshBasicMaterial({ color: 0x205749 }),
  );
  arcPointer.position.set(0, -0.69, -1.29);
  pendulumPivot.add(arcPointer);

  // 导体棒内流动的电流脉冲球（展示真实电流方向与大小）
  const flowDots = [];
  const flowDotGeo = new THREE.SphereGeometry(0.072, 12, 12);
  const flowDotMat = new THREE.MeshBasicMaterial({ color: 0x205749 });
  for (let i = 0; i < 6; i += 1) {
    const dot = new THREE.Mesh(flowDotGeo, flowDotMat);
    dot.position.set(0, -ropeLen, 0);
    pendulumPivot.add(dot);
    flowDots.push(dot);
  }

  scene.add(pendulumPivot);

  // 4) 可俯仰蹄形磁铁组（以导体棒静止中心 (0, 1.54, 0) 为倾转中心）
  const magnetPivot = new THREE.Group();
  magnetPivot.position.set(0, 1.54, 0);

  // 倾转支架底座与托架（随 magnetPivot 旋转，展现 θ 调节机构）
  const cradleRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.045, 12, 36, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.5 }),
  );
  cradleRing.rotation.y = Math.PI / 2;
  cradleRing.rotation.z = Math.PI;
  cradleRing.position.set(-1.86, 0, 0);
  scene.add(cradleRing);

  const polarityGroup = new THREE.Group();
  magnetPivot.add(polarityGroup);

  const redPoleMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.35 });
  const bluePoleMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.35 });
  const yokeMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.55 });

  // 3 块蹄形磁铁沿 z 轴排列
  const zOffsets = [-0.66, 0, 0.66];
  const magnetUnits = zOffsets.map((zPos) => {
    const u = createMagnetUnit(THREE, redPoleMat, bluePoleMat, yokeMat);
    u.position.set(0, 0, zPos);
    polarityGroup.add(u);
    return u;
  });

  scene.add(magnetPivot);

  // 备用磁铁托盘（台面左前角，视觉呼应未被选中的磁铁不会突兀消失）
  const trayBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.12, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xd6d3c9, roughness: 0.72 }),
  );
  trayBase.position.set(-3.9, 0.06, 0.1);
  trayBase.receiveShadow = true;
  scene.add(trayBase);

  // 5) 直流电源（左后）
  const psuGroup = new THREE.Group();
  psuGroup.position.set(-3.75, 0, -1.95);
  const psuBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.35, 1.35),
    new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.45, metalness: 0.2 }),
  );
  psuBody.position.y = 0.675;
  psuBody.castShadow = true;
  psuGroup.add(psuBody);

  const psuPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 1.05, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.5 }),
  );
  psuPanel.position.set(0, 0.72, 0.68);
  psuGroup.add(psuPanel);

  const psuLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.85,
  });
  const psuLed = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), psuLedMat);
  psuLed.position.set(-0.55, 1.02, 0.73);
  psuGroup.add(psuLed);
  scene.add(psuGroup);

  // 6) 双向指针电流表（右后）
  const meterGroup = new THREE.Group();
  meterGroup.position.set(3.45, 0, -1.65);
  const meterBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 1.38, 1.05),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.06 }),
  );
  meterBody.position.y = 0.69;
  meterBody.castShadow = true;
  meterGroup.add(meterBody);

  const dialFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 0.88),
    new THREE.MeshBasicMaterial({ color: 0xfffdf8 }),
  );
  dialFace.position.set(0, 0.78, 0.535);
  meterGroup.add(dialFace);

  const arcPts = [];
  for (let i = 0; i <= 24; i += 1) {
    const a = -0.82 + (1.64 * i) / 24;
    arcPts.push(new THREE.Vector3(Math.sin(a) * 0.56, 0.4 + Math.cos(a) * 0.56, 0.545));
  }
  meterGroup.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(arcPts),
      new THREE.LineBasicMaterial({ color: 0x1a2b4c }),
    ),
  );

  const meterNeedlePivot = new THREE.Group();
  meterNeedlePivot.position.set(0, 0.4, 0.555);
  const meterNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.58, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  meterNeedle.position.y = 0.26;
  meterNeedlePivot.add(meterNeedle);
  meterGroup.add(meterNeedlePivot);
  scene.add(meterGroup);

  // 7) 滑动变阻器（右前）
  const rheoGroup = new THREE.Group();
  rheoGroup.position.set(3.2, 0, 1.85);
  const rheoBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.18, 0.78),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
  );
  rheoBase.position.y = 0.09;
  rheoBase.castShadow = true;
  rheoGroup.add(rheoBase);

  const rheoCoil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 1.75, 22),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.35 }),
  );
  rheoCoil.rotation.z = Math.PI / 2;
  rheoCoil.position.y = 0.45;
  rheoCoil.castShadow = true;
  rheoGroup.add(rheoCoil);

  const sliderBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1.9, 12),
    pillarMat,
  );
  sliderBar.rotation.z = Math.PI / 2;
  sliderBar.position.y = 0.85;
  rheoGroup.add(sliderBar);

  const rheoSlider = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.28, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x1c2422, roughness: 0.45 }),
  );
  rheoSlider.position.set(0, 0.82, 0);
  rheoSlider.castShadow = true;
  rheoGroup.add(rheoSlider);
  scene.add(rheoGroup);

  // 8) 换向开关（左前）
  const swGroup = new THREE.Group();
  swGroup.position.set(-1.55, 0, 2.35);
  const swBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.16, 0.96),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.65 }),
  );
  swBase.position.y = 0.08;
  swBase.castShadow = true;
  swGroup.add(swBase);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.25, metalness: 0.85 });
  const bladePivot = new THREE.Group();
  bladePivot.position.set(0, 0.26, 0.25);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.72), brassMat);
  blade.position.set(0, 0, -0.32);
  bladePivot.add(blade);
  swGroup.add(bladePivot);
  scene.add(swGroup);

  // 9) 实景连接铜导线
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.35 });
  const makeWire = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.038, 8, false), wireMat));
  };
  makeWire([[-3.2, 0.4, -1.28], [-2.5, 0.22, 0.6], [-1.55, 0.26, 2.35]]);
  makeWire([[-0.9, 0.26, 2.2], [0.2, 0.18, 2.25], [0, 0.22, 2.08]]);
  makeWire([[0, 0.22, -2.08], [1.6, 0.22, -1.95], [2.6, 0.35, -1.65]]);
  makeWire([[4.2, 0.35, -1.65], [4.3, 0.24, 0.2], [4.1, 0.36, 1.85]]);
  makeWire([[2.2, 0.36, 1.85], [1.5, 0.2, 2.35], [-2.2, 0.2, 2.35], [-4.1, 0.4, -1.28]]);

  sceneParts = {
    pendulumPivot,
    magnetPivot,
    polarityGroup,
    magnetUnits,
    flowDots,
    flowDotMat,
    meterNeedlePivot,
    rheoSlider,
    bladePivot,
    psuLedMat,
  };
}

// ─────────────────────────────────────────────────────────────
// 2D 视图绘制（控制变量拟合 + 独立质点受力图 FBD + α-F 曲线）
// ─────────────────────────────────────────────────────────────
function svgEl(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function drawArrow(parent, x1, y1, x2, y2, color, markerId) {
  parent.append(
    svgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: color,
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
      'marker-end': `url(#${markerId})`,
    }),
  );
}

function renderFBDDiagram(eq) {
  const W = 320;
  const H = 228;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': '导体棒横截面受力分析与矢量分解图',
  });

  const defs = svgEl('defs');
  const addMarker = (id, color) => {
    const m = svgEl('marker', {
      id,
      viewBox: '0 0 10 10',
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto-start-reverse',
    });
    m.append(svgEl('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: color }));
    defs.append(m);
  };
  addMarker('arr-g', '#1A2B4C');
  addMarker('arr-f', '#205749');
  addMarker('arr-t', '#b45309');
  svg.append(defs);

  // 背景与竖直参考线
  const pivotX = W / 2;
  const pivotY = 26;
  const ropePx = 92;
  const alphaRad = eq.signedAlphaRad;
  const bobX = pivotX + ropePx * Math.sin(alphaRad);
  const bobY = pivotY + ropePx * Math.cos(alphaRad);

  // 顶部支点横梁与竖直中心虚线
  svg.append(svgEl('line', { x1: pivotX - 60, y1: pivotY, x2: pivotX + 60, y2: pivotY, stroke: '#64748b', 'stroke-width': 3 }));
  svg.append(svgEl('line', { x1: pivotX, y1: pivotY, x2: pivotX, y2: H - 20, stroke: '#cbd5e1', 'stroke-width': 1.3, 'stroke-dasharray': '4 4' }));

  // 悬线
  svg.append(svgEl('line', { x1: pivotX, y1: pivotY, x2: bobX, y2: bobY, stroke: '#b45309', 'stroke-width': 2 }));

  // 偏摆角弧线与标注
  if (Math.abs(eq.alphaDeg) > 1.5) {
    const arcR = 34;
    const ax = pivotX + arcR * Math.sin(alphaRad);
    const ay = pivotY + arcR * Math.cos(alphaRad);
    const sweep = alphaRad > 0 ? 0 : 1;
    svg.append(
      svgEl('path', {
        d: `M ${pivotX} ${pivotY + arcR} A ${arcR} ${arcR} 0 0 ${sweep} ${ax.toFixed(1)} ${ay.toFixed(1)}`,
        fill: 'none',
        stroke: '#b45309',
        'stroke-width': 1.5,
      }),
    );
    const labelX = pivotX + (alphaRad > 0 ? 18 : -34);
    svg.append(
      svgEl(
        'text',
        { x: labelX, y: pivotY + 46, fill: '#b45309', 'font-size': 11.5, 'font-weight': 700 },
        `α=${formatNumber(eq.alphaDeg, 1)}°`,
      ),
    );
  }

  // 力矢比例尺
  const gLen = 58;
  const fLen = Math.min(92, gLen * eq.tanAlpha) * eq.directionSign;

  // 重力 mg（竖直向下）
  drawArrow(svg, bobX, bobY, bobX, bobY + gLen, '#1A2B4C', 'arr-g');
  svg.append(
    svgEl(
      'text',
      { x: bobX + 8, y: bobY + gLen - 2, fill: '#1A2B4C', 'font-size': 11.5, 'font-weight': 700 },
      `mg=${formatNumber(eq.weight, 3)}N`,
    ),
  );

  // 安培力 F（水平）
  if (Math.abs(fLen) > 4) {
    drawArrow(svg, bobX, bobY, bobX + fLen, bobY, '#205749', 'arr-f');
    const fTextX = fLen > 0 ? Math.min(W - 68, bobX + fLen + 5) : Math.max(8, bobX + fLen - 64);
    svg.append(
      svgEl(
        'text',
        { x: fTextX, y: bobY - 7, fill: '#205749', 'font-size': 11.5, 'font-weight': 700 },
        `F=${formatNumber(eq.forceMag, 3)}N`,
      ),
    );
  }

  // 拉力 T（沿悬线向上）
  const tUnitX = -Math.sin(alphaRad);
  const tUnitY = -Math.cos(alphaRad);
  const tLen = Math.hypot(gLen, fLen);
  drawArrow(svg, bobX, bobY, bobX + tUnitX * Math.min(72, tLen), bobY + tUnitY * Math.min(72, tLen), '#b45309', 'arr-t');
  svg.append(
    svgEl(
      'text',
      { x: bobX + tUnitX * 56 + (alphaRad >= 0 ? -42 : 10), y: bobY + tUnitY * 56 - 2, fill: '#b45309', 'font-size': 11.5, 'font-weight': 700 },
      `T=${formatNumber(eq.tension, 3)}N`,
    ),
  );

  // 导体棒横截面圆点 + 电流符号（⊙ 或 ⊗）
  svg.append(svgEl('circle', { cx: bobX, cy: bobY, r: 9.5, fill: '#f59e0b', stroke: '#1c2422', 'stroke-width': 1.8 }));
  if (!eq.powerOn || eq.effectiveI <= 0) {
    svg.append(svgEl('text', { x: bobX, y: bobY + 3.5, 'text-anchor': 'middle', fill: '#1c2422', 'font-size': 10, 'font-weight': 700 }, '0'));
  } else if (eq.currentDir > 0) {
    svg.append(svgEl('circle', { cx: bobX, cy: bobY, r: 2.6, fill: '#1c2422' }));
  } else {
    svg.append(svgEl('line', { x1: bobX - 4.5, y1: bobY - 4.5, x2: bobX + 4.5, y2: bobY + 4.5, stroke: '#1c2422', 'stroke-width': 1.8 }));
    svg.append(svgEl('line', { x1: bobX + 4.5, y1: bobY - 4.5, x2: bobX - 4.5, y2: bobY + 4.5, stroke: '#1c2422', 'stroke-width': 1.8 }));
  }

  // 磁场方向小图例（左下角）
  const bDirLabel = eq.magnetPolarity > 0 ? 'B 竖直向下 (上N下S)' : 'B 竖直向上 (上S下N)';
  svg.append(svgEl('text', { x: 10, y: H - 8, fill: '#6c7673', 'font-size': 11 }, bDirLabel));

  fbdHost.replaceChildren(svg);
}

function render2DViews() {
  const eq = evaluateAmpereEquilibrium(state.params);
  const recorded = state.recordedByVar[state.activeVar] || [];
  const analysis = buildControlVariableAnalysis(state.params, state.activeVar, recorded);

  const yMaxVar = Math.max(
    0.15,
    analysis.theoreticalSlope * analysis.xMax * 1.15,
    analysis.currentForce * 1.25,
    ...analysis.scatterPoints.map((pt) => pt.y * 1.15),
  );

  renderSciPlot(plotControlVarHost, {
    width: 660,
    height: 215,
    xDomain: [0, analysis.xMax],
    yDomain: [0, yMaxVar],
    xLabel: analysis.xLabel,
    yLabel: '安培力 F (N)',
    series: [
      { points: analysis.theoryPoints, color: '#94a3b8', dash: '5 4', width: 1.6 },
      { points: analysis.fitPoints, color: '#205749', width: 2.3 },
      { type: 'scatter', points: analysis.scatterPoints, color: '#b45309', radius: 4 },
    ],
    markers: [{ x: analysis.currentX, y: analysis.currentForce, color: '#1A2B4C', radius: 5 }],
    legend: [
      { label: '最小二乘拟合', color: '#205749' },
      { label: '理论正比线', color: '#94a3b8', dash: '5 4' },
      { label: '采样点', color: '#b45309' },
    ],
  });

  const reg = analysis.regression;
  const varSymbol = state.activeVar === 'L' ? 'L' : state.activeVar === 'sinTheta' ? 'sinθ' : 'I';
  if (reg.valid) {
    fitEq.textContent = `F = ${formatNumber(reg.slope, 4)}·${varSymbol} ${reg.intercept >= 0 ? '+' : '−'} ${formatNumber(Math.abs(reg.intercept), 4)}`;
    fitR2.textContent = formatNumber(reg.r2, 4);
    fitMeaning.textContent = analysis.derivedText;
  } else {
    fitEq.textContent = '请至少记录 2 组不同自变量点';
    fitR2.textContent = '—';
    fitMeaning.textContent = '—';
  }

  // α-F 平衡偏摆角曲线
  const fMaxCurve = Math.max(0.25, eq.forceMag * 1.35);
  const alphaCurve = sampleEquilibriumCurve(eq.mass, fMaxCurve, 50);
  renderSciPlot(plotAlphaHost, {
    width: 390,
    height: 228,
    xDomain: [0, fMaxCurve],
    yDomain: [0, 80],
    xLabel: '安培力 F (N)',
    yLabel: '偏摆角 α (°)',
    vLines: [{ x: eq.forceMag, color: '#b45309', label: `F=${formatNumber(eq.forceMag, 3)}N` }],
    series: [{ points: alphaCurve, color: '#1A2B4C', width: 2.4 }],
    markers: [{ x: eq.forceMag, y: eq.alphaDeg, color: '#205749', radius: 5 }],
    legend: [{ label: 'α = arctan(F/mg)', color: '#1A2B4C' }],
  });

  renderFBDDiagram(eq);
}

// ─────────────────────────────────────────────────────────────
// 状态同步与读数更新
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
    render2DViews();
  }
}

function updateButtonsUI() {
  const { powerOn, currentDir, magnetPolarity, magnetCount } = state.params;
  dirForwardBtn.setAttribute('aria-pressed', String(powerOn && currentDir > 0));
  dirOffBtn.setAttribute('aria-pressed', String(!powerOn));
  dirReverseBtn.setAttribute('aria-pressed', String(powerOn && currentDir < 0));

  polNsBtn.setAttribute('aria-pressed', String(magnetPolarity > 0));
  polSnBtn.setAttribute('aria-pressed', String(magnetPolarity < 0));

  magBtns.forEach((btn, idx) => {
    btn.setAttribute('aria-pressed', String(magnetCount === idx + 1));
  });

  varIBtn.setAttribute('aria-pressed', String(state.activeVar === 'I'));
  varLBtn.setAttribute('aria-pressed', String(state.activeVar === 'L'));
  varSinBtn.setAttribute('aria-pressed', String(state.activeVar === 'sinTheta'));
}

function updateReadoutsAndSliders() {
  const eq = evaluateAmpereEquilibrium(state.params);

  sliderB.value = String(eq.B);
  sliderI.value = String(eq.I);
  sliderL.value = String(eq.L);
  sliderTheta.value = String(eq.thetaDeg);
  sliderM.value = String(eq.mass);

  labelB.textContent = `${formatNumber(eq.B, 2)} T`;
  labelI.textContent = `${formatNumber(eq.I, 2)} A`;
  labelL.textContent = `${formatNumber(eq.L, 2)} m`;
  labelTheta.textContent = `${Math.round(eq.thetaDeg)}° (sinθ = ${formatNumber(eq.sinTheta, 3)})`;
  labelM.textContent = `${formatNumber(eq.mass, 3)} kg`;

  const fPrefix = eq.signedForce > 0 ? '+' : eq.signedForce < 0 ? '−' : '';
  const aPrefix = eq.signedAlphaDeg > 0 ? '+' : eq.signedAlphaDeg < 0 ? '−' : '';
  valForce.textContent = `${fPrefix}${formatNumber(Math.abs(eq.signedForce), 3)} N`;
  valAlpha.textContent = `${aPrefix}${formatNumber(Math.abs(eq.signedAlphaDeg), 2)}°`;
  valTan.textContent = formatNumber(eq.tanAlpha, 4);
  valTension.textContent = `${formatNumber(eq.tension, 3)} N`;

  let dirLabel = '竖直静止（F = 0）';
  if (eq.directionSign > 0) dirLabel = '向右偏摆（+x）';
  else if (eq.directionSign < 0) dirLabel = '向左偏摆（−x）';
  readoutDir.textContent = dirLabel;
  badgeDir2d.textContent = dirLabel;
  badgeTan2d.textContent = `tanα = ${formatNumber(eq.tanAlpha, 4)}`;

  updateButtonsUI();
  if (state.view === '2d') render2DViews();
}

function syncSlidersToState() {
  state.params.B = Number(sliderB.value);
  state.params.I = Number(sliderI.value);
  state.params.L = Number(sliderL.value);
  state.params.thetaDeg = Number(sliderTheta.value);
  state.params.mass = Number(sliderM.value);

  // 根据有效长度自动匹配磁铁数量可视化（1~3 块）
  state.params.magnetCount = state.params.L <= 0.075 ? 1 : state.params.L <= 0.125 ? 2 : 3;
  updateReadoutsAndSliders();
}

function applyPreset(preset) {
  state.params = { ...DEFAULT_PARAMS, ...preset };
  updateReadoutsAndSliders();
}

// ─────────────────────────────────────────────────────────────
// 主动画循环
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  const eq = evaluateAmpereEquilibrium(state.params);
  if (state.running) {
    state.pendulum = stepPendulumState(state.pendulum, eq.signedAlphaRad, dt);
  } else {
    state.pendulum.angle = eq.signedAlphaRad;
    state.pendulum.omega = 0;
  }

  if (stage3d && sceneParts) {
    sceneParts.pendulumPivot.rotation.z = state.pendulum.angle;

    // 磁铁倾转角 β = 90° - θ（在 yz 平面倾转，保证与 z 轴导体棒夹角精确为 θ 且安培力始终水平）
    const targetTilt = ((90 - eq.thetaDeg) * Math.PI) / 180;
    state.tiltVisualRad += (targetTilt - state.tiltVisualRad) * Math.min(1, dt * 10);
    sceneParts.magnetPivot.rotation.x = state.tiltVisualRad;

    // 磁铁极性翻转（绕 x 轴 180° 上N下S <-> 上S下N，背轭保持在 -x 侧绝不穿模）
    const targetPolarityRad = eq.magnetPolarity > 0 ? 0 : Math.PI;
    state.polarityVisualRad += (targetPolarityRad - state.polarityVisualRad) * Math.min(1, dt * 10);
    sceneParts.polarityGroup.rotation.x = state.polarityVisualRad;

    // 接入蹄形磁铁数量：工作中的位于中心，未接入的平滑收放到台面托盘上
    const count = eq.magnetCount;
    const zWork = count === 1 ? [0] : count === 2 ? [-0.36, 0.36] : [-0.66, 0, 0.66];
    const zScale = count === 3 && eq.L > 0.15 ? eq.L / 0.15 : 1;
    sceneParts.magnetUnits.forEach((unit, idx) => {
      if (idx < count) {
        unit.visible = true;
        unit.position.set(0, 0, zWork[idx] * Math.min(1.4, zScale));
        unit.scale.set(1, 1, Math.min(1.4, zScale));
      } else {
        unit.visible = false;
      }
    });

    // 换向开关刀闸、电流表指针、滑动变阻器滑片、电源指示灯
    const targetBlade = !eq.powerOn ? 0 : eq.currentDir > 0 ? 0.55 : -0.55;
    sceneParts.bladePivot.rotation.y += (targetBlade - sceneParts.bladePivot.rotation.y) * Math.min(1, dt * 10);

    const signedI = eq.powerOn ? eq.currentDir * eq.I : 0;
    const targetNeedle = -(signedI / 5.0) * 0.76;
    sceneParts.meterNeedlePivot.rotation.z += (targetNeedle - sceneParts.meterNeedlePivot.rotation.z) * Math.min(1, dt * 12);

    const rheoX = 0.78 - (eq.I / 5.0) * 1.56;
    sceneParts.rheoSlider.position.x += (rheoX - sceneParts.rheoSlider.position.x) * Math.min(1, dt * 10);
    sceneParts.psuLedMat.emissiveIntensity = eq.powerOn ? 0.9 : 0.08;

    // 导体棒内的电流脉冲粒子动画（仅直观展示方向与强弱，绝不加箭头）
    if (eq.powerOn && eq.effectiveI > 0.05) {
      const speed = (eq.effectiveI / 5.0) * 1.15 * eq.currentDir;
      state.flowPhase = (state.flowPhase + speed * dt + 10) % 1;
      sceneParts.flowDotMat.color.setHex(eq.currentDir > 0 ? 0x205749 : 0xb45309);
      const n = sceneParts.flowDots.length;
      for (let i = 0; i < n; i += 1) {
        const u = (state.flowPhase + i / n) % 1;
        sceneParts.flowDots[i].position.z = -1.1 + u * 2.2;
        sceneParts.flowDots[i].visible = true;
      }
    } else {
      for (const dot of sceneParts.flowDots) dot.visible = false;
    }

    if (state.view === '3d') stage3d.render();
  }
}

// ─────────────────────────────────────────────────────────────
// 事件绑定
// ─────────────────────────────────────────────────────────────
btnView3d.addEventListener('click', () => setView('3d'));
btnView2d.addEventListener('click', () => setView('2d'));

dirForwardBtn.addEventListener('click', () => {
  state.params.powerOn = true;
  state.params.currentDir = 1;
  updateReadoutsAndSliders();
});
dirOffBtn.addEventListener('click', () => {
  state.params.powerOn = false;
  updateReadoutsAndSliders();
});
dirReverseBtn.addEventListener('click', () => {
  state.params.powerOn = true;
  state.params.currentDir = -1;
  updateReadoutsAndSliders();
});

polNsBtn.addEventListener('click', () => {
  state.params.magnetPolarity = 1;
  updateReadoutsAndSliders();
});
polSnBtn.addEventListener('click', () => {
  state.params.magnetPolarity = -1;
  updateReadoutsAndSliders();
});

magBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    const count = idx + 1;
    state.params.magnetCount = count;
    state.params.L = Number((count * 0.05).toFixed(2));
    updateReadoutsAndSliders();
  });
});

btnPlayPause.addEventListener('click', () => {
  state.running = !state.running;
  btnPlayPause.textContent = state.running ? '暂停' : '继续';
});
btnPresetTypical.addEventListener('click', () => applyPreset({ B: 0.4, I: 2.5, L: 0.1, thetaDeg: 90, mass: 0.02, magnetCount: 2, powerOn: true }));
btnPresetParallel.addEventListener('click', () => applyPreset({ thetaDeg: 0, powerOn: true }));
btnReset.addEventListener('click', () => {
  state.recordedByVar = { I: [], L: [], sinTheta: [] };
  applyPreset(DEFAULT_PARAMS);
});

[sliderB, sliderI, sliderL, sliderTheta, sliderM].forEach((s) => {
  s.addEventListener('input', syncSlidersToState);
});

const setActiveVar = (v) => {
  state.activeVar = v;
  updateButtonsUI();
  if (state.view === '2d') render2DViews();
};
varIBtn.addEventListener('click', () => setActiveVar('I'));
varLBtn.addEventListener('click', () => setActiveVar('L'));
varSinBtn.addEventListener('click', () => setActiveVar('sinTheta'));

btnRecordPoint.addEventListener('click', () => {
  state.recordedByVar[state.activeVar].push({ ...state.params });
  render2DViews();
});
btnClearPoints.addEventListener('click', () => {
  state.recordedByVar[state.activeVar] = [];
  render2DViews();
});

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-front')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.02, phi: 1.38, radius: 7.4, target: [0, 1.85, 0] }));
$('cam-gap')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.52, phi: 1.18, radius: 4.4, target: [0, 1.54, 0] }));
$('cam-circuit')?.addEventListener('click', () => stage3d?.setPose({ theta: -0.35, phi: 1.05, radius: 9.2, target: [0.3, 0.7, 0.4] }));

window.addEventListener('beforeunload', () => stage3d?.dispose());

// 初始化
build3DLab();
updateReadoutsAndSliders();
state.pendulum.angle = evaluateAmpereEquilibrium(state.params).signedAlphaRad;
requestAnimationFrame(tick);

import { clamp, formatNumber } from '../../shared/math.js';
import { renderSciPlot } from '../../shared/plot.js';
import { createStage3D } from '../../shared/stage3d.js';
import {
  DEFAULT_PARAMS,
  evaluateControlSystem,
  sampleCharacteristicCurves,
  solveThresholdEnv,
} from './physics.js';

const state = {
  params: { ...DEFAULT_PARAMS },
  engaged: true,
  zone: 'engaged',
  latestEval: null,
  view: '3d',
  autoSweep: false,
  sweepPhase: 0,
  fanSpeed: 0,
  fanAngle: 0,
  armatureT: 1,
  loadFlowPhase: 0,
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const btnView3d = $('btn-view-3d');
const btnView2d = $('btn-view-2d');
const pane3d = $('pane-3d');
const pane2d = $('pane-2d');
const webglBanner = $('webgl-banner');
const webglBannerText = $('webgl-banner-text');

const modeLightBtn = $('mode-light');
const modeTempBtn = $('mode-temp');
const presetsLight = $('presets-light');
const presetsTemp = $('presets-temp');
const btnSweep = $('btn-sweep');
const btnReset = $('btn-reset');

const rowIlluminance = $('row-illuminance');
const rowTemperature = $('row-temperature');
const sliderIllumLog = $('slider-illum-log');
const sliderTemp = $('slider-temp');
const sliderRref = $('slider-rref');
const sliderUpull = $('slider-upull');

const labelIllum = $('label-illum');
const labelTemp = $('label-temp');
const labelRref = $('label-rref');
const labelUpull = $('label-upull');

const readoutZone = $('readout-zone');
const labelRsName = $('label-rs-name');
const labelLoadName = $('label-load-name');
const valRs = $('val-rs');
const valUctrl = $('val-uctrl');
const valIdiv = $('val-idiv');
const valRelay = $('val-relay');

const titlePlotRes = $('title-plot-res');
const badgeRes2d = $('badge-res-2d');
const badgeZone2d = $('badge-zone-2d');
const plotResHost = $('plot-res');
const plotVoltHost = $('plot-volt');
const sumOnCond = $('sum-on-cond');
const sumOffCond = $('sum-off-cond');
const sumHyst = $('sum-hyst');
const sumPower = $('sum-power');

function formatResistance(rK) {
  if (!Number.isFinite(rK)) return '—';
  if (rK < 1.0) return `${formatNumber(rK * 1000, 0)} Ω`;
  return `${formatNumber(rK, 2)} kΩ`;
}

// ─────────────────────────────────────────────────────────────
// 3D 实验台构建（纯净学术风实验台，双模式传感头与透明继电器）
// ─────────────────────────────────────────────────────────────
let stage3d = null;
let sceneParts = null;

function build3DLab() {
  stage3d = createStage3D($('stage-3d-host'), {
    background: 0xf4f2ea,
    defaultPose: { theta: 0.36, phi: 1.02, radius: 10.6, target: [0.1, 0.75, 0] },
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

  // 实验台底板与网格
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.34, 6.8),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78, metalness: 0.04 }),
  );
  table.position.set(0, -0.17, 0);
  table.receiveShadow = true;
  scene.add(table);

  const grid = new THREE.GridHelper(11.2, 18, 0xcbc4b4, 0xdad4c6);
  grid.position.y = 0.005;
  scene.add(grid);

  const wireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.3 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a038, roughness: 0.25, metalness: 0.85 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.5 });

  const makeWire = (pts, radius = 0.038, mat = wireMat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, radius, 8, false), mat);
    scene.add(mesh);
    return curve;
  };

  // 1) 直流稳压电源 Ucc（左后）
  const psuGroup = new THREE.Group();
  psuGroup.position.set(-3.3, 0, -1.75);
  const psuBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.35, 1.3),
    new THREE.MeshStandardMaterial({ color: 0x1e2d4a, roughness: 0.45, metalness: 0.2 }),
  );
  psuBody.position.y = 0.675;
  psuBody.castShadow = true;
  psuGroup.add(psuBody);
  const psuPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.68, 1.05, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.5 }),
  );
  psuPanel.position.set(0, 0.7, 0.66);
  psuGroup.add(psuPanel);
  const posPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.18, 14),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }),
  );
  posPost.rotation.x = Math.PI / 2;
  posPost.position.set(0.45, 0.36, 0.74);
  psuGroup.add(posPost);
  const negPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.18, 14),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.35 }),
  );
  negPost.rotation.x = Math.PI / 2;
  negPost.position.set(-0.45, 0.36, 0.74);
  psuGroup.add(negPost);
  const psuLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.85 }),
  );
  psuLed.position.set(-0.52, 1.02, 0.7);
  psuGroup.add(psuLed);
  scene.add(psuGroup);

  // 2) 传感器底座（左前）
  const sensorBaseGroup = new THREE.Group();
  sensorBaseGroup.position.set(-3.3, 0, 0.45);
  const sensorSocket = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.24, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55 }),
  );
  sensorSocket.position.y = 0.12;
  sensorSocket.castShadow = true;
  sensorBaseGroup.add(sensorSocket);

  // 2A) 光控组：光敏电阻 + 可调光模拟台灯
  const ldrGroup = new THREE.Group();
  const ldrSubstrate = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.14, 0.62),
    new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.5 }),
  );
  ldrSubstrate.position.set(0.1, 0.31, 0.1);
  ldrSubstrate.castShadow = true;
  ldrGroup.add(ldrSubstrate);

  const cdsStripMat = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.08,
    roughness: 0.35,
  });
  for (let i = -2; i <= 2; i += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.055), cdsStripMat);
    bar.position.set(0.1, 0.39, 0.1 + i * 0.095);
    ldrGroup.add(bar);
  }
  for (const dx of [-0.28, 0.48]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), brassMat);
    pin.position.set(dx, 0.24, 0.1);
    ldrGroup.add(pin);
  }

  // 台灯式模拟环境光源
  const lampStand = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.75, 14), darkMetalMat);
  lampStand.position.set(-0.72, 1.1, -0.42);
  lampStand.castShadow = true;
  ldrGroup.add(lampStand);

  const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.08), darkMetalMat);
  lampArm.position.set(-0.32, 1.92, -0.18);
  lampArm.rotation.y = -0.52;
  lampArm.castShadow = true;
  ldrGroup.add(lampArm);

  const shadeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.4 });
  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.38, 20, 1, true), shadeMat);
  lampShade.position.set(0.08, 1.74, 0.08);
  ldrGroup.add(lampShade);

  const sourceBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde047,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const sourceBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14), sourceBulbMat);
  sourceBulb.position.set(0.08, 1.58, 0.08);
  ldrGroup.add(sourceBulb);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lightBeam = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.25, 24, 1, true), beamMat);
  lightBeam.position.set(0.08, 0.98, 0.08);
  ldrGroup.add(lightBeam);

  const envPointLight = new THREE.PointLight(0xfef08a, 0.8, 4.5, 1.8);
  envPointLight.position.set(0.08, 1.48, 0.08);
  ldrGroup.add(envPointLight);

  sensorBaseGroup.add(ldrGroup);

  // 2B) 温控组：导热加热台 + NTC 热敏珠 + 柱状温度计
  const ntcGroup = new THREE.Group();
  ntcGroup.visible = false;

  const heatPlateMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0xea580c,
    emissiveIntensity: 0.05,
    roughness: 0.38,
    metalness: 0.5,
  });
  const heatPlate = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.18, 1.15), heatPlateMat);
  heatPlate.position.set(0.15, 0.33, 0.05);
  heatPlate.castShadow = true;
  ntcGroup.add(heatPlate);

  const ntcBead = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 14),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.2 }),
  );
  ntcBead.position.set(0.15, 0.56, 0.05);
  ntcBead.castShadow = true;
  ntcGroup.add(ntcBead);
  for (const dx of [-0.07, 0.07]) {
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), brassMat);
    lead.position.set(0.15 + dx, 0.45, 0.05);
    ntcGroup.add(lead);
  }

  // 柱状玻璃温度计（直观指示温度变化）
  const thermTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 1.55, 16),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.1 }),
  );
  thermTube.position.set(-0.68, 1.05, -0.35);
  ntcGroup.add(thermTube);

  const thermBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 16, 14),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25 }),
  );
  thermBulb.position.set(-0.68, 0.34, -0.35);
  ntcGroup.add(thermBulb);

  const thermColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 1.0, 12),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.25 }),
  );
  thermColumn.position.set(-0.68, 0.9, -0.35);
  ntcGroup.add(thermColumn);

  sensorBaseGroup.add(ntcGroup);
  scene.add(sensorBaseGroup);

  // 3) 分压基准电阻箱 Rref（中前）
  const rrefGroup = new THREE.Group();
  rrefGroup.position.set(-0.75, 0, 1.65);
  const rrefBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.34, 1.15),
    new THREE.MeshStandardMaterial({ color: 0xd6d3c9, roughness: 0.65 }),
  );
  rrefBox.position.y = 0.17;
  rrefBox.castShadow = true;
  rrefGroup.add(rrefBox);

  const knobPivot = new THREE.Group();
  knobPivot.position.set(0, 0.36, 0);
  const knobCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.28, 0.18, 22),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }),
  );
  knobCyl.position.y = 0.09;
  knobPivot.add(knobCyl);
  const knobMark = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.04, 0.24),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
  );
  knobMark.position.set(0, 0.19, -0.1);
  knobPivot.add(knobMark);
  rrefGroup.add(knobPivot);
  scene.add(rrefGroup);

  // 4) 指针式控制端电压表 Uctrl（中后）
  const meterGroup = new THREE.Group();
  meterGroup.position.set(-0.75, 0, -1.55);
  const meterBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.38, 1.05),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.05 }),
  );
  meterBody.position.y = 0.69;
  meterBody.castShadow = true;
  meterGroup.add(meterBody);

  const dialFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.56, 0.9),
    new THREE.MeshBasicMaterial({ color: 0xfffdf8 }),
  );
  dialFace.position.set(0, 0.78, 0.535);
  meterGroup.add(dialFace);

  const arcPoints = [];
  for (let i = 0; i <= 24; i += 1) {
    const a = -0.82 + (1.64 * i) / 24;
    arcPoints.push(new THREE.Vector3(Math.sin(a) * 0.58, 0.4 + Math.cos(a) * 0.58, 0.545));
  }
  meterGroup.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcPoints),
    new THREE.LineBasicMaterial({ color: 0x1a2b4c }),
  ));

  const thresholdMarkerMat = new THREE.MeshBasicMaterial({ color: 0x205749 });
  const pullMarker = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), thresholdMarkerMat);
  meterGroup.add(pullMarker);

  const releaseMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xb45309 }),
  );
  meterGroup.add(releaseMarker);

  const needlePivot = new THREE.Group();
  needlePivot.position.set(0, 0.4, 0.555);
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.6, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  needle.position.y = 0.27;
  needlePivot.add(needle);
  meterGroup.add(needlePivot);
  scene.add(meterGroup);

  // 5) 透明防尘壳电磁继电器（中央核心装置）
  const relayGroup = new THREE.Group();
  relayGroup.position.set(0.85, 0, 0.05);

  const relayBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.24, 1.75),
    new THREE.MeshStandardMaterial({ color: 0x283548, roughness: 0.55 }),
  );
  relayBase.position.y = 0.12;
  relayBase.castShadow = true;
  relayGroup.add(relayBase);

  const relayCover = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.38, 1.5),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.08,
      transmission: 0.25,
    }),
  );
  relayCover.position.y = 0.93;
  relayGroup.add(relayCover);

  // 铁芯与励磁线圈（位于继电器中央偏左，吸合时整臂向下吸合）
  const coilMat = new THREE.MeshStandardMaterial({
    color: 0xc27832,
    emissive: 0xd97706,
    emissiveIntensity: 0.04,
    roughness: 0.32,
    metalness: 0.55,
  });
  const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.62, 22), coilMat);
  coil.position.set(0.08, 0.56, 0);
  coil.castShadow = true;
  relayGroup.add(coil);

  const ironCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 16), darkMetalMat);
  ironCore.position.set(0.08, 0.58, 0);
  relayGroup.add(ironCore);

  // 左侧铁轭支架与衔铁枢轴（杠杆向右延伸，常开触点位于右端下方）
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.26), darkMetalMat);
  yoke.position.set(-0.48, 0.62, 0);
  relayGroup.add(yoke);

  const armaturePivot = new THREE.Group();
  armaturePivot.position.set(-0.45, 1.02, 0);
  const armatureBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.24), darkMetalMat);
  armatureBar.position.set(0.45, 0.02, 0);
  armaturePivot.add(armatureBar);

  // 动触点臂（延伸至右侧常开静触点正上方）
  const contactArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.14), brassMat);
  contactArm.position.set(1.02, 0.0, 0);
  armaturePivot.add(contactArm);
  const movingContact = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), brassMat);
  movingContact.position.set(1.15, -0.04, 0);
  armaturePivot.add(movingContact);
  relayGroup.add(armaturePivot);

  // 常开静触点（NO）支柱
  const fixedPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.58, 12), brassMat);
  fixedPost.position.set(0.7, 0.53, 0);
  relayGroup.add(fixedPost);
  const fixedContact = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), brassMat);
  fixedContact.position.set(0.7, 0.84, 0);
  relayGroup.add(fixedContact);

  // 复位弹簧视觉柱（拉住衔铁左端向上复位）
  const springMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.42, 12),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 }),
  );
  springMesh.position.set(-0.26, 0.78, 0.22);
  relayGroup.add(springMesh);

  // 继电器状态指示灯
  const relayLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.1,
  });
  const relayLed = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), relayLedMat);
  relayLed.position.set(-0.72, 0.28, 0.68);
  relayGroup.add(relayLed);
  scene.add(relayGroup);

  // 6) 右侧工作电路负载区
  const loadBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.22, 2.0),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
  );
  loadBase.position.set(3.55, 0.11, 0.05);
  loadBase.castShadow = true;
  scene.add(loadBase);

  // 6A) 光控负载：路灯模型
  const streetLampGroup = new THREE.Group();
  streetLampGroup.position.set(3.55, 0.22, 0.05);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 2.35, 16), darkMetalMat);
  pole.position.set(0.28, 1.18, 0);
  pole.castShadow = true;
  streetLampGroup.add(pole);

  const poleArm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.08), darkMetalMat);
  poleArm.position.set(-0.15, 2.34, 0);
  poleArm.castShadow = true;
  streetLampGroup.add(poleArm);

  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 20), darkMetalMat);
  hood.position.set(-0.52, 2.26, 0);
  streetLampGroup.add(hood);

  const streetBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.05,
    roughness: 0.2,
  });
  const streetBulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 16), streetBulbMat);
  streetBulb.position.set(-0.52, 2.1, 0);
  streetLampGroup.add(streetBulb);

  const streetLight = new THREE.PointLight(0xfde047, 0, 7.5, 1.6);
  streetLight.position.set(-0.52, 1.98, 0);
  streetLampGroup.add(streetLight);
  scene.add(streetLampGroup);

  // 6B) 温控负载：散热风扇模型
  const fanGroup = new THREE.Group();
  fanGroup.position.set(3.55, 0.22, 0.05);
  fanGroup.visible = false;

  const fanPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.65, 16), darkMetalMat);
  fanPillar.position.set(0, 0.325, 0);
  fanGroup.add(fanPillar);

  const fanRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.075, 14, 36),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 }),
  );
  fanRing.position.set(0, 1.32, 0);
  fanRing.rotation.y = Math.PI / 2;
  fanRing.castShadow = true;
  fanGroup.add(fanRing);

  const fanBladesPivot = new THREE.Group();
  fanBladesPivot.position.set(0, 1.32, 0);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.22, 18),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 }),
  );
  hub.rotation.z = Math.PI / 2;
  fanBladesPivot.add(hub);

  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35, metalness: 0.2 });
  for (let i = 0; i < 5; i += 1) {
    const holder = new THREE.Group();
    holder.rotation.x = (i * Math.PI * 2) / 5;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.56, 0.2), bladeMat);
    blade.position.set(0, 0.38, 0);
    blade.rotation.y = 0.35;
    holder.add(blade);
    fanBladesPivot.add(holder);
  }
  fanGroup.add(fanBladesPivot);

  const fanLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.05,
  });
  const fanLed = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), fanLedMat);
  fanLed.position.set(-0.62, 0.18, 0.65);
  fanGroup.add(fanLed);
  scene.add(fanGroup);

  // 7) 导联电路铜线（控制回路 + 负载工作回路）
  makeWire([[-2.85, 0.36, -1.0], [-2.85, 0.26, -0.3], [-2.55, 0.24, 0.45]]);
  makeWire([[-2.25, 0.24, 0.6], [-1.75, 0.24, 1.45], [-1.35, 0.24, 1.65]]);
  makeWire([[-0.1, 0.24, 1.55], [0.2, 0.26, 0.75], [0.5, 0.26, 0.15]]);
  makeWire([[-0.75, 0.26, -1.0], [-0.45, 0.24, -0.5], [0.2, 0.26, 0.05]]);
  makeWire([[-3.75, 0.36, -1.0], [-2.5, 0.24, -1.55], [-1.65, 0.26, -1.55]]);

  const loadLoopCurve = makeWire([
    [1.63, 0.24, 0.05],
    [2.1, 0.22, 0.55],
    [2.6, 0.22, 0.55],
    [3.15, 0.22, 0.05],
    [2.6, 0.22, -0.45],
    [2.1, 0.22, -0.45],
    [1.63, 0.24, 0.05],
  ], 0.044);

  const flowDots = [];
  const dotGeo = new THREE.SphereGeometry(0.075, 10, 10);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x205749 });
  for (let i = 0; i < 8; i += 1) {
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.visible = false;
    scene.add(dot);
    flowDots.push(dot);
  }

  sceneParts = {
    ldrGroup,
    ntcGroup,
    cdsStripMat,
    sourceBulbMat,
    beamMat,
    envPointLight,
    heatPlateMat,
    thermColumn,
    knobPivot,
    needlePivot,
    pullMarker,
    releaseMarker,
    armaturePivot,
    springMesh,
    coilMat,
    relayLedMat,
    streetLampGroup,
    streetBulbMat,
    streetLight,
    fanGroup,
    fanBladesPivot,
    fanLedMat,
    loadLoopCurve,
    flowDots,
  };
}

// ─────────────────────────────────────────────────────────────
// 视图与状态同步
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

function stopSweep() {
  if (!state.autoSweep) return;
  state.autoSweep = false;
  btnSweep.textContent = '自动扫频演示';
  btnSweep.classList.add('btn-primary');
}

function updatePresetHighlight() {
  const isLight = state.params.mode === 'light';
  for (const btn of presetsLight.querySelectorAll('.preset-btn')) {
    const val = Number(btn.dataset.illum);
    btn.classList.toggle('is-active', isLight && Math.abs(state.params.illuminance - val) / val < 0.04);
  }
  for (const btn of presetsTemp.querySelectorAll('.preset-btn')) {
    const val = Number(btn.dataset.temp);
    btn.classList.toggle('is-active', !isLight && Math.abs(state.params.temperature - val) < 0.3);
  }
}

function evaluateAndSync() {
  const res = evaluateControlSystem(state.params, state.engaged);
  state.engaged = res.engaged;
  state.zone = res.zone;
  state.latestEval = res;

  const isLight = res.params.mode === 'light';

  // 更新标签数值
  labelIllum.textContent = `${formatNumber(res.params.illuminance, res.params.illuminance < 100 ? 1 : 0)} lx`;
  labelTemp.textContent = `${formatNumber(res.params.temperature, 1)} °C`;
  labelRref.textContent = `${formatNumber(res.params.rRefK, 1)} kΩ`;
  labelUpull.textContent = `${formatNumber(res.params.uPull, 2)} V`;

  // 更新实时测量读数
  labelRsName.textContent = isLight ? '光敏电阻阻值 Rs' : 'NTC 热敏阻值 Rs';
  labelLoadName.textContent = isLight ? '继电器与路灯' : '继电器与散热风扇';

  valRs.textContent = formatResistance(res.rSensorK);
  valUctrl.textContent = `${formatNumber(res.uCtrl, 2)} V`;
  valIdiv.textContent = `${formatNumber(res.iDivMa, 2)} mA`;

  const loadOnText = isLight ? '路灯点亮' : '风扇散热';
  const loadOffText = isLight ? '路灯熄灭' : '风扇停转';
  const zonePrefix = res.zone === 'engaged' ? '吸合区' : res.zone === 'hysteresis' ? '滞回保持' : '释放区';
  const statusText = `${zonePrefix} · ${res.engaged ? loadOnText : loadOffText}`;

  readoutZone.textContent = statusText;
  readoutZone.className = `status-chip tabular-nums ${res.zone === 'hysteresis' ? 'is-amber' : res.engaged ? '' : 'is-off'}`;
  badgeZone2d.textContent = statusText;
  badgeZone2d.className = readoutZone.className;

  valRelay.textContent = res.engaged ? `吸合 · ${loadOnText}` : `释放 · ${loadOffText}`;
  valRelay.className = `readout-value tabular-nums ${res.engaged ? 'is-highlight' : 'is-off'}`;
  valUctrl.className = `readout-value tabular-nums ${res.engaged ? 'is-highlight' : res.zone === 'hysteresis' ? 'is-warn' : ''}`;

  updatePresetHighlight();

  if (state.view === '2d') {
    render2DPlots();
  }
}

function switchMode(nextMode) {
  if (state.params.mode === nextMode) return;
  stopSweep();
  state.params.mode = nextMode;
  // 切换模式时依据当前模式立即评估初始吸合状态
  state.engaged = false;
  const isLight = nextMode === 'light';
  modeLightBtn.setAttribute('aria-pressed', String(isLight));
  modeTempBtn.setAttribute('aria-pressed', String(!isLight));
  presetsLight.hidden = !isLight;
  presetsTemp.hidden = isLight;
  rowIlluminance.hidden = !isLight;
  rowTemperature.hidden = isLight;

  evaluateAndSync();
}

function render2DPlots() {
  const res = state.latestEval || evaluateControlSystem(state.params, state.engaged);
  const p = res.params;
  const isLight = p.mode === 'light';
  const { resistancePoints, voltagePoints } = sampleCharacteristicCurves(p, 120);

  const curX = isLight ? Math.log10(Math.max(1, p.illuminance)) : p.temperature;
  const xDomain = isLight ? [0, 3] : [0, 80];
  const xLabelRes = isLight
    ? '对数光照度 lg(E / lx) [0→1lx, 1→10lx, 2→100lx, 3→1000lx]'
    : '环境温度 T (°C)';

  titlePlotRes.textContent = isLight
    ? '传感器阻值特性曲线（光敏电阻 LDR 幂律响应）'
    : '传感器阻值特性曲线（NTC 热敏电阻 Steinhart-Hart B 模型）';
  badgeRes2d.textContent = isLight
    ? `E = ${formatNumber(p.illuminance, p.illuminance < 100 ? 1 : 0)} lx → Rs = ${formatResistance(res.rSensorK)}`
    : `T = ${formatNumber(p.temperature, 1)} °C → Rs = ${formatResistance(res.rSensorK)}`;

  const resYMax = isLight ? 155 : 32;
  const resVLines = isLight
    ? [{ x: 1, color: '#6c7673', label: 'E₀ = 10 lx' }]
    : [{ x: 25, color: '#6c7673', label: 'T₂₅ = 25 °C' }];

  renderSciPlot(plotResHost, {
    width: 660,
    height: 205,
    xDomain,
    yDomain: [0, resYMax],
    xLabel: xLabelRes,
    yLabel: '传感器阻值 Rs (kΩ)',
    vLines: resVLines,
    series: [
      { points: resistancePoints, color: '#205749', width: 2.4 },
    ],
    markers: [{ x: curX, y: clamp(res.rSensorK, 0, resYMax), color: '#1A2B4C', radius: 5 }],
    legend: [
      { label: isLight ? 'Rs(E) 幂律曲线' : 'Rs(T) NTC 曲线', color: '#205749' },
    ],
  });

  // 求解吸合/释放临界点在图中的横坐标
  const envOn = solveThresholdEnv(p, p.uPull);
  const envOff = solveThresholdEnv(p, p.uRelease);
  const toPlotX = (v) => (v === null ? null : isLight ? Math.log10(Math.max(1e-3, v)) : v);
  const xOn = toPlotX(envOn);
  const xOff = toPlotX(envOff);

  const voltVLines = [];
  if (xOn !== null && xOn >= xDomain[0] && xOn <= xDomain[1]) {
    voltVLines.push({ x: xOn, color: '#205749', label: '吸合临界' });
  }
  if (xOff !== null && xOff >= xDomain[0] && xOff <= xDomain[1]) {
    voltVLines.push({ x: xOff, color: '#b45309', label: '释放临界' });
  }

  renderSciPlot(plotVoltHost, {
    width: 660,
    height: 215,
    xDomain,
    yDomain: [0, p.uCc * 1.08],
    xLabel: isLight ? '对数光照度 lg(E / lx)' : '环境温度 T (°C)',
    yLabel: '控制端电压 Uctrl (V)',
    vLines: voltVLines,
    hLines: [
      { y: p.uPull, color: '#205749', dash: '5 4' },
      { y: p.uRelease, color: '#b45309', dash: '5 4' },
    ],
    series: [
      {
        points: [
          { x: xDomain[0], y: p.uPull },
          { x: xDomain[1], y: p.uPull },
        ],
        color: 'transparent',
        fill: '#f59e0b',
        fillOpacity: 0.16,
        baseline: p.uRelease,
        width: 0,
      },
      { points: voltagePoints, color: '#1A2B4C', width: 2.5 },
    ],
    markers: [
      { x: curX, y: res.uCtrl, color: res.engaged ? '#205749' : '#b45309', radius: 5.5 },
    ],
    legend: [
      { label: '输出 Uctrl', color: '#1A2B4C' },
      { label: '吸合阈值', color: '#205749', dash: '5 4' },
      { label: '释放阈值', color: '#b45309', dash: '5 4' },
    ],
  });

  // 底部 4 格定量分析摘要
  const formatEnvLimit = (val, isOn) => {
    if (val === null) return '超出电源范围';
    if (isLight) {
      const sym = isOn ? 'E ≤' : 'E ≥';
      return `${sym} ${formatNumber(clamp(val, 0.1, 9999), val < 100 ? 1 : 0)} lx`;
    }
    const sym = isOn ? 'T ≥' : 'T ≤';
    return `${sym} ${formatNumber(val, 1)} °C`;
  };
  sumOnCond.textContent = formatEnvLimit(envOn, true);
  sumOffCond.textContent = formatEnvLimit(envOff, false);
  sumHyst.textContent = `ΔU = ${formatNumber(p.uHyst, 2)} V`;
  sumPower.textContent = `${formatNumber(res.pDivMw, 2)} mW`;
}

function resetExperiment() {
  stopSweep();
  state.params = { ...DEFAULT_PARAMS };
  state.engaged = true;
  sliderIllumLog.value = String(Math.log10(DEFAULT_PARAMS.illuminance));
  sliderTemp.value = String(DEFAULT_PARAMS.temperature);
  sliderRref.value = String(DEFAULT_PARAMS.rRefK);
  sliderUpull.value = String(DEFAULT_PARAMS.uPull);

  modeLightBtn.setAttribute('aria-pressed', 'true');
  modeTempBtn.setAttribute('aria-pressed', 'false');
  presetsLight.hidden = false;
  presetsTemp.hidden = true;
  rowIlluminance.hidden = false;
  rowTemperature.hidden = true;

  evaluateAndSync();
}

// ─────────────────────────────────────────────────────────────
// 主仿真循环（3D 机构运动、光影反馈与自动扫频）
// ─────────────────────────────────────────────────────────────
let lastTs = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (state.autoSweep) {
    state.sweepPhase += dt * 0.42;
    const wave = 0.5 - 0.5 * Math.cos(state.sweepPhase); // 0 -> 1 -> 0 平滑循环
    if (state.params.mode === 'light') {
      const logE = 3 * (1 - wave); // 从强光 1000lx 降至 1lx 再回到 1000lx
      sliderIllumLog.value = logE.toFixed(2);
      state.params.illuminance = 10 ** Number(sliderIllumLog.value);
    } else {
      const temp = 10 + 65 * wave; // 10°C -> 75°C -> 10°C
      sliderTemp.value = temp.toFixed(1);
      state.params.temperature = Number(sliderTemp.value);
    }
    evaluateAndSync();
  }

  if (stage3d && sceneParts) {
    const res = state.latestEval || evaluateControlSystem(state.params, state.engaged);
    const p = res.params;
    const isLight = p.mode === 'light';

    // 显隐切换：传感器探头组 & 负载组
    sceneParts.ldrGroup.visible = isLight;
    sceneParts.ntcGroup.visible = !isLight;
    sceneParts.streetLampGroup.visible = isLight;
    sceneParts.fanGroup.visible = !isLight;

    // 传感器环境视觉反馈
    if (isLight) {
      const normLight = clamp(Math.log10(p.illuminance) / 3, 0, 1); // 1lx -> 0, 1000lx -> 1
      sceneParts.sourceBulbMat.emissiveIntensity = 0.08 + normLight * 1.45;
      sceneParts.beamMat.opacity = 0.02 + normLight * 0.34;
      sceneParts.envPointLight.intensity = 0.06 + normLight * 1.6;
      sceneParts.cdsStripMat.emissiveIntensity = 0.04 + normLight * 0.25;
    } else {
      const normHeat = clamp(p.temperature / 80, 0, 1);
      sceneParts.heatPlateMat.color.setRGB(
        0.55 + normHeat * 0.36,
        0.60 - normHeat * 0.25,
        0.66 - normHeat * 0.42,
      );
      sceneParts.heatPlateMat.emissiveIntensity = normHeat * 0.45;
      const colH = 0.15 + normHeat * 1.15;
      sceneParts.thermColumn.scale.y = colH;
      sceneParts.thermColumn.position.y = 0.35 + colH * 0.5;
    }

    // 分压电阻旋钮角度映射
    const normRref = (p.rRefK - 2) / 28;
    sceneParts.knobPivot.rotation.y = 2.1 - normRref * 4.2;

    // 电压表指针偏转（0..Ucc -> -0.78..+0.78 rad）
    const ratioU = p.uCc > 0 ? clamp(res.uCtrl / p.uCc, 0, 1) : 0;
    const targetNeedle = (0.5 - ratioU) * 1.56;
    sceneParts.needlePivot.rotation.z += (targetNeedle - sceneParts.needlePivot.rotation.z) * Math.min(1, dt * 12);

    const placeMarker = (mesh, voltage) => {
      const r = p.uCc > 0 ? clamp(voltage / p.uCc, 0, 1) : 0;
      const a = (r - 0.5) * 1.56;
      mesh.position.set(Math.sin(a) * 0.58, 0.4 + Math.cos(a) * 0.58, 0.55);
    };
    placeMarker(sceneParts.pullMarker, p.uPull);
    placeMarker(sceneParts.releaseMarker, p.uRelease);

    // 电磁继电器衔铁与触点物理联动（视觉平滑过渡，逻辑状态无延迟）
    const targetArm = res.engaged ? 1 : 0;
    state.armatureT += (targetArm - state.armatureT) * Math.min(1, dt * 16);
    sceneParts.armaturePivot.rotation.z = 0.12 - state.armatureT * 0.23;
    sceneParts.springMesh.scale.y = 1.05 - state.armatureT * 0.18;
    sceneParts.coilMat.emissiveIntensity = 0.04 + state.armatureT * 0.52;
    sceneParts.relayLedMat.emissiveIntensity = res.engaged ? 0.95 : 0.08;
    sceneParts.relayLedMat.color.setHex(res.engaged ? 0x22c55e : 0x64748b);

    // 负载执行器：路灯点亮 / 散热风扇旋转
    if (isLight) {
      const targetGlow = res.engaged ? 1.5 : 0.04;
      sceneParts.streetBulbMat.emissiveIntensity += (targetGlow - sceneParts.streetBulbMat.emissiveIntensity) * Math.min(1, dt * 12);
      sceneParts.streetLight.intensity += ((res.engaged ? 2.8 : 0) - sceneParts.streetLight.intensity) * Math.min(1, dt * 12);
      sceneParts.fanLedMat.emissiveIntensity = 0.05;
    } else {
      sceneParts.streetLight.intensity = 0;
      const targetSpeed = res.engaged ? 14.0 : 0;
      state.fanSpeed += (targetSpeed - state.fanSpeed) * Math.min(1, dt * (res.engaged ? 6 : 2.8));
      state.fanAngle = (state.fanAngle + state.fanSpeed * dt) % (Math.PI * 2);
      sceneParts.fanBladesPivot.rotation.x = state.fanAngle;
      sceneParts.fanLedMat.emissiveIntensity = res.engaged ? 0.95 : 0.06;
    }

    // 工作回路载流子流动（仅在吸合通电时显示）
    if (res.engaged) {
      state.loadFlowPhase = (state.loadFlowPhase + dt * 0.55) % 1;
      const count = sceneParts.flowDots.length;
      for (let i = 0; i < count; i += 1) {
        const u = (state.loadFlowPhase + i / count) % 1;
        sceneParts.flowDots[i].position.copy(sceneParts.loadLoopCurve.getPointAt(u));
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
modeLightBtn.addEventListener('click', () => switchMode('light'));
modeTempBtn.addEventListener('click', () => switchMode('temp'));

for (const btn of presetsLight.querySelectorAll('.preset-btn')) {
  btn.addEventListener('click', () => {
    stopSweep();
    const illum = Number(btn.dataset.illum);
    state.params.illuminance = illum;
    sliderIllumLog.value = String(Math.log10(illum));
    evaluateAndSync();
  });
}

for (const btn of presetsTemp.querySelectorAll('.preset-btn')) {
  btn.addEventListener('click', () => {
    stopSweep();
    const temp = Number(btn.dataset.temp);
    state.params.temperature = temp;
    sliderTemp.value = String(temp);
    evaluateAndSync();
  });
}

btnSweep.addEventListener('click', () => {
  state.autoSweep = !state.autoSweep;
  if (state.autoSweep) {
    btnSweep.textContent = '暂停自动扫频';
    btnSweep.classList.remove('btn-primary');
  } else {
    btnSweep.textContent = '自动扫频演示';
    btnSweep.classList.add('btn-primary');
  }
});

btnReset.addEventListener('click', resetExperiment);

sliderIllumLog.addEventListener('input', () => {
  stopSweep();
  state.params.illuminance = 10 ** Number(sliderIllumLog.value);
  evaluateAndSync();
});

sliderTemp.addEventListener('input', () => {
  stopSweep();
  state.params.temperature = Number(sliderTemp.value);
  evaluateAndSync();
});

sliderRref.addEventListener('input', () => {
  state.params.rRefK = Number(sliderRref.value);
  evaluateAndSync();
});

sliderUpull.addEventListener('input', () => {
  state.params.uPull = Number(sliderUpull.value);
  evaluateAndSync();
});

$('cam-overview')?.addEventListener('click', () => stage3d?.resetView());
$('cam-sensor')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.45, phi: 1.05, radius: 4.4, target: [-3.3, 0.85, 0.2] }));
$('cam-relay')?.addEventListener('click', () => stage3d?.setPose({ theta: 0.28, phi: 1.08, radius: 3.4, target: [0.85, 0.65, 0.05] }));
$('cam-load')?.addEventListener('click', () => stage3d?.setPose({ theta: -0.35, phi: 1.06, radius: 4.8, target: [3.55, 1.35, 0.05] }));

// 初始化
build3DLab();
evaluateAndSync();
requestAnimationFrame(tick);

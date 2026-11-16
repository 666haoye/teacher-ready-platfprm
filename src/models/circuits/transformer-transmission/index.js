import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  COIL_RINGS,
  FLUX_DOTS,
  CURRENT_DOTS,
  PYLON_COUNT,
  steadyState,
  waveform,
  peakFlux,
} from './physics.js';

/** 沿 x 轴从 −9（发电厂）排到 +9（用户）的完整空间链 */
const X = { plant: -8.4, stepUp: -6, stepDown: 6, user: 8.4 };
/** 口字形铁芯（中心 cy、cz，宽 w 沿 x、高 h 沿 y、厚 t 沿 z） */
const CORE = { w: 1.5, h: 2.0, t: 0.3, cy: 1.5, cz: 0 };
const CORE_PERIM = 2 * (CORE.w + CORE.h);
/** 两条平行长输电线（沿 x），架在 y = LINE.y、z = ±LINE.z */
const LINE = { x0: -5.4, x1: 5.4, y: 2.6, z: 0.85, radius: 0.045 };
const BAR_BASE_Y = -1.8;
const BAR_HEIGHT = 2.4;
/** 归一化参考量：默认 Φ_m≈0.0099 Wb、I_line≈4.5 A */
const FLUX_REF = 0.01;
const CURRENT_REF = 8;

const COLOR = {
  core: 0x334155, lamination: 0x64748b,
  primary: 0xb45309, primaryGlow: 0xea580c,
  secondary: 0x1d4ed8, secondaryGlow: 0x60a5fa,
  flux: 0x8b5cf6, current: 0x38bdf8,
  wire: 0x94a3b8, tower: 0x475569, insulator: 0xe2e8f0,
  plant: 0x0f766e, plantDark: 0x115e59, plantRotor: 0xf59e0b,
  user: 0x2563eb, userRoof: 0x1e3a8a, window: 0xfde68a,
  barLoss: 0xef4444, barVoltage: 0x22c55e, barEff: 0x14b8a6,
  halo: 0xef4444,
  labelPlant: 0x0f766e, labelStepUp: 0x7c3aed, labelLine: 0x0891b2,
  labelStepDown: 0xc2410c, labelUser: 0x2563eb,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 只显示前 count 个预建对象（用于按匝数比示意线圈匝数，不新建对象）。 */
function showFirst(items, count) {
  for (let i = 0; i < items.length; i++) items[i].visible = i < count;
}

/** 数值条：几何原点已在底部，故只改 scale.y 与材质颜色，不改材质对象身份。 */
function setBar(mesh, norm, r, g, b) {
  mesh.scale.y = clamp(norm, 0.02, 1) * BAR_HEIGHT;
  mesh.material.color.setRGB(r, g, b);
  mesh.material.emissive.setRGB(r * 0.35, g * 0.35, b * 0.35);
}

export default class TransformerTransmissionModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { fluxFlow: true, currentFlow: true, lossBars: true, labels: true };
    this.steady = null;
    this.fluxStrength = 0;
    this.fluxSpeed = 1;
    this.currentNorm = 0;
    this.currentSpeed = 1;
    this.stepUpPrimary = [];
    this.stepUpSecondary = [];
    this.stepDownPrimary = [];
    this.stepDownSecondary = [];
    this.bars = [];
    this.barMats = [];
  }

  /** 单位几何工厂，只在 init 阶段调用；parent 缺省为模型根节点。 */
  #box(w, h, d, material, x, y, z, parent = this.root) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  #cylinder(rt, rb, h, seg, material, x, y, z, rotZ = 0, parent = this.root) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
    mesh.rotation.z = rotZ;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  #torus(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = Math.PI / 2; // 环面转到 xz 平面，套在竖直铁芯柱上
    mesh.position.set(x, y, z);
    this.root.add(mesh);
    return mesh;
  }

  /** 口字形闭合铁芯：左/右柱 + 上轭（中央留气隙）+ 下轭，前表面再叠一层硅钢片层次。 */
  #buildCore(cx) {
    const { w, h, t, cy, cz } = CORE;
    const gap = 0.14;
    const seg = (w + t - gap) / 2;
    this.#box(t, h, t, this.coreMat, cx - w / 2, cy, cz);
    this.#box(t, h, t, this.coreMat, cx + w / 2, cy, cz);
    this.#box(w + t, t, t, this.coreMat, cx, cy - h / 2, cz);
    this.#box(seg, t, t, this.coreMat, cx - (seg + gap) / 2, cy + h / 2, cz);
    this.#box(seg, t, t, this.coreMat, cx + (seg + gap) / 2, cy + h / 2, cz);
    // 叠片层次（z 方向浮出的一层浅色薄片，上轭留空以显出气隙）
    const lz = cz + t / 2 + 0.035;
    this.#box(t * 0.7, h * 0.92, 0.05, this.lamMat, cx - w / 2, cy, lz);
    this.#box(t * 0.7, h * 0.92, 0.05, this.lamMat, cx + w / 2, cy, lz);
    this.#box(w * 0.92, t * 0.7, 0.05, this.lamMat, cx, cy - h / 2, lz);
  }

  /** 一座输电塔：塔身 + 横担 + 底座 + 两只绝缘子。 */
  #buildPylon(px) {
    this.#box(0.16, 3.2, 0.16, this.towerMat, px, 1.6, 0);
    this.#box(0.5, 0.14, 2.2, this.towerMat, px, 2.95, 0);
    this.#box(0.6, 0.14, 0.6, this.towerMat, px, 0.07, 0);
    this.#cylinder(0.05, 0.05, 0.3, 8, this.insulatorMat, px, 2.74, LINE.z);
    this.#cylinder(0.05, 0.05, 0.3, 8, this.insulatorMat, px, 2.74, -LINE.z);
  }

  /** 铁芯矩形中心线路径上的点（顺时针：上 → 右 → 下 → 左）。 */
  #corePoint(distance, cx) {
    const { w, h, cy } = CORE;
    let d = ((distance % CORE_PERIM) + CORE_PERIM) % CORE_PERIM;
    const left = cx - w / 2;
    const right = cx + w / 2;
    const top = cy + h / 2;
    const bottom = cy - h / 2;
    if (d < w) return { x: left + d, y: top };
    d -= w;
    if (d < h) return { x: right, y: top - d };
    d -= h;
    if (d < w) return { x: right - d, y: bottom };
    return { x: left, y: bottom + (d - w) };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // —— 共享材质（都在 init 一次性创建）——
    this.coreMat = new THREE.MeshStandardMaterial({ color: COLOR.core, roughness: 0.55, metalness: 0.55 });
    this.lamMat = new THREE.MeshStandardMaterial({ color: COLOR.lamination, roughness: 0.5, metalness: 0.6 });
    this.primaryMat = new THREE.MeshStandardMaterial({ color: COLOR.primary, emissive: COLOR.primaryGlow, emissiveIntensity: 0.2, roughness: 0.4, metalness: 0.4 });
    this.secondaryMat = new THREE.MeshStandardMaterial({ color: COLOR.secondary, emissive: COLOR.secondaryGlow, emissiveIntensity: 0.2, roughness: 0.4, metalness: 0.4 });
    this.wireMat = new THREE.MeshStandardMaterial({ color: COLOR.wire, roughness: 0.5, metalness: 0.5 });
    this.towerMat = new THREE.MeshStandardMaterial({ color: COLOR.tower, roughness: 0.6, metalness: 0.3 });
    this.insulatorMat = new THREE.MeshStandardMaterial({ color: COLOR.insulator, roughness: 0.4 });
    this.plantMat = new THREE.MeshStandardMaterial({ color: COLOR.plant, roughness: 0.55, metalness: 0.25 });
    this.plantDarkMat = new THREE.MeshStandardMaterial({ color: COLOR.plantDark, roughness: 0.6 });
    this.plantRotorMat = new THREE.MeshStandardMaterial({ color: COLOR.plantRotor, emissive: COLOR.plantRotor, emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.5 });
    this.userMat = new THREE.MeshStandardMaterial({ color: COLOR.user, roughness: 0.6 });
    this.userRoofMat = new THREE.MeshStandardMaterial({ color: COLOR.userRoof, roughness: 0.55 });
    this.windowMat = new THREE.MeshStandardMaterial({ color: COLOR.window, emissive: COLOR.window, emissiveIntensity: 0.5, roughness: 0.3 });

    // 视图分组：四个开关各控制一组，setViewOptions 只改 .visible
    this.fluxGroup = new THREE.Group();
    this.currentGroup = new THREE.Group();
    this.lossGroup = new THREE.Group();
    this.labelGroup = new THREE.Group();
    this.root.add(this.fluxGroup, this.currentGroup, this.lossGroup, this.labelGroup);

    // —— 发电厂（x = -8.4）——
    this.#box(1.7, 0.3, 1.3, this.plantDarkMat, X.plant, 0.15, 0);
    this.#box(1.2, 1.35, 1.0, this.plantMat, X.plant, 0.97, 0);
    this.#cylinder(0.32, 0.32, 0.9, 14, this.plantRotorMat, X.plant, 1.0, 0.55, Math.PI / 2);
    this.#cylinder(0.13, 0.13, 1.1, 10, this.plantDarkMat, X.plant - 0.42, 2.1, -0.28);

    // —— 升压变压器铁芯与原/副线圈 ——
    this.#buildCore(X.stepUp);
    this.#buildCore(X.stepDown);
    const coilGeo = new THREE.TorusGeometry(0.34, 0.045, 8, 16);
    const yA = CORE.cy - CORE.h / 2 + 0.22;
    const yB = CORE.cy + CORE.h / 2 - 0.22;
    for (let i = 0; i < COIL_RINGS; i++) {
      const y = yA + ((yB - yA) * i) / (COIL_RINGS - 1);
      this.stepUpPrimary.push(this.#torus(coilGeo, this.primaryMat, X.stepUp - CORE.w / 2, y, CORE.cz));
      this.stepUpSecondary.push(this.#torus(coilGeo, this.secondaryMat, X.stepUp + CORE.w / 2, y, CORE.cz));
      this.stepDownPrimary.push(this.#torus(coilGeo, this.primaryMat, X.stepDown - CORE.w / 2, y, CORE.cz));
      this.stepDownSecondary.push(this.#torus(coilGeo, this.secondaryMat, X.stepDown + CORE.w / 2, y, CORE.cz));
    }

    // —— 两条长输电线（Cylinder 沿 x）——
    for (const z of [LINE.z, -LINE.z]) {
      this.#cylinder(LINE.radius, LINE.radius, LINE.x1 - LINE.x0, 8, this.wireMat,
        (LINE.x0 + LINE.x1) / 2, LINE.y, z, Math.PI / 2);
    }
    // 铁芯顶到两条线的短连线，形成 z 方向深度层次
    for (const z of [LINE.z / 2, -LINE.z / 2]) {
      this.#box(0.09, 0.09, LINE.z, this.wireMat, X.stepUp + CORE.w / 2, 2.55, z);
      this.#box(0.09, 0.09, LINE.z, this.wireMat, X.stepDown - CORE.w / 2, 2.55, z);
    }

    // —— 三座输电塔 ——
    for (let i = 0; i < PYLON_COUNT; i++) {
      this.#buildPylon(-3.2 + (6.4 * i) / (PYLON_COUNT - 1));
    }

    // 发电厂→升压变、降压变→用户的连接导线
    this.#box(1.1, 0.08, 0.08, this.wireMat, -7.2, 1.0, 0);
    this.#box(1.1, 0.08, 0.08, this.wireMat, 7.2, 1.0, 0);

    // —— 用户端建筑 ——
    this.#box(1.5, 1.6, 1.25, this.userMat, X.user, 0.8, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.65, 4), this.userRoofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(X.user, 1.92, 0);
    this.root.add(roof);
    this.#box(0.32, 0.34, 0.04, this.windowMat, X.user - 0.38, 1.0, 0.64);
    this.#box(0.32, 0.34, 0.04, this.windowMat, X.user + 0.38, 1.0, 0.64);

    // —— 磁通流线：24 个发光小球，沿升压变铁芯矩形路径循环 ——
    this.fluxMat = new THREE.MeshBasicMaterial({ color: COLOR.flux, transparent: true, opacity: 0.8, depthWrite: false });
    this.fluxFlow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), this.fluxMat, FLUX_DOTS);
    this.fluxFlow.frustumCulled = false;
    this.fluxGroup.add(this.fluxFlow);

    // —— 电流光点：16 个小球，沿两条输电线流动 ——
    this.currentFlow = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.085, 10, 8),
      new THREE.MeshBasicMaterial({ color: COLOR.current }),
      CURRENT_DOTS,
    );
    this.currentFlow.frustumCulled = false;
    this.currentGroup.add(this.currentFlow);

    // —— 三根 3D 数值条（线损 / 用户电压 / 效率），共享一份已把原点移到底部的几何 ——
    const barGeo = new THREE.BoxGeometry(0.5, 1, 0.5);
    barGeo.translate(0, 0.5, 0);
    this.#box(4.6, 0.12, 0.7, this.towerMat, 0, BAR_BASE_Y - 0.06, -2.4, this.lossGroup);
    const barXs = [-1.5, 0, 1.5];
    const barColors = [COLOR.barLoss, COLOR.barVoltage, COLOR.barEff];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: barColors[i], emissive: barColors[i], emissiveIntensity: 0.3, roughness: 0.5,
      });
      const bar = new THREE.Mesh(barGeo, mat);
      bar.position.set(barXs[i], BAR_BASE_Y, -2.4);
      this.lossGroup.add(bar);
      this.bars.push(bar);
      this.barMats.push(mat);
    }

    // —— 线损热晕：红色半透明球，scale 随 P_loss ——
    this.lossHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 16, 12),
      new THREE.MeshBasicMaterial({ color: COLOR.halo, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    this.lossHalo.position.set(0, LINE.y, 0);
    this.lossGroup.add(this.lossHalo);

    // 线路不可达时在输电线前显示红色叉号。
    this.infeasibleMark = new THREE.Group();
    this.infeasibleMark.position.set(0, 3.65, 1.35);
    const warningMat = new THREE.MeshBasicMaterial({ color: COLOR.halo });
    for (const angle of [-Math.PI / 4, Math.PI / 4]) {
      const stroke = this.#box(0.95, 0.14, 0.12, warningMat, 0, 0, 0, this.infeasibleMark);
      stroke.rotation.z = angle;
    }
    this.root.add(this.infeasibleMark);

    // —— 标签标记（纯几何示意牌，避免任何 DOM / 纹理依赖）——
    const labelDefs = [
      [X.plant, COLOR.labelPlant], [X.stepUp, COLOR.labelStepUp], [0, COLOR.labelLine],
      [X.stepDown, COLOR.labelStepDown], [X.user, COLOR.labelUser],
    ];
    for (const [lx, c] of labelDefs) {
      this.#box(1.3, 0.26, 0.06, new THREE.MeshBasicMaterial({ color: c }), lx, 4.0, 0, this.labelGroup);
    }

    // 实例矩阵复用的临时对象，不属于场景图
    this.dummy = new THREE.Object3D();
    // 取景包络：包住 x∈[−9,9] 的完整输电链，坐标有限、体积非零
    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-9.6, -2.6, -3.4),
      new THREE.Vector3(9.6, 5.4, 3.4),
    );

    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #applyVisibility() {
    this.fluxGroup.visible = this.view.fluxFlow;
    this.currentGroup.visible = this.view.currentFlow && this.steady.feasible && this.steady.lineCurrent > 0;
    this.lossGroup.visible = this.view.lossBars && this.steady.feasible;
    this.labelGroup.visible = this.view.labels;
    this.infeasibleMark.visible = !this.steady.feasible;
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.steady = steadyState(this.parameters);
    const peak = peakFlux(this.parameters);
    this.fluxStrength = clamp(peak / (peak + FLUX_REF), 0, 1);
    this.fluxSpeed = 0.5 + this.fluxStrength * 2.2;
    const iLine = this.steady.lineCurrent;
    this.currentNorm = clamp(iLine / CURRENT_REF, 0, 1);
    this.currentSpeed = clamp(iLine / CURRENT_REF, 0.15, 4);

    // 取景包络：只更新 init 中建立的包围盒边界值，不新建任何 THREE 对象
    this.viewBounds.min.set(-9.6, -2.6, -3.4);
    this.viewBounds.max.set(9.6, 5.4, 3.4);

    this.#applyVisibility();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    this.#sync();
  }

  /** 把稳态解与瞬时波形同步到已有对象（绝不新建 / 替换几何或材质）。 */
  #sync() {
    const s = this.steady ?? steadyState(this.parameters ?? {});
    const p = this.parameters ?? {};
    const w = waveform(this.time, p);

    // 匝数比示意：k 越大升压变副边显示环越多，降压变两侧取交换
    const k = s.turnsRatio;
    const n1 = clamp(Math.round(COIL_RINGS / Math.sqrt(k)), 1, COIL_RINGS);
    const n2 = clamp(Math.round(n1 * k), 1, COIL_RINGS);
    showFirst(this.stepUpPrimary, n1);
    showFirst(this.stepUpSecondary, n2);
    showFirst(this.stepDownPrimary, n2);
    showFirst(this.stepDownSecondary, n1);

    // 线圈自发光随瞬时电动势起伏，体现交变
    const glow = Math.abs(w.emfPrimary) / Math.max(Math.SQRT2 * s.sourceVoltage, 1e-9);
    this.primaryMat.emissiveIntensity = 0.1 + glow * 0.9;
    this.secondaryMat.emissiveIntensity = 0.1 + glow * 0.9;

    // 光点沿铁芯往复，亮度反映瞬时磁通大小。
    const fluxMagnitude = Math.abs(w.flux) / Math.max(s.peakFlux, 1e-9);
    const fluxOffset = -this.fluxSpeed * w.emfPrimary / Math.max(Math.SQRT2 * s.sourceVoltage, 1e-9);
    this.fluxMat.opacity = fluxMagnitude * (0.25 + 0.7 * this.fluxStrength);
    for (let i = 0; i < FLUX_DOTS; i++) {
      const point = this.#corePoint((i / FLUX_DOTS) * CORE_PERIM + fluxOffset, X.stepUp);
      this.dummy.position.set(point.x, point.y, CORE.cz + CORE.t / 2 + 0.12);
      this.dummy.scale.setScalar(0.55 + 0.5 * this.fluxStrength);
      this.dummy.updateMatrix();
      this.fluxFlow.setMatrixAt(i, this.dummy.matrix);
    }
    this.fluxFlow.instanceMatrix.needsUpdate = true;

    // 电流光点：速度 ∝ I_line，球径 ∝ I_line
    if (s.feasible && s.lineCurrent > 0) {
      const perLine = CURRENT_DOTS / 2;
      for (let i = 0; i < CURRENT_DOTS; i++) {
        const line = i < perLine ? 1 : -1;
        const idx = i % perLine;
        const u = ((idx / perLine + this.time * this.currentSpeed * 0.12) % 1 + 1) % 1;
        this.dummy.position.set(LINE.x0 + u * (LINE.x1 - LINE.x0), LINE.y, line * LINE.z);
        this.dummy.scale.setScalar(0.6 + 0.6 * this.currentNorm);
        this.dummy.updateMatrix();
        this.currentFlow.setMatrixAt(i, this.dummy.matrix);
      }
      this.currentFlow.instanceMatrix.needsUpdate = true;
    }

    // 三根数值条：线损占比 / 用户电压占比 / 效率，高度与颜色随数值变化
    const lossNorm = clamp(s.lineLoss / Math.max(s.power, 1e-9), 0, 1);
    const voltNorm = clamp(s.userVoltage / Math.max(s.secondaryVoltage, 1e-9), 0, 1);
    const effNorm = clamp(s.efficiency, 0, 1);
    setBar(this.bars[0], lossNorm, 0.85, 0.12 + 0.5 * (1 - lossNorm), 0.12);
    setBar(this.bars[1], voltNorm, 0.12 + 0.3 * (1 - voltNorm), 0.45 + 0.45 * voltNorm, 0.2);
    setBar(this.bars[2], effNorm, 0.12, 0.4 + 0.5 * effNorm, 0.25);

    // 线损热晕：scale 与不透明度 ∝ P_loss
    this.lossHalo.scale.setScalar(clamp(0.25 + lossNorm * 1.7, 0.25, 2.2));
    this.lossHalo.material.opacity = clamp(0.1 + lossNorm * 0.5, 0.1, 0.6);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.steady) this.#applyVisibility();
  }

  getState() {
    const p = this.parameters ?? {};
    const s = this.steady ?? steadyState(p);
    const w = waveform(this.time, p);
    return Object.freeze({
      t: this.time,
      flux: w.flux,
      emfPrimary: w.emfPrimary,
      emfSecondary: w.emfSecondary,
      feasible: Number(s.feasible),
      primaryCurrent: s.primaryCurrent,
      lineCurrent: s.lineCurrent,
      lineLoss: s.lineLoss,
      userVoltage: s.userVoltage,
      efficiency: s.efficiency,
      loadVoltage: s.loadVoltage,
      deliveredPower: s.deliveredPower,
    });
  }
}

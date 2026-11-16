import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import {
  velocitiesAt,
  currentAt,
  ampereForceAt,
  chargeAt,
  integratedMotionAt,
} from './physics.js';

/** 导轨半长（X ∈ [−4.5, 4.5]） */
const HALF_SPAN = 4.5;
const TRACK_SPAN = 2 * HALF_SPAN;
/** 两杆初始间距（场景单位，也是 separation 状态量初值） */
const SEPARATION0 = 3;
/** 折叠后两杆最大显示间距（三角波幅值，保证杆坐标始终有限） */
const GAP_MAX = 6.4;
/** 电流光点推进增益（速度 ∝ |current|） */
const FLOW_GAIN = 0.12;
const DOT_COUNT = 12;
const FIELD_COLS = 9;
const FIELD_ROWS = 7;

const COLOR = {
  rail: 0x94a3b8,
  rodA: 0xc2410c,
  rodB: 0x1d4ed8,
  field: 0x7c3aed,
  resistor: 0x0f766e,
  capacitor: 0xb45309,
  current: 0x2563eb,
  ampere: 0xea580c,
  applied: 0x15803d,
  velocity: 0x0891b2,
};

/**
 * 把持续累加的 separation（可无限增大）折叠成有限的显示间距：
 * 取模 + 镜像（三角波），保证返回值 ∈ [0, GAP_MAX]。
 * 这是纯显示手段，不代表两杆真的靠近；真实相对位移由 separation 状态量记录。
 */
function foldedGap(separation) {
  const period = 2 * GAP_MAX;
  const s = ((separation % period) + period) % period;
  return s <= GAP_MAX ? s : period - s;
}

/** 矩形回路周长参数 u ∈ [0,1) → (x, z)，沿「上轨→右端→下轨→左端」循环 */
function loopPoint(u, halfZ) {
  const xL = -HALF_SPAN;
  const xR = HALF_SPAN;
  const W = xR - xL;
  const H = 2 * halfZ;
  const P = 2 * (W + H);
  let s = u * P;
  if (s < W) return [xL + s, -halfZ];
  s -= W;
  if (s < H) return [xR, -halfZ + s];
  s -= H;
  if (s < W) return [xR - s, halfZ];
  s -= W;
  return [xL, halfZ - s];
}

/** 构造一个「×」标记的 BufferGeometry（局部位于 y = 0 的 XZ 平面），用于磁场点阵 */
function makeCrossGeometry() {
  const arm = 0.11;
  const thick = 0.02;
  const r = Math.SQRT1_2;
  const vertices = [];
  const addBar = (dx, dz) => {
    const nx = -dz;
    const nz = dx;
    const corners = [
      [dx * arm + nx * thick, dz * arm + nz * thick],
      [dx * arm - nx * thick, dz * arm - nz * thick],
      [-dx * arm - nx * thick, -dz * arm - nz * thick],
      [-dx * arm + nx * thick, -dz * arm + nz * thick],
    ];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const corner = corners[index];
      vertices.push(corner[0], 0, corner[1]);
    }
  };
  addBar(r, r);
  addBar(r, -r);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
  return geometry;
}

export default class TwinRodRailsModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = {
      fieldMarkers: true,
      currentFlow: true,
      forceVectors: true,
      velocityVectors: true,
    };
    this.halfZ = 1.7;
    this.dummy = null;
    this.viewBounds = null;
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // 辅助对象与取景包围盒只在 init 预建一次，reset / update 只改数值，不再 new。
    this.dummy = new THREE.Object3D();
    this.viewBounds = new THREE.Box3();

    // ── 两条水平平行导轨（沿 X，Z 方向隔开）──
    const railMaterial = new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.5, metalness: 0.5 });
    this.railTop = new THREE.Mesh(new THREE.BoxGeometry(1, 0.09, 0.09), railMaterial);
    this.railBottom = new THREE.Mesh(new THREE.BoxGeometry(1, 0.09, 0.09), railMaterial);

    // ── 半透明磁场区域 + 预建「×」点阵（B 垂直导轨平面向里）──
    this.fieldSlab = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: COLOR.field, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.fieldSlab.rotation.x = -Math.PI / 2;

    this.fieldMarks = new THREE.InstancedMesh(
      makeCrossGeometry(),
      new THREE.MeshBasicMaterial({ color: COLOR.field, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
      FIELD_COLS * FIELD_ROWS,
    );
    this.fieldMarks.frustumCulled = false;
    // init 里一次性布置固定网格，之后 reset / update 都不改实例矩阵。
    {
      const dm = this.dummy;
      let index = 0;
      for (let i = 0; i < FIELD_COLS; i++) {
        const x = -4 + (i * 8) / (FIELD_COLS - 1);
        for (let j = 0; j < FIELD_ROWS; j++) {
          const z = -2.4 + (j * 4.8) / (FIELD_ROWS - 1);
          dm.position.set(x, 0.03, z);
          dm.rotation.set(0, 0, 0);
          dm.scale.setScalar(1);
          dm.updateMatrix();
          this.fieldMarks.setMatrixAt(index++, dm.matrix);
        }
      }
      this.fieldMarks.instanceMatrix.needsUpdate = true;
    }

    // ── 两根可动杆（沿 Z 搭在两导轨上，沿 X 移动）──
    const rodGeometry = new THREE.BoxGeometry(0.12, 0.16, 1);
    this.rodA = new THREE.Mesh(rodGeometry, new THREE.MeshStandardMaterial({ color: COLOR.rodA, roughness: 0.35, metalness: 0.4 }));
    this.rodB = new THREE.Mesh(rodGeometry, new THREE.MeshStandardMaterial({ color: COLOR.rodB, roughness: 0.35, metalness: 0.4 }));

    // ── 回路左端元件：电阻 / 电容，按 circuit 切换 visible ──
    this.resistor = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.32, 1),
      new THREE.MeshStandardMaterial({ color: COLOR.resistor, roughness: 0.55 }),
    );
    this.capacitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.5, 1),
      new THREE.MeshStandardMaterial({ color: COLOR.capacitor, roughness: 0.5, metalness: 0.3 }),
    );

    // ── 回路流动的电流光点（12 个小球，沿矩形回路循环）──
    this.currentDots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshBasicMaterial({ color: COLOR.current }),
      DOT_COUNT,
    );
    this.currentDots.frustumCulled = false;

    // ── 力 / 速度矢量箭头 ──
    this.ampereArrowA = new VectorArrow(COLOR.ampere);
    this.ampereArrowB = new VectorArrow(COLOR.ampere);
    this.appliedArrow = new VectorArrow(COLOR.applied);
    this.velocityArrowA = new VectorArrow(COLOR.velocity);
    this.velocityArrowB = new VectorArrow(COLOR.velocity);

    this.root.add(
      this.railTop, this.railBottom, this.fieldSlab, this.fieldMarks,
      this.rodA, this.rodB, this.resistor, this.capacitor, this.currentDots,
      this.ampereArrowA.object, this.ampereArrowB.object, this.appliedArrow.object,
      this.velocityArrowA.object, this.velocityArrowB.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = {
      t: 0, vA: 0, vB: 0, dv: 0, current: 0, ampereForce: 0,
      charge: 0, momentum: 0, kinetic: 0, heat: 0,
      separation: SEPARATION0, commonSpeed: 0,
    };

    const p = this.parameters;
    const L = Number.isFinite(p.length) ? p.length : 1;
    // 导轨间距随 L 变化，但整体限制在 ±10 场景单位内。
    const halfZ = THREE.MathUtils.clamp(0.8 + 0.9 * L, 1.0, 2.4);
    this.halfZ = halfZ;
    const spanZ = 2 * halfZ + 0.2;

    this.railTop.position.set(0, 0, -halfZ);
    this.railBottom.position.set(0, 0, halfZ);
    this.railTop.scale.set(TRACK_SPAN, 1, 1);
    this.railBottom.scale.set(TRACK_SPAN, 1, 1);

    this.fieldSlab.position.set(0, 0.015, 0);
    this.fieldSlab.scale.set(TRACK_SPAN, 2 * halfZ + 0.6, 1);

    this.rodA.position.set(0, 0.06, 0);
    this.rodB.position.set(0, 0.06, 0);
    this.rodA.scale.set(1, 1, spanZ);
    this.rodB.scale.set(1, 1, spanZ);

    this.resistor.position.set(-HALF_SPAN, 0.05, 0);
    this.capacitor.position.set(-HALF_SPAN, 0.05, 0);
    this.resistor.scale.set(1, 1, spanZ);
    this.capacitor.scale.set(1, 1, spanZ);
    const isCapacitor = p.circuit === 'capacitor';
    this.resistor.visible = !isCapacitor;
    this.capacitor.visible = isCapacitor;

    // 取景包围盒：包住全部可见对象，坐标有限、体积非零（不 new，仅更新已有 Box3）。
    this.viewBounds.min.set(-HALF_SPAN - 1.6, -0.6, -(halfZ + 1.0));
    this.viewBounds.max.set(HALF_SPAN + 1.6, 2.4, halfZ + 1.0);

    this.#sync();
    this.#applyVisibility();
  }

  /**
   * 每帧从当前时刻求解析状态，再更新已有对象的变换和实例矩阵。
   */
  #sync() {
    const p = this.parameters;
    const t = this.time;
    const s = this.state;
    const halfZ = this.halfZ;
    const vel = velocitiesAt(t, p);
    const current = currentAt(p, vel.dv);
    const ampereForce = ampereForceAt(p, current);
    const mass = Math.max(p.mass, 1e-6);
    const momentum = mass * (vel.vA + vel.vB);
    const kinetic = 0.5 * mass * (vel.vA * vel.vA + vel.vB * vel.vB);

    const { relativeDisplacement, heat } = integratedMotionAt(t, p);
    const charge = chargeAt(p, vel.dv, relativeDisplacement);
    const initialCharge = chargeAt(p, p.speedA - p.speedB, 0);
    const phase = ((FLOW_GAIN * (charge - initialCharge)) % 1 + 1) % 1;

    s.t = t;
    s.vA = vel.vA;
    s.vB = vel.vB;
    s.dv = vel.dv;
    s.current = current;
    s.ampereForce = ampereForce;
    s.charge = charge;
    s.heat = heat;
    s.separation = SEPARATION0 + relativeDisplacement;
    s.momentum = momentum;
    s.kinetic = kinetic;
    s.commonSpeed = vel.center;

    // ── 两杆位置：间距折叠进有限画面，始终对称、坐标有限 ──
    const gap = foldedGap(s.separation);
    const xA = gap / 2;
    const xB = -gap / 2;
    this.rodA.position.x = xA;
    this.rodB.position.x = xB;

    // ── 电流光点：沿矩形回路循环推进；电流为 0 时 phase 不动，光点静止 ──
    {
      const dm = this.dummy;
      for (let i = 0; i < DOT_COUNT; i++) {
        const u = (i / DOT_COUNT + phase) % 1;
        const [x, z] = loopPoint(u, halfZ);
        dm.position.set(x, 0.06, z);
        dm.rotation.set(0, 0, 0);
        dm.scale.setScalar(1);
        dm.updateMatrix();
        this.currentDots.setMatrixAt(i, dm.matrix);
      }
      this.currentDots.instanceMatrix.needsUpdate = true;
    }

    // ── 安培力箭头（两杆各一个，长度 ∝ |F_A|，阻碍相对运动）──
    const dir = current >= 0 ? 1 : -1;
    const ampereLength = THREE.MathUtils.clamp(ampereForce * 1.6, 0.12, 2.0);
    this.ampereArrowA.set({ x: xA, y: 0.3, z: 0 }, { x: -dir, y: 0, z: 0 }, ampereLength);
    this.ampereArrowB.set({ x: xB, y: 0.3, z: 0 }, { x: dir, y: 0, z: 0 }, ampereLength);

    // ── A 杆恒外力箭头 ──
    const forceSign = p.force >= 0 ? 1 : -1;
    const forceLength = THREE.MathUtils.clamp(Math.abs(p.force) * 1.6, 0.12, 2.0);
    this.appliedArrow.set({ x: xA, y: 0.55, z: halfZ * 0.55 }, { x: forceSign, y: 0, z: 0 }, forceLength);

    // ── 两杆速度箭头 ──
    const vaLength = THREE.MathUtils.clamp(Math.abs(vel.vA) * 0.3, 0.12, 2.0);
    const vbLength = THREE.MathUtils.clamp(Math.abs(vel.vB) * 0.3, 0.12, 2.0);
    this.velocityArrowA.set({ x: xA, y: 0.18, z: halfZ * 0.7 }, { x: vel.vA >= 0 ? 1 : -1, y: 0, z: 0 }, vaLength);
    this.velocityArrowB.set({ x: xB, y: 0.18, z: -halfZ * 0.7 }, { x: vel.vB >= 0 ? 1 : -1, y: 0, z: 0 }, vbLength);
  }

  update(dt) {
    if (this.disposed) return;
    this.time += dt;
    this.#sync();
    this.#applyVisibility();
  }

  #applyVisibility() {
    this.fieldSlab.visible = this.view.fieldMarkers;
    this.fieldMarks.visible = this.view.fieldMarkers;
    this.currentDots.visible = this.view.currentFlow;
    const ampereVisible = this.view.forceVectors && this.state.ampereForce > 1e-3;
    this.ampereArrowA.object.visible = ampereVisible;
    this.ampereArrowB.object.visible = ampereVisible;
    this.appliedArrow.object.visible = this.view.forceVectors && Math.abs(this.parameters.force) > 1e-3;
    this.velocityArrowA.object.visible = this.view.velocityVectors && Math.abs(this.state.vA) > 1e-3;
    this.velocityArrowB.object.visible = this.view.velocityVectors && Math.abs(this.state.vB) > 1e-3;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#applyVisibility();
  }

  getState() {
    if (!this.state) return super.getState();
    const s = this.state;
    const num = (value) => (Number.isFinite(value) ? value : 0);
    return Object.freeze({
      t: num(this.time),
      vA: num(s.vA),
      vB: num(s.vB),
      dv: num(s.dv),
      current: num(s.current),
      ampereForce: num(s.ampereForce),
      charge: num(s.charge),
      momentum: num(s.momentum),
      kinetic: num(s.kinetic),
      heat: num(s.heat),
      separation: num(s.separation),
      commonSpeed: num(s.commonSpeed),
    });
  }
}

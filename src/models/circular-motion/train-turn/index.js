import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import { ResourceTracker } from '../../../core/ResourceTracker.js';
import {
  ARC_SPAN,
  ARC_START,
  DEG,
  criticalSpeed,
  createTrainState,
  designSpeed,
  lateralBalance,
  stepTrain,
} from './physics.js';

/** 场景比例：1 米 → 0.02 世界单位（弯道半径 50–400 m → 1–8 单位） */
const SCENE_SCALE = 0.02;

// —— 轨道示意尺寸（世界单位；角度与力为真实值，几何按示意放大） ——
const HALF_W = 0.45;            // 道床半宽
const RAIL_OFFSET = 0.36;       // 钢轨横向偏移
const RAIL_R = 0.028;
const RAIL_CENTER_H = 0.045;
const RAIL_TOP = RAIL_CENTER_H + RAIL_R;
const WHEEL_R = 0.062;
const BODY_BOTTOM = RAIL_TOP + 2 * WHEEL_R;
const LOCO = { len: 0.48, w: 0.72, h: 0.36 };
const CAR = { len: 0.40, w: 0.72, h: 0.3 };
const CAR_SPACING = 0.55;        // 车辆中心间距（沿弧长，世界单位）
const SLEEPER_COUNT = 26;

const COLOR = {
  roadbed: 0xb6c2ce,
  rail: 0x8d99a6,
  sleeper: 0x8b6f4e,
  loco: 0xdc2626,
  carA: 0x3b82f6,
  carB: 0x1d4ed8,
  roof: 0x334155,
  window: 0xbfe3f5,
  wheel: 0x2f3a45,
  gravity: 0xdc2626,
  normal: 0x3b82f6,
  centripetal: 0x7c3aed,
  friction: 0xe0a825,
  railForce: 0xdc2626,
};

const AXIS_Y_DOWN = { x: 0, y: -1, z: 0 };

/**
 * 圆心角 φ 处的轨道坐标架（世界单位）。
 * 外轨抬高 bankingRad：横向 lateral 由内轨指向外轨并上扬，
 * 法线 up 向圆心一侧倾斜（与斜面下降方向一致）。
 */
function frameAt(radius, phi, bankingRad) {
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const outward = new THREE.Vector3(cos, 0, -sin);
  const tangent = new THREE.Vector3(-sin, 0, -cos);
  const up = new THREE.Vector3(0, Math.cos(bankingRad), 0)
    .addScaledVector(outward, -Math.sin(bankingRad));
  const lateral = outward.clone().multiplyScalar(Math.cos(bankingRad));
  lateral.y += Math.sin(bankingRad);
  return { point: outward.clone().multiplyScalar(radius), tangent, up, lateral, outward };
}

export default class TrainTurnModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.radiusScene = 4;
    this.rootScale = 1;
    this.view = { forceVectors: true };
    this.main = null;
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 受力箭头（挂在 root 下，保持世界方向） ——
    this.arrows = {
      gravity: new VectorArrow(COLOR.gravity),
      normal: new VectorArrow(COLOR.normal),
      centripetal: new VectorArrow(COLOR.centripetal),
      friction: new VectorArrow(COLOR.friction),
      railForce: new VectorArrow(COLOR.railForce),
    };
    this.root.add(...Object.values(this.arrows).map((arrow) => arrow.object));
    // 教学受力图与车体共用重心；关闭深度测试保证箭头可见。
    for (const arrow of Object.values(this.arrows)) {
      arrow.object.renderOrder = 1000;
      for (const part of [arrow.object.line, arrow.object.cone]) {
        part.renderOrder = 1000;
        part.material.depthTest = false;
        part.material.depthWrite = false;
      }
    }
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.parameters.friction = 0;
    const { radius } = this.parameters;
    this.state = createTrainState(radius);
    this.time = 0;

    this.radiusScene = radius * SCENE_SCALE;
    this.rootScale = THREE.MathUtils.clamp(7 / (1.64 * this.radiusScene), 0.28, 2.2);
    this.root.scale.setScalar(this.rootScale);
    // 把弧段包络中心平移到原点，任何半径都完整入画
    this.root.position.x = -0.787 * this.radiusScene * this.rootScale;
    this.#buildTrack();
    this.#sync();
  }

  // ─────────────────────────────────────────────────────────────
  // 轨道与车辆
  // ─────────────────────────────────────────────────────────────
  #buildTrack() {
    const { banking } = this.parameters;
    this.trackResources?.dispose();
    this.trackResources = new ResourceTracker();
    this.main = this.#createTrack(this.radiusScene, banking * DEG, 0);
    this.root.add(this.main.group);

    this.main.train = this.#createTrain();
    this.main.group.add(this.main.train);
    this.trackResources.track(this.main.group);
  }

  #createTrack(radius, bankingRad, z) {
    const group = new THREE.Group();
    group.position.z = z;
    const samples = 96;
    const trackStart = ARC_START - (2 * CAR_SPACING + CAR.len / 2) / radius;
    const trackEnd = ARC_START + ARC_SPAN + LOCO.len / (2 * radius);
    const trackSpan = trackEnd - trackStart;

    // 道床：沿弧线的条带，随超高角倾斜
    const positions = [];
    const indices = [];
    for (let i = 0; i <= samples; i++) {
      const phi = trackStart + (trackSpan * i) / samples;
      const f = frameAt(radius, phi, bankingRad);
      const inner = f.point.clone().addScaledVector(f.lateral, -HALF_W);
      const outer = f.point.clone().addScaledVector(f.lateral, HALF_W);
      positions.push(inner.x, inner.y, inner.z, outer.x, outer.y, outer.z);
    }
    for (let i = 0; i < samples; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const roadbedGeometry = new THREE.BufferGeometry();
    roadbedGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadbedGeometry.setIndex(indices);
    roadbedGeometry.computeVertexNormals();
    group.add(new THREE.Mesh(
      roadbedGeometry,
      new THREE.MeshStandardMaterial({ color: COLOR.roadbed, roughness: 0.95, side: THREE.DoubleSide }),
    ));

    // 钢轨：内外各一条圆管
    for (const side of [-1, 1]) {
      const points = [];
      for (let i = 0; i <= 80; i++) {
        const phi = trackStart + (trackSpan * i) / 80;
        const f = frameAt(radius, phi, bankingRad);
        points.push(f.point.clone()
          .addScaledVector(f.up, RAIL_CENTER_H)
          .addScaledVector(f.lateral, side * RAIL_OFFSET));
      }
      group.add(new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 90, RAIL_R, 8, false),
        new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.35, metalness: 0.6 }),
      ));
    }

    // 枕木：实例化方块，沿弧等距排布
    const sleepers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(HALF_W * 1.92, 0.03, 0.14),
      new THREE.MeshStandardMaterial({ color: COLOR.sleeper, roughness: 0.9 }),
      SLEEPER_COUNT,
    );
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < SLEEPER_COUNT; i++) {
      const s = (radius * trackSpan * i) / (SLEEPER_COUNT - 1);
      const f = frameAt(radius, trackStart + s / radius, bankingRad);
      const basis = new THREE.Matrix4().makeBasis(f.lateral, f.up, f.tangent.clone().negate());
      quaternion.setFromRotationMatrix(basis);
      matrix.compose(f.point.clone().addScaledVector(f.up, 0.015), quaternion, one);
      sleepers.setMatrixAt(i, matrix);
    }
    sleepers.instanceMatrix.needsUpdate = true;
    this.trackResources.track(sleepers);
    group.add(sleepers);

    return { group };
  }

  #createTrain() {
    const train = new THREE.Group();
    const loco = this.#buildCar(LOCO, COLOR.loco, true);
    const carA = this.#buildCar(CAR, COLOR.carA, false);
    const carB = this.#buildCar(CAR, COLOR.carB, false);
    train.add(loco, carA, carB);
    train.userData.units = [
      { mesh: loco, offset: 0, height: BODY_BOTTOM + LOCO.h / 2 },
      { mesh: carA, offset: CAR_SPACING, height: BODY_BOTTOM + CAR.h / 2 },
      { mesh: carB, offset: CAR_SPACING * 2, height: BODY_BOTTOM + CAR.h / 2 },
    ];
    return train;
  }

  #buildCar({ len, w, h }, color, isLoco) {
    const car = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.45,
      metalness: 0.15,
    });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(len, h * 0.55, w), bodyMaterial);
    lower.position.y = -h * 0.225;
    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(len, h * 0.45, w),
      new THREE.MeshStandardMaterial({ color: COLOR.window, roughness: 0.3 }),
    );
    upper.position.y = h * 0.275;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(len * 0.97, 0.05, w * 1.03),
      new THREE.MeshStandardMaterial({ color: COLOR.roof, roughness: 0.6 }),
    );
    roof.position.y = h / 2 + 0.02;
    car.add(lower, upper, roof);

    if (isLoco) {
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(len * 0.3, h * 0.4, w * 1.02),
        new THREE.MeshStandardMaterial({ color: COLOR.window, roughness: 0.3 }),
      );
      cabin.position.set(len * 0.22, h * 0.62, 0);
      const chimney = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.06, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: COLOR.roof, roughness: 0.6 }),
      );
      chimney.position.set(-len * 0.34, h * 0.6, 0);
      car.add(cabin, chimney);
    }

    const wheelGeometry = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.028, 14);
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: COLOR.wheel, roughness: 0.7 });
    for (const side of [-1, 1]) {
      for (const along of [-0.28, 0.28]) {
        const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(len * along, -(h / 2 + WHEEL_R), side * RAIL_OFFSET);
        car.add(wheel);
      }
    }
    return car;
  }

  #sync() {
    const { banking, mass, gravity } = this.parameters;
    const forceScale = 1.5 / Math.max(mass * gravity, 1);   // 重力箭头固定 1.5 单位
    this.#syncUnit(this.main, this.state, banking, this.arrows, forceScale);

  }

  #syncUnit(unit, state, bankingDeg, arrows, forceScale) {
    const { speed, radius, mass, friction, gravity } = this.parameters;
    const bankingRad = bankingDeg * DEG;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();

    // 正常沿弧行驶：机车 + 两节车厢沿弧长依次落后
    const phi = state.phi;
    let locoFrame = null;
    for (const item of unit.train.userData.units) {
      const f = frameAt(this.radiusScene, phi - item.offset / this.radiusScene, bankingRad);
      if (item.offset === 0) locoFrame = f;
      matrix.makeBasis(f.tangent, f.up, f.tangent.clone().cross(f.up));
      quaternion.setFromRotationMatrix(matrix);
      item.mesh.position.copy(f.point.clone().addScaledVector(f.up, item.height));
      item.mesh.quaternion.copy(quaternion);
    }

    if (!this.view.forceVectors) {
      for (const arrow of Object.values(this.arrows)) arrow.hide();
      return;
    }

    const f = locoFrame;
    // 车身正中央的真实三维坐标；箭头通过深度设置保持可见。
    const origin = f.point.clone().addScaledVector(f.up, BODY_BOTTOM + LOCO.h / 2).add(unit.group.position);
    const theta = bankingDeg * DEG;
    // 理想化水平轮缘力模型：竖直方向平衡，N cosθ = mg。
    const normal = mass * gravity / Math.cos(theta);
    const needed = mass * speed * speed / radius;
    const flange = needed - normal * Math.sin(theta);
    forceScale = 1.5 / Math.max(mass * gravity, normal, needed, Math.abs(flange), 1);
    arrows.gravity.set(origin, AXIS_Y_DOWN, mass * gravity * forceScale);
    arrows.normal.set(origin, f.up, normal * forceScale);
    arrows.centripetal.set(origin, f.outward.clone().negate(), needed * forceScale);
    arrows.friction.hide();
    if (Math.abs(flange) > mass * gravity * 1e-4) {
      const color = flange > 0 ? 0xdc2626 : 0xeab308;
      arrows.railForce.object.setColor(new THREE.Color(color));
      arrows.railForce.set(origin, f.outward.clone().multiplyScalar(flange > 0 ? -1 : 1), Math.abs(flange) * forceScale);
    } else {
      arrows.railForce.hide();
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepTrain(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.finished) this.status = 'ended';
  }

  dispose() {
    if (this.disposed) return;
    this.trackResources?.dispose();
    super.dispose();
  }

  getState() {
    if (!this.state) return super.getState();
    const { speed, radius, banking, mass, friction, gravity } = this.parameters;
    const normal = mass * gravity / Math.cos(banking * DEG);
    const flange = mass * speed * speed / radius - normal * Math.sin(banking * DEG);
    const level = lateralBalance({ mass, speed, radius, banking: 0, friction, gravity });
    return Object.freeze({
      t: this.time,
      speed,
      radius,
      banking,
      designSpeed: designSpeed({ radius, banking, gravity }),
      criticalSpeed: criticalSpeed({ radius, banking, friction, gravity }),
      requiredCentripetal: (mass * speed * speed) / radius / 1000,
      geometryForce: (mass * gravity * Math.tan(banking * DEG)) / 1000,
      normalForce: normal / 1000,
      frictionForce: 0,
      railForce: flange / 1000,
      levelRailForce: (mass * speed * speed / radius) / 1000,
      lateralOffset: this.state.lateralOffset,
    });
  }
}

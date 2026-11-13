import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, VectorArrow, swapGeometry } from '../../../utils/render.js';
import {
  INCLINE_LENGTH,
  createInclineState,
  criticalAngle,
  stepIncline,
} from './physics.js';

const WEDGE_DEPTH = 1.2;          // 楔块厚度（z 方向）
const BLOCK = { w: 0.5, h: 0.4, d: 1.0 };
const BLOCK_HALF_H = BLOCK.h / 2;
const ARROW_Z = 0.58;             // 受力图绘制平面（贴前立面）
const STROBE_Z = 0.52;
const FORCE_ARROW_LENGTH = 1.5;   // 重力箭头固定长度，其余按比例绘制

const COLOR = {
  gravity: 0xe0433c,    // 重力 G
  normal: 0x3b82f6,     // 支持力 N
  friction: 0xe0a825,   // 摩擦力 f
  slope: 0x8b5cf6,      // 下滑分力 G₁ = mg·sinθ
  press: 0x14b8a6,      // 垂直分力 G₂ = mg·cosθ
  block: 0x8d6e63,
  wedge: 0xdbe3ea,
  edge: 0x8b98a6,
};

export default class InclinedPlaneModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.lastStrobe = 0;
    this.strobeInterval = 0.15;
    this.wedgeHeight = 0;
    this.wedgeBase = INCLINE_LENGTH;
    this.view = { forceVectors: true, gravityComponents: true, strobe: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 斜面楔块（几何随倾角重建，先放占位几何） ——
    this.wedge = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: COLOR.wedge, roughness: 0.9 }),
    );
    this.wedgeEdges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLOR.edge, transparent: true, opacity: 0.85 }),
    );
    this.angleArc = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x64748b }),
    );

    // —— 木块 ——
    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.7 }),
    );

    // —— 受力矢量：全部由木块中心画出，符合受力图习惯 ——
    this.arrows = {
      gravity: new VectorArrow(COLOR.gravity),
      normal: new VectorArrow(COLOR.normal),
      friction: new VectorArrow(COLOR.friction),
      slope: new VectorArrow(COLOR.slope, { opacity: 0.6 }),
      press: new VectorArrow(COLOR.press, { opacity: 0.6 }),
    };

    this.strobe = new StrobePool({ color: 0x6d5fa0, count: 120, radius: 0.055 });

    this.root.add(
      this.wedge,
      this.wedgeEdges,
      this.angleArc,
      this.block,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
      this.strobe.group,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.strobeInterval = this.parameters.strobeInterval ?? 0.15;
    this.state = createInclineState(this.parameters);
    this.lastStrobe = 0;
    this.strobe.reset();
    this.#buildWedge();
    this.#updateForces();
    this.strobe.group.visible = this.view.strobe;
    this.#pushStrobe();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;

    stepIncline(this.state, this.parameters, dt);
    this.#updateForces();
    this.#pushStrobe();

    const { phase } = this.state;
    if (phase === 'bottom' || phase === 'rest' || phase === 'stopped') this.status = 'ended';
  }

  /** 按当前倾角重建楔块几何与倾角弧 */
  #buildWedge() {
    const { theta } = this.state;
    const base = INCLINE_LENGTH * Math.cos(theta);
    const height = Math.max(INCLINE_LENGTH * Math.sin(theta), 0.01);   // 防止 0° 时退化三角形

    this.wedgeBase = base;
    this.wedgeHeight = height;

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(base, 0);
    shape.lineTo(0, height);
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: WEDGE_DEPTH,
      bevelEnabled: false,
      curveSegments: 1,
    });
    geometry.translate(0, 0, -WEDGE_DEPTH / 2);

    swapGeometry(this.resources, this.wedge, geometry);
    swapGeometry(this.resources, this.wedgeEdges, new THREE.EdgesGeometry(geometry, 20));

    // 底角处的倾角圆弧
    const radius = Math.min(0.9, base * 0.45);
    const steps = 24;
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI + (theta * i) / steps;
      points.push(
        new THREE.Vector3(
          base + radius * Math.cos(angle),
          radius * Math.sin(angle),
          WEDGE_DEPTH / 2 + 0.02,
        ),
      );
    }
    swapGeometry(this.resources, this.angleArc, new THREE.BufferGeometry().setFromPoints(points));

    this.root.position.x = -base / 2;
  }

  /** 同步木块位姿与受力矢量（不触碰频闪与可见性开关） */
  #updateForces() {
    const state = this.state;
    const { theta } = state;

    const down = { x: Math.cos(theta), y: -Math.sin(theta) };      // 沿斜面向下
    const normalDir = { x: Math.sin(theta), y: Math.cos(theta) };  // 垂直斜面向外

    // 木块中心 = 斜面顶点 + s·下滑方向 + 半厚·法线
    const cx = down.x * state.s + normalDir.x * BLOCK_HALF_H;
    const cy = this.wedgeHeight + down.y * state.s + normalDir.y * BLOCK_HALF_H;

    this.block.position.set(cx, cy, 0);
    this.block.rotation.z = -theta;

    const origin = { x: cx, y: cy, z: ARROW_Z };
    const scale = FORCE_ARROW_LENGTH / Math.max(state.weight, 1e-6);

    if (!this.view.forceVectors) {
      for (const arrow of Object.values(this.arrows)) arrow.hide();
      return;
    }

    this.arrows.gravity.set(origin, { x: 0, y: -1, z: 0 }, state.weight * scale);
    this.arrows.normal.set(origin, normalDir, state.normal * scale);
    this.arrows.friction.set(origin, { x: -down.x, y: -down.y, z: 0 }, state.friction * scale);

    // 重力的两个分力：G₁ + G₂ = G，从同一点画出即教材上的分解图
    if (this.view.gravityComponents) {
      this.arrows.slope.set(origin, down, state.slope * scale);
      this.arrows.press.set(origin, { x: -normalDir.x, y: -normalDir.y, z: 0 }, state.normal * scale);
    } else {
      this.arrows.slope.hide();
      this.arrows.press.hide();
    }
  }

  /** 沿斜面等时间间隔打点：点距增大即直观体现加速 */
  #pushStrobe() {
    if (!this.view.strobe) return;
    if (this.time - this.lastStrobe < this.strobeInterval - 1e-9) return;
    const { theta } = this.state;
    const down = { x: Math.cos(theta), y: -Math.sin(theta) };
    const normalDir = { x: Math.sin(theta), y: Math.cos(theta) };
    this.strobe.push({
      x: down.x * this.state.s + normalDir.x * BLOCK_HALF_H,
      y: this.wedgeHeight + down.y * this.state.s + normalDir.y * BLOCK_HALF_H,
      z: STROBE_Z,
    });
    this.lastStrobe = this.time;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.strobe.group.visible = this.view.strobe;
    this.#updateForces();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    return Object.freeze({
      t: this.time,
      displacement: state.displacement,
      velocity: state.v,
      acceleration: state.a,
      weightForce: state.weight,
      normalForce: state.normal,
      frictionForce: state.friction,
      slopeForce: state.slope,
      criticalAngle: criticalAngle(this.parameters.staticFriction),
    });
  }
}

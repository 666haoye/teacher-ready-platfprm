import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  createPendulum,
  maxSpeed,
  periodCorrection,
  stepPendulum,
} from './physics.js';

const BASE_Y = 0.35;              // 摆球在最低点时离地高度（世界单位 = 米）
const BOB_RADIUS = 0.17;
const STRING_RADIUS = 0.014;
const WEIGHT_LENGTH = 1.0;        // 重力箭头长度：代表 mg
const VELOCITY_LENGTH = 1.2;      // 最大速度对应的箭头长度

const COLOR = {
  bob: 0x2a7f8f,
  string: 0x6b7c88,
  support: 0xb9c4cd,
  velocity: 0x1db954,
  tension: 0x3b82f6,
  gravity: 0xe0433c,
  restore: 0xe0a825,
  arc: 0x9aa7b2,
};

export default class SimplePendulumModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.lastStrobe = 0;
    this.strobeInterval = 0.1;
    this.view = { velocityVectors: true, forceVectors: true, restoringForce: true, trail: true, strobe: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 悬点：天花板托板 + 铰链球 ——
    this.support = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.1, 0.62),
      new THREE.MeshStandardMaterial({ color: COLOR.support, roughness: 0.85 }),
    );
    this.pivot = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x7d8b97, roughness: 0.5, metalness: 0.4 }),
    );

    // —— 摆线：单位高圆柱，靠 scale.y 拉长到 L，比 1px 线段更清晰 ——
    this.string = new THREE.Mesh(
      new THREE.CylinderGeometry(STRING_RADIUS, STRING_RADIUS, 1, 8),
      new THREE.MeshStandardMaterial({ color: COLOR.string, roughness: 0.6, metalness: 0.2 }),
    );

    this.bob = new THREE.Mesh(
      new THREE.SphereGeometry(BOB_RADIUS, 28, 20),
      new THREE.MeshStandardMaterial({ color: COLOR.bob, roughness: 0.35, metalness: 0.15 }),
    );

    // —— 量角器：以悬点为圆心的圆弧 + 竖直参考线 ——
    this.arc = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLOR.arc, transparent: true, opacity: 0.85 }),
    );
    this.verticalGuide = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: COLOR.arc, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.7 }),
    );

    this.arrowVelocity = new VectorArrow(COLOR.velocity);
    this.arrowTension = new VectorArrow(COLOR.tension);
    this.arrowGravity = new VectorArrow(COLOR.gravity);
    this.arrowRestore = new VectorArrow(COLOR.restore, { opacity: 0.85 });

    this.trail = new TrailLine({ color: COLOR.bob, maxPoints: 3000, opacity: 0.5 });
    this.strobe = new StrobePool({ color: 0x8e6fb8, count: 180, radius: 0.055 });

    this.root.add(
      this.support,
      this.pivot,
      this.string,
      this.bob,
      this.arc,
      this.verticalGuide,
      this.arrowVelocity.object,
      this.arrowTension.object,
      this.arrowGravity.object,
      this.arrowRestore.object,
      this.trail.object,
      this.strobe.group,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.strobeInterval = this.parameters.strobeInterval ?? 0.1;
    this.state = createPendulum(this.parameters);
    this.lastStrobe = 0;
    this.trail.reset();
    this.strobe.reset();

    const { length } = this.parameters;
    const width = Math.max(0.7, length * Math.sin(this.parameters.initialAngle * Math.PI / 180) + VELOCITY_LENGTH);
    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-width, 0, -0.4),
      new THREE.Vector3(width, length + BASE_Y + 0.2, 0.4),
    );
    this.root.position.y = BASE_Y;
    this.support.position.set(0, length + 0.05, 0);
    this.pivot.position.set(0, length, 0);

    this.#buildGauge();
    this.#sync();
    this.#applyView();
    this.#pushStrobe();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepPendulum(this.state, dt);
    this.#sync();
    this.#pushStrobe();
  }

  /** 量角器几何：随摆长与初始摆角重建 */
  #buildGauge() {
    const { length, initialAngle } = this.parameters;
    const span = Math.max((Math.abs(initialAngle) * Math.PI) / 180, 0.12) * 1.15;
    const radius = Math.min(length * 0.55, 0.95);

    const steps = 48;
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const angle = -span + (2 * span * i) / steps;
      points.push(new THREE.Vector3(Math.sin(angle) * radius, length - Math.cos(angle) * radius, 0.03));
    }
    this.resources.release(this.arc.geometry);
    this.arc.geometry = new THREE.BufferGeometry().setFromPoints(points);
    this.resources.track(this.arc.geometry);

    this.resources.release(this.verticalGuide.geometry);
    this.verticalGuide.geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, length, 0.03),
      new THREE.Vector3(0, length - radius * 1.12, 0.03),
    ]);
    this.resources.track(this.verticalGuide.geometry);
    this.verticalGuide.computeLineDistances();
  }

  /** 把解析解状态同步到场景（不含频闪打点） */
  #sync() {
    const { theta, v, tension } = this.state;
    const { length } = this.parameters;

    const bobX = length * Math.sin(theta);
    const bobY = length * (1 - Math.cos(theta));

    this.bob.position.set(bobX, bobY, 0);
    this.string.position.set(bobX / 2, length - (length * Math.cos(theta)) / 2, 0);
    this.string.scale.y = length;
    // 圆柱默认沿 +Y，旋转 π+θ 后恰好指向 (sinθ, −cosθ)，即悬点→摆球方向
    this.string.rotation.z = Math.PI + theta;

    this.trail.push({ x: bobX, y: bobY, z: 0 });

    // 切向单位矢量 t̂ = (cosθ, sinθ)：θ 增大方向
    const tangent = { x: Math.cos(theta), y: Math.sin(theta), z: 0 };
    const towardPivot = { x: -Math.sin(theta), y: Math.cos(theta), z: 0 };
    const origin = { x: bobX, y: bobY, z: 0 };

    if (this.view.velocityVectors) {
      const speed = Math.abs(v);
      const dir = v >= 0 ? tangent : { x: -tangent.x, y: -tangent.y, z: 0 };
      const full = Math.max(maxSpeed(this.state), 1e-6);
      this.arrowVelocity.set(origin, dir, (speed / full) * VELOCITY_LENGTH);
    } else {
      this.arrowVelocity.hide();
    }

    if (this.view.forceVectors) {
      // 拉力与重力都用「mg 为 1 个箭头长度」的比例，T/mg 一眼可比
      const weight = this.parameters.mass * this.parameters.gravity;
      const weightLength = Math.min(WEIGHT_LENGTH, BASE_Y - 0.05, length * 0.8);
      const scale = weightLength / Math.max(weight, 1e-6);
      this.arrowTension.set(origin, towardPivot, Math.min(tension * scale, WEIGHT_LENGTH * 3));
      this.arrowGravity.set(origin, { x: 0, y: -1, z: 0 }, weightLength);
    } else {
      this.arrowTension.hide();
      this.arrowGravity.hide();
    }

    if (this.view.restoringForce) {
      // 回复力 = 重力沿切向的分量，大小 mg·sinθ，方向指向平衡位置
      const magnitude = Math.abs(Math.sin(theta));
      const sign = theta > 0 ? -1 : 1;
      this.arrowRestore.set(origin, { x: tangent.x * sign, y: tangent.y * sign, z: 0 }, magnitude * Math.min(WEIGHT_LENGTH, BASE_Y - 0.05, length * 0.8));
    } else {
      this.arrowRestore.hide();
    }
  }

  #pushStrobe() {
    if (!this.view.strobe) return;
    if (this.time - this.lastStrobe < this.strobeInterval - 1e-9) return;
    this.strobe.push(this.bob.position);
    this.lastStrobe = this.time;
  }

  #applyView() {
    this.trail.object.visible = this.view.trail;
    this.strobe.group.visible = this.view.strobe;
    this.arc.visible = this.view.trail;
    this.verticalGuide.visible = this.view.trail;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const { theta, x, v, tension, energy, theta0 } = this.state;
    const { length, gravity } = this.parameters;
    return Object.freeze({
      t: this.time,
      angle: (theta * 180) / Math.PI,
      x,
      v,
      tension,
      period: this.state.period,
      periodCorrection: periodCorrection(length, gravity, theta0),
      energy,
    });
  }
}

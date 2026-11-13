import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { createCollisionWorld } from '../../../core/CollisionWorld.js';
import { TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  collisionAfter,
  kineticEnergyOf,
} from './physics.js';

const BALL_RADIUS = 0.35;
const RAIL_TOP = 0.12;                 // 导轨上表面高度
const BALL_Y = RAIL_TOP + BALL_RADIUS;  // 球心高度：球恰好坐在导轨上
const START_X = 4.2;
const RAIL_HALF = 5.2;
const ARROW_Z = 0.42;
const VELOCITY_LENGTH = 1.3;

const BALLS = [
  { key: 'A', color: 0x2f6fd0, massKey: 'massA', speedKey: 'speedA' },
  { key: 'B', color: 0xe07a24, massKey: 'massB', speedKey: 'speedB' },
];

const COLOR = {
  rail: 0xc9d2da,
  contact: 0xd9534f,
};

/**
 * 两球对心碰撞：cannon-es 负责位置积分与相交检测，冲量由解析解施加。
 * 结果与教材公式逐位对应：动量严格守恒、分离速度 = e × 接近速度。
 */
export default class CentralCollisionModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.world = null;
    this.collided = false;
    this.detection = null;
    this.collisionTime = 0;
    this.collisionX = 0;
    this.kinetic0 = 0;
    this.view = { velocityVectors: true, trail: true, contactMarker: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.rail = new THREE.Mesh(
      new THREE.BoxGeometry(RAIL_HALF * 2, 0.12, 1.0),
      new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.8 }),
    );
    this.rail.position.y = RAIL_TOP / 2;

    // 导轨中心线：便于判断碰撞点是否在两球中点
    this.centerLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, RAIL_TOP + 0.01, -0.42),
        new THREE.Vector3(0, RAIL_TOP + 0.01, 0.42),
      ]),
      new THREE.LineBasicMaterial({ color: 0xa8b3bd }),
    );

    this.balls = BALLS.map((config) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_RADIUS, 28, 20),
        new THREE.MeshStandardMaterial({ color: config.color, roughness: 0.35, metalness: 0.1 }),
      );
      const arrow = new VectorArrow(config.color);
      const trail = new TrailLine({ color: config.color, maxPoints: 1600, opacity: 0.5 });
      return { ...config, mesh, arrow, trail, state: { x: 0, vx: 0 } };
    });

    this.contactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.16, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.contact, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.contactRing.rotation.x = -Math.PI / 2;
    this.contactRing.position.y = RAIL_TOP + 0.01;
    this.contactRing.visible = false;

    this.root.add(
      this.rail,
      this.centerLine,
      ...this.balls.flatMap((ball) => [ball.mesh, ball.arrow.object, ball.trail.object]),
      this.contactRing,
    );
    this.resources.track(this.root);

    // 外部物理引擎：动态 import，只有进入本模型才加载
    this.world = await createCollisionWorld({ restitution: 0.6, fixedStep: 1 / 240, maxSubSteps: 8 });

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #buildBodies() {
    for (const ball of this.balls) this.world.removeBody(ball.key);

    for (const ball of this.balls) {
      const startX = ball.key === 'A' ? -START_X : START_X;
      this.world.addSphere(ball.key, {
        mass: this.parameters[ball.massKey],
        radius: BALL_RADIUS,
        x: startX,
        y: BALL_Y,
        vx: this.parameters[ball.speedKey],
      });
    }
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.collided = false;
    this.detection = null;
    this.collisionTime = 0;
    this.collisionX = 0;

    this.world.setRestitution(this.parameters.restitution);
    this.#buildBodies();

    this.kinetic0 =
      kineticEnergyOf(this.parameters.massA, this.parameters.speedA)
      + kineticEnergyOf(this.parameters.massB, this.parameters.speedB);
    this.velocityScale = VELOCITY_LENGTH / Math.max(
      1,
      Math.abs(this.parameters.speedA),
      Math.abs(this.parameters.speedB),
    );

    this.contactRing.visible = false;
    for (const ball of this.balls) {
      ball.trail.reset();
      ball.arrow.hide();
    }
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;

    this.world.step(dt);

    // 导轨约束：只保留沿 x 的运动（等效于光滑直导轨）
    for (const ball of this.balls) {
      const body = this.world.body(ball.key);
      body.position.y = BALL_Y;
      body.position.z = 0;
      body.velocity.y = 0;
      body.velocity.z = 0;
    }

    this.#detect();
    this.#sync();
    this.#applyView();

    const limit = Math.max(...this.balls.map((ball) => Math.abs(ball.state.x)));
    if (limit > RAIL_HALF || this.time >= 12) this.status = 'ended';
  }

  /**
   * 碰撞判定：以引擎的 beginContact 事件为主。
   * 几何重叠只在「引擎漏检」（穿透超过球半径 10%，理论上只在极高速度下出现）
   * 时兜底，避免兜底逻辑抢在引擎前面，让碰撞检测真的由引擎完成。
   */
  #detect() {
    if (this.collided) return;
    const a = this.world.read('A');
    const b = this.world.read('B');
    if (!a || !b) return;

    const gap = b.x - a.x;
    const closing = a.vx - b.vx;

    if (this.world.pendingContact) this.#resolve(a, b, 'engine');
    else if (closing > 1e-6 && gap <= BALL_RADIUS * 1.8) this.#resolve(a, b, 'fallback');
  }

  #resolve(a, b, source) {
    const massA = this.parameters.massA;
    const massB = this.parameters.massB;
    const { vA, vB } = collisionAfter(massA, a.vx, massB, b.vx, this.parameters.restitution);

    // 位置修正：把可能的重叠推开到恰好相切，再施加解析冲量
    const mid = (a.x + b.x) / 2;
    this.world.setState('A', { x: mid - BALL_RADIUS, y: BALL_Y, vx: vA });
    this.world.setState('B', { x: mid + BALL_RADIUS, y: BALL_Y, vx: vB });

    this.collided = true;
    this.detection = source;
    this.collisionTime = this.time;
    this.collisionX = mid;
    this.contactRing.position.x = mid;
    this.#sync();
  }

  #sync() {
    for (const ball of this.balls) {
      const state = this.world.read(ball.key);
      if (!state) continue;
      ball.state = state;
      ball.mesh.position.set(state.x, BALL_Y, 0);

      if (this.view.trail) ball.trail.push({ x: state.x, y: RAIL_TOP + 0.02, z: 0 });
      if (this.view.velocityVectors && Math.abs(state.vx) > 0.01) {
        ball.arrow.set(
          { x: state.x, y: BALL_Y, z: ARROW_Z },
          { x: Math.sign(state.vx), y: 0, z: 0 },
          Math.abs(state.vx) * this.velocityScale,
        );
      } else {
        ball.arrow.hide();
      }
    }
  }

  #applyView() {
    for (const ball of this.balls) ball.trail.object.visible = this.view.trail;
    this.contactRing.visible = this.view.contactMarker && this.collided;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    if (this.world) this.#sync();
  }

  getState() {
    const [a, b] = this.balls;
    if (!a?.state || !b?.state) return super.getState();
    const massA = this.parameters.massA;
    const massB = this.parameters.massB;
    const p1 = massA * a.state.vx;
    const p2 = massB * b.state.vx;
    const kinetic = kineticEnergyOf(massA, a.state.vx) + kineticEnergyOf(massB, b.state.vx);

    return Object.freeze({
      t: this.time,
      v1: a.state.vx,
      v2: b.state.vx,
      p1,
      p2,
      pTotal: p1 + p2,
      kinetic,
      kineticLoss: this.kinetic0 - kinetic,
    });
  }

  dispose() {
    this.world?.dispose();
    this.world = null;
    super.dispose();
  }
}

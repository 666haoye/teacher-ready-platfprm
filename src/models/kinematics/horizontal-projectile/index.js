import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  Crosshair,
  GuideLine,
  StrobePool,
  TrailLine,
  VectorArrow,
} from '../../../utils/render.js';
import { createProjectile, flightTime, speedOf, stepProjectile } from './physics.js';

/** 球色与参数键的绑定：甲球 / 乙球 */
const BALLS = [
  { key: 'A', color: 0x1e9e50, speedKey: 'speedA' },
  { key: 'B', color: 0xf07a24, speedKey: 'speedB' },
];

const BALL_RADIUS = 0.16;
const ARROW_SCALE = 0.1;          // 速度(m/s) → 箭头长度(世界单位)
const COLOR_VX = 0x1db954;        // 水平分速度：绿色
const COLOR_VY = 0xe0a825;        // 竖直分速度：黄色

const ZERO = { x: 0, y: 0, z: 0 };
const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_Y_DOWN = { x: 0, y: -1, z: 0 };

export default class ProjectileModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.balls = [];
    this.time = 0;
    this.flight = 0;
    this.strobeInterval = 0.1;
    this.view = {
      velocityVectors: true,
      trail: true,
      strobe: true,
      projections: true,
    };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 抛出点：竖直标杆（竖直分运动的投影基准）+ 平台边缘 ——
    this.pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1, 8),
      new THREE.MeshStandardMaterial({ color: 0x9aa7b2, roughness: 0.8 }),
    );
    this.platform = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.1, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xc3ccd4, roughness: 0.85 }),
    );
    this.root.add(this.pole, this.platform);

    this.balls = BALLS.map((config) => this.#createBall(config));

    // 一次性追踪全部几何体与材质，dispose 时统一释放
    this.resources.track(this.root);

    // 初始化状态，保证 init 后即可安全读取 getState()
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #createBall({ key, color, speedKey }) {
    const ball = { key, color, speedKey, state: null, lastStrobe: 0 };

    ball.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 18),
      new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.05 }),
    );
    ball.mesh.position.set(0, this.parameters.height ?? 10, 0);

    // 两个分速度箭头挂在球下，自动跟随
    ball.arrowX = new VectorArrow(COLOR_VX);
    ball.arrowY = new VectorArrow(COLOR_VY);
    ball.mesh.add(ball.arrowX.object, ball.arrowY.object);

    ball.strobe = new StrobePool({ color, count: 140, radius: 0.07 });
    ball.trail = new TrailLine({ color, maxPoints: 2400, opacity: 0.55 });

    // 分运动投影：地面十字（水平位移）+ 墙面十字（竖直高度）
    ball.crossGround = new Crosshair(color, 0.3, 0.9);
    ball.crossGround.object.rotation.x = -Math.PI / 2;
    ball.crossWall = new Crosshair(color, 0.22, 0.9);
    ball.crossWall.object.position.z = 0.05;

    // 参考线：球 → y 轴（水平位移）、球 → 地面（下落高度）
    ball.guideH = new GuideLine(color, 0.3);
    ball.guideV = new GuideLine(color, 0.3);

    ball.landing = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.3, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    ball.landing.rotation.x = -Math.PI / 2;
    ball.landing.position.y = 0.005;
    ball.landing.visible = false;

    this.root.add(
      ball.mesh,
      ball.strobe.group,
      ball.trail.object,
      ball.crossGround.object,
      ball.crossWall.object,
      ball.guideH.object,
      ball.guideV.object,
      ball.landing,
    );
    return ball;
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { height, gravity, strobeInterval } = this.parameters;
    this.strobeInterval = strobeInterval;
    this.flight = flightTime(height, gravity);

    // 依据最远射程自动缩放 + 居中，使 0.5–30 m 的任何高度都能完整入画
    const maxRange = Math.max(this.parameters.speedA, this.parameters.speedB) * this.flight;
    const scale = Math.min(1, 16 / Math.max(maxRange, 1), 12 / height);
    this.root.scale.setScalar(scale);
    this.root.position.x = -(maxRange * scale) / 2;
    const arrowReach = Math.max(this.parameters.speedA, this.parameters.speedB) * ARROW_SCALE;
    this.viewBounds = new THREE.Box3(
      new THREE.Vector3((-maxRange / 2 - 1) * scale, (-gravity * this.flight * ARROW_SCALE - BALL_RADIUS) * scale, -0.5),
      new THREE.Vector3((maxRange / 2 + arrowReach + 1) * scale, (height + BALL_RADIUS) * scale, 0.5),
    );

    this.pole.scale.y = height;
    this.pole.position.y = height / 2;
    this.platform.position.set(-0.4, height - BALL_RADIUS - 0.05, 0);

    for (const ball of this.balls) {
      ball.state = createProjectile({
        speed: this.parameters[ball.speedKey],
        height,
        gravity,
      });
      ball.lastStrobe = 0;
      ball.strobe.reset();
      ball.trail.reset();
      ball.landing.visible = false;
      ball.mesh.position.set(0, height, 0);
      ball.arrowX.hide();
      ball.arrowY.hide();
      this.#syncBall(ball);
    }
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;

    let allLanded = true;
    for (const ball of this.balls) {
      stepProjectile(ball.state, dt);
      this.#syncBall(ball);
      if (!ball.state.landed) allLanded = false;
    }
    if (allLanded) this.status = 'ended';
  }

  #syncBall(ball) {
    const state = ball.state;
    ball.mesh.position.set(state.x, state.y, 0);

    // 分速度矢量：水平恒定、竖直按 gt 增长
    if (this.view.velocityVectors) {
      ball.arrowX.set(ZERO, AXIS_X, Math.abs(state.v0) * ARROW_SCALE);
      const vy = Math.abs(state.vy);
      if (vy > 0.01) {
        ball.arrowY.set(ZERO, state.vy < 0 ? AXIS_Y_DOWN : { x: 0, y: 1, z: 0 }, vy * ARROW_SCALE);
      } else {
        ball.arrowY.hide();
      }
    } else {
      ball.arrowX.hide();
      ball.arrowY.hide();
    }

    ball.trail.push(state);

    if (state.t - ball.lastStrobe >= this.strobeInterval - 1e-9) {
      ball.strobe.push(state);
      ball.lastStrobe = state.t;
    }

    ball.crossGround.object.position.set(state.x, 0.005, 0);
    ball.crossWall.object.position.y = Math.max(state.y, 0);
    ball.guideH.set(0, state.y, 0, state.x, state.y, 0);
    ball.guideV.set(state.x, state.y, 0, state.x, 0, 0);

    if (state.landed && !ball.landing.visible) {
      ball.landing.position.x = state.landX;
      ball.landing.visible = true;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    if (this.balls[0]?.state) this.balls.forEach((ball) => this.#syncBall(ball));
  }

  #applyView() {
    for (const ball of this.balls) {
      ball.trail.object.visible = this.view.trail;
      ball.strobe.group.visible = this.view.strobe;
      const showProjection = this.view.projections;
      ball.crossGround.object.visible = showProjection;
      ball.crossWall.object.visible = showProjection;
      ball.guideH.object.visible = showProjection;
      ball.guideV.object.visible = showProjection;
    }
  }

  getState() {
    const [a, b] = this.balls;
    if (!a?.state || !b?.state) return super.getState();
    return Object.freeze({
      t: this.time,
      xA: a.state.x,
      xB: b.state.x,
      y: a.state.y,
      vxA: a.state.v0,
      vxB: b.state.v0,
      vyA: a.state.vy,
      vyB: b.state.vy,
      VA: speedOf(a.state),
      VB: speedOf(b.state),
    });
  }
}

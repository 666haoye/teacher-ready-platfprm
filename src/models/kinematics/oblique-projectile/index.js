import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  Crosshair,
  GuideLine,
  StrobePool,
  TrailLine,
  VectorArrow,
} from '../../../utils/render.js';
import {
  apexTimeOf,
  createObliqueState,
  flightTimeOf,
  impactSpeedOf,
  maxHeightOf,
  optimalAngle,
  rangeOf,
  stepOblique,
  trajectoryPoints,
} from './physics.js';

const BALL_RADIUS = 0.17;
const ARROW_SCALE = 0.11;            // 速度(m/s) → 箭头长度(世界单位)
const BARREL_LENGTH = 1.35;
const FAMILY_ANGLES = [15, 30, 45, 60, 75];

const COLOR = {
  ball: 0x2563eb,
  vx: 0x1db954,        // 水平分速度：绿
  vy: 0xe0a825,        // 竖直分速度：黄
  speed: 0x7c3aed,     // 合速度：紫
  ghost: 0x94a3b8,     // 轨迹族：灰
  ghostBest: 0x7c3aed, // 最大射程角轨迹：紫
  apex: 0xdb3a5c,
  landing: 0x0f766e,
  launcher: 0x64748b,
  ground: 0xe9eef4,
};

const ZERO = { x: 0, y: 0, z: 0 };
const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_Y = { x: 0, y: 1, z: 0 };
const AXIS_Y_DOWN = { x: 0, y: -1, z: 0 };

export default class ObliqueProjectileModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.strobeInterval = 0.1;
    this.scale = 1;
    this.view = {
      velocityVectors: true,
      projections: true,
      strobe: true,
      trail: true,
      trajectoryFamily: true,
    };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 地面与落点标尺带 ——
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 24),
      new THREE.MeshStandardMaterial({ color: COLOR.ground, roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;

    this.rangeStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.02, 0.5),
      new THREE.MeshBasicMaterial({ color: COLOR.landing, transparent: true, opacity: 0.55 }),
    );
    this.rangeStrip.position.y = 0.01;

    // —— 发射器：底座 + 可俯仰的炮管 ——
    this.launcherBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.5, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: COLOR.launcher, roughness: 0.8 }),
    );
    this.barrel = new THREE.Group();
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.13, BARREL_LENGTH, 20),
      new THREE.MeshStandardMaterial({ color: COLOR.launcher, roughness: 0.55, metalness: 0.35 }),
    );
    tube.position.y = -BARREL_LENGTH / 2 - 0.08;
    const muzzle = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.035, 10, 20),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 }),
    );
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.y = -0.1;
    this.barrel.add(tube, muzzle);

    // —— 小球与附属显示件 ——
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 26, 20),
      new THREE.MeshStandardMaterial({ color: COLOR.ball, roughness: 0.35 }),
    );

    this.arrowVx = new VectorArrow(COLOR.vx);
    this.arrowVy = new VectorArrow(COLOR.vy);
    this.arrowSpeed = new VectorArrow(COLOR.speed);
    this.ball.add(this.arrowVx.object, this.arrowVy.object, this.arrowSpeed.object);

    this.strobe = new StrobePool({ color: COLOR.ball, count: 160, radius: 0.075 });
    this.trail = new TrailLine({ color: COLOR.ball, maxPoints: 2600, opacity: 0.6 });

    // 分运动投影：地面十字 + 参考线（球→地面 / 球→竖直轴）
    this.crossGround = new Crosshair(COLOR.ball, 0.3, 0.9);
    this.crossGround.object.rotation.x = -Math.PI / 2;
    this.guideV = new GuideLine(COLOR.ball, 0.3);
    this.guideH = new GuideLine(COLOR.ball, 0.3);

    // 最高点与落点标记
    this.apexMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.26, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.apex, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    this.apexMarker.visible = false;
    this.apexGuide = new GuideLine(COLOR.apex, 0.4);

    this.landingMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.34, 28),
      new THREE.MeshBasicMaterial({ color: COLOR.landing, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    this.landingMarker.rotation.x = -Math.PI / 2;
    this.landingMarker.visible = false;

    // —— 轨迹族：不同抛射角的完整抛物线（含最大射程角高亮） ——
    this.family = FAMILY_ANGLES.map((angle) => ({
      angle,
      line: new TrailLine({ color: COLOR.ghost, maxPoints: 96, opacity: 0.4 }),
    }));

    this.root.add(
      this.ground,
      this.rangeStrip,
      this.launcherBase,
      this.barrel,
      this.ball,
      this.strobe.group,
      this.trail.object,
      this.crossGround.object,
      this.guideV.object,
      this.guideH.object,
      this.apexMarker,
      this.apexGuide.object,
      this.landingMarker,
      ...this.family.map((item) => item.line.object),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { v0, angle, height, gravity, strobeInterval } = this.parameters;
    this.strobeInterval = strobeInterval;
    this.state = createObliqueState({ v0, angle, height, gravity });

    // 依据射程与最高点自动缩放 + 水平居中，保证任何参数组都完整入画
    const range = rangeOf({ v0, angle, height, gravity });
    const apex = maxHeightOf({ v0, angle, height, gravity });
    this.scale = Math.min(1, 15 / Math.max(range, 1), 11 / Math.max(apex, 1));
    this.root.scale.setScalar(this.scale);
    this.root.position.x = -(range * this.scale) / 2;

    // 炮管俯仰
    const rad = (angle * Math.PI) / 180;
    this.barrel.rotation.z = rad;
    this.barrel.position.set(Math.cos(rad) * 0.12, Math.max(height, 0) + Math.sin(rad) * 0.12, 0);
    this.launcherBase.position.set(0, Math.max(height, 0), 0);

    // 落点标尺带
    this.rangeStrip.scale.x = Math.max(range, 0.001);
    this.rangeStrip.position.x = range / 2;

    // 轨迹族（跳过与当前抛射角过近的曲线，避免与实轨重叠）
    this.#rebuildFamily();

    this.strobe.reset();
    this.trail.reset();
    this.landingMarker.visible = false;
    this.apexMarker.visible = false;
    this.lastStrobe = 0;
    this.#sync();
  }

  #rebuildFamily() {
    const { v0, angle, height, gravity } = this.parameters;
    const best = optimalAngle({ v0, height, gravity });
    for (const item of this.family) {
      item.line.reset();
      const near = Math.abs(item.angle - angle) < 2.5;
      if (near) continue;                       // 与当前角度重合，交给实轨绘制
      for (const point of trajectoryPoints({ v0, angle: item.angle, height, gravity }, 80)) {
        item.line.push(point);
      }
      const isBest = Math.abs(item.angle - best) < 2.5;
      item.line.object.material.color.set(isBest ? COLOR.ghostBest : COLOR.ghost);
      item.line.object.material.opacity = isBest ? 0.65 : 0.4;
    }
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepOblique(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.landed) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    this.ball.position.set(state.x, state.y, 0);

    if (this.view.velocityVectors) {
      this.arrowVx.set(ZERO, AXIS_X, Math.abs(state.vx) * ARROW_SCALE);
      if (Math.abs(state.vy) > 0.01) {
        this.arrowVy.set(ZERO, state.vy < 0 ? AXIS_Y_DOWN : AXIS_Y, Math.abs(state.vy) * ARROW_SCALE);
      } else {
        this.arrowVy.hide();
      }
      const speed = Math.hypot(state.vx, state.vy);
      this.arrowSpeed.set(ZERO, { x: state.vx, y: state.vy, z: 0 }, speed * ARROW_SCALE);
    } else {
      this.arrowVx.hide();
      this.arrowVy.hide();
      this.arrowSpeed.hide();
    }

    this.trail.push(state);
    if (state.t - this.lastStrobe >= this.strobeInterval - 1e-9) {
      this.strobe.push(state);
      this.lastStrobe = state.t;
    }

    this.crossGround.object.position.set(state.x, 0.02, 0);
    this.guideV.set(state.x, state.y, 0, state.x, 0, 0);
    this.guideH.set(0, state.y, 0, state.x, state.y, 0);

    // 最高点标记（过最高点后常显）
    if (!state.landed || state.apexY > Math.max(this.parameters.height, 0) + 1e-6) {
      this.apexMarker.position.set(state.apexX, state.apexY, 0);
      this.apexMarker.visible = state.t >= apexTimeOf(this.parameters) - 1e-9;
      this.apexGuide.set(state.apexX, state.apexY, 0, state.apexX, 0, 0);
    }

    if (state.landed) {
      this.landingMarker.position.set(state.landX, 0.02, 0);
      this.landingMarker.visible = true;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.trail.object.visible = this.view.trail;
    this.strobe.group.visible = this.view.strobe;
    this.crossGround.object.visible = this.view.projections;
    this.guideV.object.visible = this.view.projections;
    this.guideH.object.visible = this.view.projections;
    for (const item of this.family) item.line.object.visible = this.view.trajectoryFamily;
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const { v0, angle, height, gravity } = this.parameters;
    return Object.freeze({
      t: this.time,
      x: state.x,
      y: state.y,
      vx: state.vx,
      vy: state.vy,
      speed: Math.hypot(state.vx, state.vy),
      apexHeight: maxHeightOf({ v0, angle, height, gravity }),
      range: rangeOf({ v0, angle, height, gravity }),
      flightTime: flightTimeOf({ v0, angle, height, gravity }),
      impactSpeed: impactSpeedOf({ v0, height, gravity }),
      optimalAngle: optimalAngle({ v0, height, gravity }),
    });
  }
}

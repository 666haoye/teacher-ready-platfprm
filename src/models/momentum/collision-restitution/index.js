import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  collisionOutcome,
  createCollisionState,
  energyLossFraction,
  kineticEnergy,
  stepCollision,
  totalMomentum,
} from './physics.js';

const BALLS = [
  { key: 'A', color: 0x2563eb },
  { key: 'B', color: 0xf07a24 },
];
const ARROW_SCALE = 0.14;

const COLOR = {
  rail: 0xb6c2ce,
  railEdge: 0x94a3b8,
  velocity: 0x1db954,
  flash: 0xdb3a5c,
};

const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_X_NEG = { x: -1, y: 0, z: 0 };

export default class CollisionRestitutionModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.view = { velocityVectors: true, strobe: true, trail: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 气垫导轨 ——
    this.rail = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.1, 0.5),
      new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.85 }),
    );
    this.railEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.rail.geometry, 20),
      new THREE.LineBasicMaterial({ color: COLOR.railEdge, transparent: true, opacity: 0.7 }),
    );

    this.balls = BALLS.map((config, index) => {
      const radius = index === 0 ? 0.24 : 0.19;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 26, 20),
        new THREE.MeshStandardMaterial({ color: config.color, roughness: 0.32, metalness: 0.1 }),
      );
      const arrow = new VectorArrow(COLOR.velocity);
      mesh.add(arrow.object);
      const strobe = new StrobePool({ color: config.color, count: 140, radius: 0.055 });
      const trail = new TrailLine({ color: config.color, maxPoints: 1800, opacity: 0.55 });
      return { ...config, radius, mesh, arrow, strobe, trail, lastStrobe: 0 };
    });

    // 碰撞闪光环
    this.flash = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.34, 28),
      new THREE.MeshBasicMaterial({ color: COLOR.flash, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    this.flash.rotation.x = -Math.PI / 2;
    this.flash.visible = false;

    this.root.add(
      this.rail,
      this.railEdges,
      ...this.balls.map((ball) => ball.mesh),
      ...this.balls.map((ball) => ball.strobe.group),
      ...this.balls.map((ball) => ball.trail.object),
      this.flash,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { trackLength } = this.parameters;
    this.state = createCollisionState({
      m1: this.parameters.massA,
      m2: this.parameters.massB,
      v1: this.parameters.speedA,
      v2: this.parameters.speedB,
      x1: -trackLength / 2 + 1,
      x2: trackLength / 2 - 1,
    });
    this.time = 0;

    this.scale = Math.min(1, 11 / trackLength);
    this.root.scale.setScalar(this.scale);
    this.root.position.x = 0;
    this.rail.scale.x = trackLength;
    this.railEdges.scale.x = trackLength;
    this.flash.visible = false;

    for (const ball of this.balls) {
      ball.strobe.reset();
      ball.trail.reset();
      ball.lastStrobe = 0;
      ball.arrow.hide();
    }
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepCollision(this.state, {
      restitution: this.parameters.restitution,
      radiusA: this.balls[0].radius,
      radiusB: this.balls[1].radius,
      trackLength: this.parameters.trackLength,
    }, dt);
    this.#sync();
    if (this.state.finished) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    this.balls[0].mesh.position.set(state.x1, this.balls[0].radius, 0);
    this.balls[1].mesh.position.set(state.x2, this.balls[1].radius, 0);

    if (this.view.velocityVectors) {
      for (const [index, ball] of this.balls.entries()) {
        const v = index === 0 ? state.v1 : state.v2;
        if (Math.abs(v) > 0.01) {
          ball.arrow.set({ x: 0, y: 0, z: 0 }, v > 0 ? AXIS_X : AXIS_X_NEG, Math.abs(v) * ARROW_SCALE);
        } else {
          ball.arrow.hide();
        }
      }
    } else {
      for (const ball of this.balls) ball.arrow.hide();
    }

    for (const [index, ball] of this.balls.entries()) {
      if (state.t - ball.lastStrobe >= 0.1 - 1e-9) {
        ball.strobe.push(ball.mesh.position);
        ball.lastStrobe = state.t;
      }
      ball.trail.push(ball.mesh.position);
    }

    if (state.collided && !this.flash.visible) {
      this.flash.position.set(state.collisionX, 0.12, 0);
      this.flash.visible = true;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    for (const ball of this.balls) {
      ball.strobe.group.visible = this.view.strobe;
      ball.trail.object.visible = this.view.trail;
    }
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const { massA, massB, restitution } = this.parameters;
    return Object.freeze({
      t: this.time,
      xA: state.x1,
      xB: state.x2,
      vA: state.v1,
      vB: state.v2,
      momentumA: massA * state.v1,
      momentumB: massB * state.v2,
      momentumTotal: totalMomentum({ m1: massA, m2: massB, v1: state.v1, v2: state.v2 }),
      kineticA: kineticEnergy(massA, state.v1),
      kineticB: kineticEnergy(massB, state.v2),
      kineticTotal: kineticEnergy(massA, state.v1) + kineticEnergy(massB, state.v2),
      energyLoss: energyLossFraction({
        m1: massA,
        m2: massB,
        v1: state.beforeV1,
        v2: state.beforeV2,
        e: restitution,
      }),
      collided: state.collided ? 1 : 0,
    });
  }
}

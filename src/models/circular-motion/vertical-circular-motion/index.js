import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  FLIGHT_DURATION,
  ballisticStateAt,
  createState,
  criticalSpeedOf,
  normalForceAt,
  stepState,
  topSpeedOf,
} from './physics.js';

const COLOR = {
  ring: 0x8fa3b8,
  ball: 0x1e9e50,
  top: 0xdb3a5c,
  detach: 0xc2410c,
  normal: 0x2563eb,
  gravity: 0xdb3a5c,
  velocity: 0x15803d,
  trail: 0x1e9e50,
  ballistic: 0xc2410c,
};
const BALLISTIC_POINTS = 120;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export default class VerticalCircularMotionModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.sceneScale = 1;
    this.willDetach = false;
    this.strobeInterval = 0.1;
    this.lastStrobe = 0;
    this.view = { forceVectors: true, trail: true, strobe: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.045, 8, 72),
      new THREE.MeshStandardMaterial({ color: COLOR.ring, roughness: 0.6, metalness: 0.25 }),
    );
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 22, 16),
      new THREE.MeshStandardMaterial({ color: COLOR.ball, roughness: 0.35 }),
    );
    this.topMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.05, 8, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.top }),
    );
    this.detachMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.045, 8, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.detach }),
    );
    this.radiusLine = new GuideLine(0x64748b, 0.55);
    this.horizontalRef = new GuideLine(0x94a3b8, 0.4);

    this.arrowNormal = new VectorArrow(COLOR.normal);
    this.arrowGravity = new VectorArrow(COLOR.gravity);
    this.arrowVelocity = new VectorArrow(COLOR.velocity);

    this.ballistic = new THREE.Line(
      (() => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BALLISTIC_POINTS * 3), 3));
        g.setDrawRange(0, 0);
        return g;
      })(),
      new THREE.LineBasicMaterial({ color: COLOR.ballistic, transparent: true, opacity: 0.85 }),
    );
    this.ballistic.frustumCulled = false;
    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 900, opacity: 0.6 });
    this.strobe = new StrobePool({ color: COLOR.ball, count: 140, radius: 0.06 });

    this.root.add(
      this.ring, this.ball, this.topMark, this.detachMark,
      this.radiusLine.object, this.horizontalRef.object,
      this.arrowNormal.object, this.arrowGravity.object, this.arrowVelocity.object,
      this.ballistic, this.trail.object, this.strobe.group,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-10, -9, -3),
      new THREE.Vector3(10, 9, 3),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { radius, gravity, strobeInterval } = this.parameters;
    this.sceneScale = Math.min(1, 5.5 / Math.max(radius, 0.1));
    this.strobeInterval = Math.max(0.01, strobeInterval);
    this.lastStrobe = 0;
    this.state = createState(this.parameters);

    const s = this.sceneScale;
    this.ring.scale.set(radius * s, radius * s, 1);
    this.topMark.position.set(0, radius * s, 0);
    this.horizontalRef.set(-radius * s - 0.6, 0, 0, radius * s + 0.6, 0, 0);

    // 预画绳模型的脱离后斜抛轨迹（解析预判，运行中不重建几何）
    const d = this.state.detachment;
    this.willDetach = d.willDetach;
    const array = this.ballistic.geometry.attributes.position.array;
    if (d.willDetach) {
      this.detachMark.position.set(
        clamp(d.x * s, -9, 9), clamp(d.y * s, -8.5, 8.5), 0.02,
      );
      for (let i = 0; i < BALLISTIC_POINTS; i++) {
        const tau = (i / (BALLISTIC_POINTS - 1)) * FLIGHT_DURATION;
        const point = ballisticStateAt(d, gravity, tau);
        array[i * 3] = clamp(point.x * s, -9, 9);
        array[i * 3 + 1] = clamp(point.y * s, -8.5, 8.5);
        array[i * 3 + 2] = 0;
      }
      this.ballistic.geometry.setDrawRange(0, BALLISTIC_POINTS);
    } else {
      this.ballistic.geometry.setDrawRange(0, 0);
      this.detachMark.position.set(0, 0, 0);
    }
    this.ballistic.geometry.attributes.position.needsUpdate = true;

    this.trail.reset();
    this.strobe.reset();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended' || !(dt > 0)) return;
    stepState(this.state, this.parameters, dt);
    this.time = this.state.t;
    this.#sync();
    if (this.state.ended) this.status = 'ended';
  }

  #sync() {
    const st = this.state;
    const s = this.sceneScale;
    const x = clamp(st.x * s, -9, 9);
    const y = clamp(st.y * s, -8.5, 8.5);
    this.ball.position.set(x, y, 0);
    this.radiusLine.set(0, 0, 0, x, y, 0);

    const phi = st.phi;
    const force = this.#constraintForce();
    const sign = Math.sign(force);
    const radial = { x: -sign * Math.sin(phi), y: sign * Math.cos(phi), z: 0 };
    const tangent = { x: st.vx, y: st.vy, z: 0 };
    this.arrowNormal.set(this.ball.position, radial, 0.5 + Math.min(1.4, Math.abs(force) / 60));
    this.arrowGravity.set(this.ball.position, { x: 0, y: -1, z: 0 }, 0.7);
    this.arrowVelocity.set(this.ball.position, tangent, 0.5 + Math.min(1.5, st.v / 12));

    this.trail.push({ x, y, z: 0 });
    if (st.t - this.lastStrobe >= this.strobeInterval - 1e-9) {
      this.strobe.push({ x, y, z: 0 });
      this.lastStrobe = st.t;
    }
    this.#applyView(force);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView(this.#constraintForce());
  }

  #constraintForce() {
    if (this.state.detached) return 0;
    const force = normalForceAt(this.state.phi, this.parameters);
    return this.parameters.constraint === 'rod' ? force : Math.max(0, force);
  }

  #applyView(force) {
    this.trail.object.visible = this.view.trail;
    this.ballistic.visible = this.view.trail && this.willDetach;
    this.strobe.group.visible = this.view.strobe;
    this.radiusLine.object.visible = this.view.guides && !this.state.detached;
    this.horizontalRef.object.visible = this.view.guides;
    this.topMark.visible = this.view.guides;
    this.detachMark.visible = this.view.guides && this.willDetach;
    this.arrowNormal.object.visible = this.view.forceVectors && Math.abs(force) > 1e-6;
    this.arrowGravity.object.visible = this.view.forceVectors;
    this.arrowVelocity.object.visible = this.view.forceVectors && this.state.v > 1e-6;
  }

  getState() {
    const st = this.state;
    if (!st) return super.getState();
    const { mass, gravity, radius } = this.parameters;
    const R = Math.max(1e-6, radius);
    return Object.freeze({
      t: this.time,
      phi: st.phi,
      x: st.x,
      y: st.y,
      v: st.v,
      normalForce: this.#constraintForce(),
      centripetal: st.detached ? 0 : (mass * st.v * st.v) / R,
      kinetic: 0.5 * mass * st.v * st.v,
      potential: mass * gravity * (st.y + R),
      topSpeed: topSpeedOf(this.parameters),
      criticalSpeed: criticalSpeedOf(this.parameters),
      detached: st.detached ? 1 : 0,
    });
  }
}

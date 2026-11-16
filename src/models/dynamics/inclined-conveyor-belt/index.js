import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  angleRad,
  createState,
  frictionCriteria,
  frictionMagnitude,
  gravityAlong,
  stepState,
} from './physics.js';

const COLOR = {
  belt: 0x8fa3b8,
  roller: 0x475569,
  block: 0x1e9e50,
  friction: 0xe0a825,
  gravity: 0xdb3a5c,
  normal: 0x2563eb,
  velocity: 0x15803d,
  trail: 0x1e9e50,
  slip: 0xc2410c,
  lock: 0x7c3aed,
};
const BELT_LENGTH = 9;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export default class InclinedConveyorBeltModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.theta = 0;
    this.strobeInterval = 0.2;
    this.lastStrobe = 0;
    this.view = { forceVectors: true, trail: true, strobe: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.belt = new THREE.Mesh(
      new THREE.BoxGeometry(BELT_LENGTH, 0.18, 1.6),
      new THREE.MeshStandardMaterial({ color: COLOR.belt, roughness: 0.85 }),
    );
    this.rollers = [0, 1].map(() => new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 1.7, 16),
      new THREE.MeshStandardMaterial({ color: COLOR.roller, roughness: 0.6, metalness: 0.25 }),
    ));
    this.rollers.forEach((r) => { r.rotation.x = Math.PI / 2; });

    this.horizontal = new GuideLine(0x94a3b8, 0.5);
    this.beltDirection = new GuideLine(0x64748b, 0.6);
    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.4, 0.6),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.4 }),
    );
    this.lockMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.05, 8, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.lock }),
    );

    this.arrowFriction = new VectorArrow(COLOR.friction);
    this.arrowGravity = new VectorArrow(COLOR.gravity);
    this.arrowNormal = new VectorArrow(COLOR.normal);
    this.arrowVelocity = new VectorArrow(COLOR.velocity);
    this.guideSlip = new GuideLine(COLOR.slip, 0.8);
    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 900, opacity: 0.6 });
    this.strobe = new StrobePool({ color: COLOR.block, count: 150, radius: 0.06 });

    this.root.add(
      this.belt, ...this.rollers,
      this.horizontal.object, this.beltDirection.object,
      this.block, this.lockMark,
      this.arrowFriction.object, this.arrowGravity.object,
      this.arrowNormal.object, this.arrowVelocity.object,
      this.guideSlip.object, this.trail.object, this.strobe.group,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-10, -8, -3),
      new THREE.Vector3(10, 8, 3),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { angle } = this.parameters;
    this.theta = angleRad(angle);
    this.lastStrobe = 0;
    this.state = createState(this.parameters);

    const cos = Math.cos(this.theta);
    const sin = Math.sin(this.theta);
    this.belt.rotation.z = this.theta;
    this.belt.position.set((BELT_LENGTH / 2) * cos, (BELT_LENGTH / 2) * sin, 0);
    this.rollers[0].position.set(0, 0, 0);
    this.rollers[1].position.set(BELT_LENGTH * cos, BELT_LENGTH * sin, 0);
    this.horizontal.set(-1.2, 0, 0, 3, 0, 0);
    this.beltDirection.set(0, 0.02, 0, 3 * cos, 3 * sin, 0.02);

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
    const s = this.state;
    const cos = Math.cos(this.theta);
    const sin = Math.sin(this.theta);
    const along = clamp(s.x * 0.15, -7, 7);
    const x = along * cos;
    const y = along * sin + 0.28;
    this.block.position.set(x, y, 0);
    this.lockMark.position.set(x, y, 0.34);

    const up = { x: cos, y: sin, z: 0 };
    const down = { x: -cos, y: -sin, z: 0 };
    const normal = { x: -sin, y: cos, z: 0 };
    const fMax = Math.max(frictionMagnitude(this.parameters), 1e-6);
    const gAlong = gravityAlong(this.parameters);
    const mg = Math.max(this.parameters.mass * this.parameters.gravity, 1e-6);

    this.arrowFriction.set(this.block.position, s.frictionForce >= 0 ? up : down,
      0.45 + 1.3 * (Math.abs(s.frictionForce) / fMax));
    this.arrowGravity.set(this.block.position, down, 0.45 + 1.1 * (gAlong / mg));
    this.arrowNormal.set(this.block.position, normal, 0.6);
    this.arrowVelocity.set(this.block.position, s.v >= 0 ? up : down,
      0.45 + 1.2 * (Math.abs(s.v) / (Math.abs(s.v) + 6)));

    const beltStart = clamp(s.vBelt * s.t * 0.15, -7, 7);
    const slipZ = 0.35;
    this.guideSlip.set(beltStart * cos, beltStart * sin + 0.03, slipZ, x, y - 0.25, slipZ);
    this.trail.push({ x, y, z: 0 });
    if (s.t - this.lastStrobe >= this.strobeInterval - 1e-9) {
      this.strobe.push({ x, y, z: 0 });
      this.lastStrobe = s.t;
    }
    this.#applyView();
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    this.trail.object.visible = this.view.trail;
    this.strobe.group.visible = this.view.strobe;
    this.horizontal.object.visible = this.view.guides;
    this.beltDirection.object.visible = this.view.guides;
    this.guideSlip.object.visible = this.view.guides;
    this.lockMark.visible = this.view.guides && this.state?.phase === 2;
    this.arrowFriction.object.visible = this.view.forceVectors && Math.abs(this.state.frictionForce) > 1e-6;
    this.arrowGravity.object.visible = this.view.forceVectors;
    this.arrowNormal.object.visible = this.view.forceVectors;
    this.arrowVelocity.object.visible = this.view.forceVectors && Math.abs(this.state.v) > 1e-6;
  }

  getState() {
    const s = this.state;
    if (!s) return super.getState();
    return Object.freeze({
      t: this.time,
      x: s.x,
      v: s.v,
      vBelt: s.vBelt,
      a: s.a,
      frictionForce: s.frictionForce,
      gravityComponent: gravityAlong(this.parameters),
      slip: s.slip,
      heat: s.heat,
      muMinusTan: frictionCriteria(this.parameters),
      relativeSpeed: s.relativeSpeed,
      phase: s.phase,
    });
  }
}

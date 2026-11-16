import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  binaryElements,
  lagrangePoints,
  positionsAt,
  wrapAngle,
} from './physics.js';

const COLOR = {
  starA: 0xf59e0b,
  starB: 0x3b82f6,
  center: 0x334155,
  orbitA: 0xf59e0b,
  orbitB: 0x3b82f6,
  link: 0x64748b,
  lagrange: 0x7c3aed,
  triangle: 0x0f766e,
  gravity: 0xdb3a5c,
  velocity: 0x15803d,
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export default class BinaryStarLagrangeModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.points = null;
    this.strobeInterval = 0.2;
    this.lastStrobe = 0;
    this.view = { orbitTrails: true, lagrangePoints: true, forceVectors: true, construction: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    const unitCircle = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      unitCircle.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
    }
    this.orbitA = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(unitCircle),
      new THREE.LineBasicMaterial({ color: COLOR.orbitA, transparent: true, opacity: 0.55 }),
    );
    this.orbitB = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(unitCircle),
      new THREE.LineBasicMaterial({ color: COLOR.orbitB, transparent: true, opacity: 0.55 }),
    );

    this.starA = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 24, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.starA, emissive: 0x8a4b00, emissiveIntensity: 0.7, roughness: 0.3 }),
    );
    this.starB = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 24, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.starB, emissive: 0x1e3a8a, emissiveIntensity: 0.7, roughness: 0.3 }),
    );
    this.centerMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.center }),
    );
    this.link = new GuideLine(COLOR.link, 0.7);

    this.trailA = new TrailLine({ color: COLOR.starA, maxPoints: 700, opacity: 0.6 });
    this.trailB = new TrailLine({ color: COLOR.starB, maxPoints: 700, opacity: 0.6 });
    this.strobeA = new StrobePool({ color: COLOR.starA, count: 120, radius: 0.055 });
    this.strobeB = new StrobePool({ color: COLOR.starB, count: 120, radius: 0.055 });

    this.arrowGravityA = new VectorArrow(COLOR.gravity);
    this.arrowGravityB = new VectorArrow(COLOR.gravity);
    this.arrowVelocityA = new VectorArrow(COLOR.velocity);
    this.arrowVelocityB = new VectorArrow(COLOR.velocity);

    // 拉格朗日点放在随双星一起旋转的坐标系里
    this.lagrangeGroup = new THREE.Group();
    this.lagrangeMarks = [0, 1, 2, 3, 4].map(() => new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 14, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.lagrange }),
    ));
    this.axisLine = new GuideLine(0x94a3b8, 0.4);
    this.triangleLines = [0, 1, 2, 3].map(() => new GuideLine(COLOR.triangle, 0.55));
    this.lagrangeGroup.add(
      ...this.lagrangeMarks, this.axisLine.object, ...this.triangleLines.map((g) => g.object),
    );

    this.root.add(
      this.orbitA, this.orbitB, this.starA, this.starB, this.centerMark, this.link.object,
      this.trailA.object, this.trailB.object, this.strobeA.group, this.strobeB.group,
      this.arrowGravityA.object, this.arrowGravityB.object,
      this.arrowVelocityA.object, this.arrowVelocityB.object,
      this.lagrangeGroup,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-13, -12, -4),
      new THREE.Vector3(13, 12, 4),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.strobeInterval = Math.max(0.01, this.parameters.strobeInterval);
    this.lastStrobe = 0;
    const e = binaryElements(this.parameters);
    const lp = lagrangePoints(this.parameters);
    this.points = lp;

    this.orbitA.scale.set(e.r1, e.r1, 1);
    this.orbitB.scale.set(e.r2, e.r2, 1);
    this.starA.scale.setScalar(clamp(0.7 + 0.18 * Math.sqrt(e.mA), 0.7, 1.35));
    this.starB.scale.setScalar(clamp(0.7 + 0.18 * Math.sqrt(e.mB), 0.7, 1.35));
    this.centerMark.position.set(0, 0, 0);

    // 旋转系中的 L1–L5 与正三角形辅助线
    const xs = [lp.l1x, lp.l2x, lp.l3x, lp.l4x, lp.l4x];
    const ys = [0, 0, 0, lp.l4y, -lp.l4y];
    for (let i = 0; i < 5; i++) this.lagrangeMarks[i].position.set(xs[i], ys[i], 0.02);
    this.axisLine.set(-e.r1 - 0.8 * e.L, 0, 0.01, e.r2 + 0.8 * e.L, 0, 0.01);
    const a = { x: -e.r1, y: 0 };
    const b = { x: e.r2, y: 0 };
    this.triangleLines[0].set(a.x, a.y, 0.01, lp.l4x, lp.l4y, 0.01);
    this.triangleLines[1].set(b.x, b.y, 0.01, lp.l4x, lp.l4y, 0.01);
    this.triangleLines[2].set(a.x, a.y, 0.01, lp.l4x, -lp.l4y, 0.01);
    this.triangleLines[3].set(b.x, b.y, 0.01, lp.l4x, -lp.l4y, 0.01);

    this.trailA.reset();
    this.trailB.reset();
    this.strobeA.reset();
    this.strobeB.reset();
    this.#applyView();
    this.#sync();
  }

  update(dt) {
    if (this.disposed) return;
    this.time += Math.max(0, Math.min(dt, 0.05));
    this.#sync();
  }

  #sync() {
    const p = positionsAt(this.time, this.parameters);
    const phi = p.phi;
    this.starA.position.set(p.xA, p.yA, 0);
    this.starB.position.set(p.xB, p.yB, 0);
    this.lagrangeGroup.rotation.z = phi;
    this.link.set(p.xA, p.yA, 0.01, p.xB, p.yB, 0.01);

    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const toB = { x: p.xB - p.xA, y: p.yB - p.yA, z: 0 };
    if (this.view.forceVectors) {
      this.arrowGravityA.set(this.starA.position, toB, 0.9);
      this.arrowGravityB.set(this.starB.position, { x: -toB.x, y: -toB.y, z: 0 }, 0.9);
      this.arrowVelocityA.set(this.starA.position, { x: sin, y: -cos, z: 0 }, 0.8);
      this.arrowVelocityB.set(this.starB.position, { x: -sin, y: cos, z: 0 }, 0.8);
    } else {
      this.arrowGravityA.hide();
      this.arrowGravityB.hide();
      this.arrowVelocityA.hide();
      this.arrowVelocityB.hide();
    }

    this.trailA.push({ x: p.xA, y: p.yA, z: 0 });
    this.trailB.push({ x: p.xB, y: p.yB, z: 0 });
    if (this.time - this.lastStrobe >= this.strobeInterval - 1e-9) {
      this.strobeA.push({ x: p.xA, y: p.yA, z: 0 });
      this.strobeB.push({ x: p.xB, y: p.yB, z: 0 });
      this.lastStrobe = this.time;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    this.#sync();
  }

  #applyView() {
    this.orbitA.visible = this.view.orbitTrails;
    this.orbitB.visible = this.view.orbitTrails;
    this.trailA.object.visible = this.view.orbitTrails;
    this.trailB.object.visible = this.view.orbitTrails;
    this.strobeA.group.visible = this.view.orbitTrails;
    this.strobeB.group.visible = this.view.orbitTrails;
    this.lagrangeGroup.visible = this.view.lagrangePoints;
    this.axisLine.object.visible = this.view.construction;
    for (const line of this.triangleLines) line.object.visible = this.view.construction;
    this.link.object.visible = this.view.construction;
    this.centerMark.visible = this.view.construction;
  }

  getState() {
    const p = positionsAt(this.time, this.parameters);
    const lp = this.points ?? lagrangePoints(this.parameters);
    return Object.freeze({
      t: this.time,
      phi: wrapAngle(p.phi),
      r1: p.r1,
      r2: p.r2,
      omega: p.omega,
      period: p.period,
      vA: p.vA,
      vB: p.vB,
      xA: p.xA,
      yA: p.yA,
      l1x: lp.l1x,
      l2x: lp.l2x,
      l3x: lp.l3x,
      l4y: lp.l4y,
      totalMass: p.M,
    });
  }
}

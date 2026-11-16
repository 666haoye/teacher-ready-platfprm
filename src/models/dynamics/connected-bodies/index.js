import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, TrailLine, VectorArrow } from '../../../utils/render.js';
import { angleRad, stateAt } from './physics.js';

const COLOR = {
  track: 0xb6c2d0,
  blockA: 0x1e9e50,
  blockB: 0xf07a24,
  rope: 0x334155,
  force: 0xdb3a5c,
  tension: 0x2563eb,
  water: 0x3b82f6,
  boat: 0xe0a825,
  shore: 0x94a3b8,
  boatV: 0x15803d,
  ropeV: 0x7c3aed,
  perpV: 0xc2410c,
  trail: 0x1e9e50,
};
const MAX_TIME = 12;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export default class ConnectedBodiesModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { forceVectors: true, velocityVectors: true, construction: true, trail: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // —— 左侧：水平轨道 + 两滑块 + 轻绳 ——
    this.track = new THREE.Mesh(
      new THREE.BoxGeometry(7, 0.12, 1.4),
      new THREE.MeshStandardMaterial({ color: COLOR.track, roughness: 0.9 }),
    );
    this.track.position.set(-4.5, -0.3, 0);
    this.blockA = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.5, 0.7),
      new THREE.MeshStandardMaterial({ color: COLOR.blockA, roughness: 0.4 }),
    );
    this.blockB = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.5, 0.7),
      new THREE.MeshStandardMaterial({ color: COLOR.blockB, roughness: 0.4 }),
    );
    this.rope = new GuideLine(COLOR.rope, 0.9);
    this.arrowForce = new VectorArrow(COLOR.force);
    this.arrowTensionA = new VectorArrow(COLOR.tension);
    this.arrowTensionB = new VectorArrow(COLOR.tension);
    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 700, opacity: 0.55 });

    // —— 右侧：水面 + 小船 + 岸 + 收绳矢量三角形 ——
    this.water = new THREE.Mesh(
      new THREE.BoxGeometry(6.4, 0.1, 1.6),
      new THREE.MeshStandardMaterial({ color: COLOR.water, transparent: true, opacity: 0.35, roughness: 0.3 }),
    );
    this.water.position.set(4.3, -0.35, 0);
    this.shore = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.1, 1.5),
      new THREE.MeshStandardMaterial({ color: COLOR.shore, roughness: 0.9 }),
    );
    this.shore.position.set(8.1, 0.2, 0);
    this.boat = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.32, 0.7),
      new THREE.MeshStandardMaterial({ color: COLOR.boat, roughness: 0.45 }),
    );
    this.ropeB = new GuideLine(COLOR.rope, 0.9);
    this.horizontalRef = new GuideLine(0x94a3b8, 0.45);
    this.arrowBoat = new VectorArrow(COLOR.boatV);
    this.arrowRope = new VectorArrow(COLOR.ropeV);
    this.arrowPerp = new VectorArrow(COLOR.perpV);
    this.triangle = new GuideLine(0x64748b, 0.5);
    this.forceArrows = new THREE.Group();
    this.forceArrows.add(this.arrowForce.object, this.arrowTensionA.object, this.arrowTensionB.object);
    this.velocityArrows = new THREE.Group();
    this.velocityArrows.add(this.arrowBoat.object, this.arrowRope.object, this.arrowPerp.object);

    this.root.add(
      this.track, this.blockA, this.blockB, this.rope.object,
      this.forceArrows,
      this.trail.object,
      this.water, this.shore, this.boat, this.ropeB.object, this.horizontalRef.object,
      this.velocityArrows, this.triangle.object,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-11, -7, -3),
      new THREE.Vector3(11, 7, 3),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const theta = angleRad(this.parameters.angle);
    this.theta = theta;
    this.ropeB.set(4.3, 0.05, 0, 4.3 + 3.2 * Math.cos(theta), 0.05 + 3.2 * Math.sin(theta), 0);
    this.horizontalRef.set(3.2, -0.5, 0, 6.2, -0.5, 0);
    this.trail.reset();
    this.#applyView();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(MAX_TIME, this.time + Math.max(0, dt));
    this.#sync();
    if (this.time >= MAX_TIME - 1e-9) this.status = 'ended';
  }

  #sync() {
    const s = stateAt(this.time, this.parameters);
    // 左：两滑块保持绳长不变，整体位移做限幅映射
    const shift = clamp(s.xA * 0.02, 0, 2.6);
    const ax = -3.4 + shift;
    const bx = -6.2 + shift;
    this.blockA.position.set(ax, 0, 0);
    this.blockB.position.set(bx, 0, 0);
    this.rope.set(bx + 0.36, 0, 0, ax - 0.36, 0, 0);
    this.trail.push({ x: ax, y: 0.32, z: 0 });

    const forceScale = 1.9 / Math.max(this.parameters.force, 30);
    this.arrowForce.set(this.blockA.position, { x: 1, y: 0, z: 0 }, this.parameters.force * forceScale);
    this.arrowTensionA.set(this.blockA.position, { x: -1, y: 0, z: 0 }, s.tension * forceScale);
    this.arrowTensionB.set(this.blockB.position, { x: 1, y: 0, z: 0 }, s.tension * forceScale);

    // 右：速度射影定理的矢量三角形
    const origin = { x: 4.3, y: 0.25, z: 0.02 };
    const cos = Math.cos(this.theta);
    const sin = Math.sin(this.theta);
    const velocityScale = Math.min(0.32, 3.4 / Math.max(s.boatSpeed, 1e-6));
    const boatLen = s.boatSpeed * velocityScale;
    const ropeLen = this.parameters.ropeSpeed * velocityScale;
    const perpLen = s.perpendicular * velocityScale;
    const ropeTip = { x: origin.x + ropeLen * cos, y: origin.y + ropeLen * sin, z: origin.z };
    this.arrowBoat.set(origin, { x: 1, y: 0, z: 0 }, boatLen);
    this.arrowRope.set(origin, { x: cos, y: sin, z: 0 }, ropeLen);
    this.arrowPerp.set(ropeTip, { x: sin, y: -cos, z: 0 }, perpLen);
    this.triangle.set(origin.x + boatLen, origin.y, origin.z, ropeTip.x, ropeTip.y, ropeTip.z);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    this.rope.object.visible = this.view.construction;
    this.ropeB.object.visible = this.view.construction;
    this.horizontalRef.object.visible = this.view.construction;
    this.triangle.object.visible = this.view.construction && this.view.velocityVectors;
    this.trail.object.visible = this.view.trail;
    this.forceArrows.visible = this.view.forceVectors;
    this.velocityArrows.visible = this.view.velocityVectors;
  }

  getState() {
    const s = stateAt(this.time, this.parameters);
    return Object.freeze({
      t: this.time,
      a: s.a,
      tension: s.tension,
      vA: s.vA,
      vB: s.vB,
      xA: s.xA,
      boatSpeed: s.boatSpeed,
      ropeSpeedNow: s.ropeSpeedNow,
      cosAngle: s.cosAngle,
      momentum: s.momentum,
      kinetic: s.kinetic,
      internalRatio: s.internalRatio,
    });
  }
}

import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  ANIM_PERIOD,
  angularFrequency,
  centripetalAcceleration,
  createLorentzState,
  lorentzForce,
  normalizedPosition,
  orbitPeriod,
  orbitRadius,
  stepLorentz,
  trajectorySamples,
} from './physics.js';

/** 轨道半径在场景中的长度 */
const SCENE_RADIUS = 2.15;
const FIELD_GRID = { cols: 13, rows: 9, spanX: 6.4, spanY: 4.4 };

const COLOR = {
  particle: 0xf59e0b,
  trail: 0xf59e0b,
  orbit: 0x94a3b8,
  velocity: 0x15803d,
  force: 0xea580c,
  field: 0x2563eb,
  center: 0xdb3a5c,
};

export default class LorentzCircleModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { fieldMarkers: true, forceVectors: true, trail: true };
  }

  /** 界面速率单位是 10⁶ m/s，物理内核统一用 SI */
  #si() {
    return { ...this.parameters, speed: this.parameters.speed * 1e6 };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // 磁场标记：B 垂直纸面向外，用一圈圈小圆环表示
    const ring = new THREE.TorusGeometry(0.042, 0.011, 6, 14);
    this.fieldMarkers = new THREE.InstancedMesh(
      ring,
      new THREE.MeshBasicMaterial({ color: COLOR.field, transparent: true, opacity: 0.28 }),
      FIELD_GRID.cols * FIELD_GRID.rows,
    );
    this.fieldMarkers.frustumCulled = false;
    const dummy = new THREE.Object3D();
    let index = 0;
    for (let j = 0; j < FIELD_GRID.rows; j++) {
      for (let i = 0; i < FIELD_GRID.cols; i++) {
        dummy.position.set(
          -FIELD_GRID.spanX / 2 + (FIELD_GRID.spanX * i) / (FIELD_GRID.cols - 1),
          -FIELD_GRID.spanY / 2 + (FIELD_GRID.spanY * j) / (FIELD_GRID.rows - 1),
          -0.8,
        );
        dummy.updateMatrix();
        this.fieldMarkers.setMatrixAt(index++, dummy.matrix);
      }
    }
    this.fieldMarkers.instanceMatrix.needsUpdate = true;

    this.particle = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 20, 16),
      new THREE.MeshStandardMaterial({ color: COLOR.particle, roughness: 0.3, emissive: 0x7a4a00, emissiveIntensity: 0.45 }),
    );

    this.orbit = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: 0.22, gapSize: 0.12 }),
    );
    this.orbit.frustumCulled = false;

    this.center = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.center }),
    );

    this.velocityArrow = new VectorArrow(COLOR.velocity);
    this.forceArrow = new VectorArrow(COLOR.force);
    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 900, opacity: 0.55 });

    this.root.add(
      this.fieldMarkers,
      this.orbit,
      this.center,
      this.particle,
      this.velocityArrow.object,
      this.forceArrow.object,
      this.trail.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createLorentzState(this.#si());

    // 轨道圆：以圆心为原点重画，保证任何入射角都居中
    const samples = trajectorySamples(this.state, this.#si(), SCENE_RADIUS, 128);
    const points = samples.map((point) => new THREE.Vector3(point.x, point.y, 0));
    this.resources.release(this.orbit.geometry);
    this.orbit.geometry = new THREE.BufferGeometry().setFromPoints(points);
    this.orbit.computeLineDistances();
    this.resources.track(this.orbit.geometry);

    this.center.position.set(0, 0, 0);
    this.trail.reset();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepLorentz(this.state, this.parameters, dt);
    this.#sync();
  }

  #sync() {
    const point = normalizedPosition(this.state, this.#si(), SCENE_RADIUS);
    // 平移到以圆心为原点，画面稳定不漂移
    const x = point.x - point.centerX;
    const y = point.y - point.centerY;

    this.particle.position.set(x, y, 0);

    this.fieldMarkers.visible = this.view.fieldMarkers;
    this.orbit.visible = this.view.trail;
    this.orbit.position.set(-point.centerX, -point.centerY, 0);

    if (this.view.trail) this.trail.push({ x, y, z: 0 });

    const speed = Math.hypot(point.vx, point.vy) || 1;
    if (this.view.forceVectors) {
      this.velocityArrow.set({ x, y, z: 0 }, { x: point.vx / speed, y: point.vy / speed, z: 0 }, 0.95);
      // 洛伦兹力指向圆心
      const towardCenter = Math.hypot(-x, -y) || 1;
      this.forceArrow.set({ x, y, z: 0 }, { x: -x / towardCenter, y: -y / towardCenter, z: 0 }, 0.85);
    } else {
      this.velocityArrow.hide();
      this.forceArrow.hide();
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const parameters = this.#si();
    const point = normalizedPosition(this.state, parameters, SCENE_RADIUS);
    const radius = orbitRadius(parameters);
    const period = orbitPeriod(parameters);
    const perUnit = radius / SCENE_RADIUS; // 每个场景单位对应的真实长度（m）
    return Object.freeze({
      t: this.time,
      x: (point.x - point.centerX) * perUnit * 1000,
      y: (point.y - point.centerY) * perUnit * 1000,
      radius: radius * 1000,
      period: period * 1e9,
      frequency: 1 / period / 1e6,
      angularVelocity: angularFrequency(parameters) / 1e6,
      speed: parameters.speed / 1e6,
      acceleration: centripetalAcceleration(parameters) / 1e14,
      force: lorentzForce(parameters) * 1e15,
      revolutionTime: ANIM_PERIOD,
    });
  }
}

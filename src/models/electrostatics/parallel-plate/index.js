import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, TrailLine } from '../../../utils/render.js';
import {
  criticalVoltage,
  fieldStrength,
  plateHitX,
  stepDeflection,
  createDeflectionState,
  transverseAcceleration,
  particleOf,
} from './physics.js';

/** 1 mm 对应多少场景单位 */
const UNITS_PER_MM = 0.1;
const PLATE_DEPTH = 2.4;
const PLATE_THICKNESS = 0.12;
const FIELD_COLS = 9;
const FIELD_ROWS = 3;

const COLOR = {
  positivePlate: 0xdb3a5c,
  negativePlate: 0x2563eb,
  field: 0x1d4ed8,
  particle: 0xf59e0b,
  trail: 0xf59e0b,
  gun: 0x64748b,
  impact: 0xef4444,
  axis: 0xcbd5e1,
};

export default class ParallelPlateModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { fieldArrows: true, trail: true };
    this.dummy = new THREE.Object3D();
  }

  /** 把界面单位（mm、×10⁶ m/s）换算成 SI，供物理内核使用 */
  #si() {
    const parameters = this.parameters;
    return {
      particle: parameters.particle,
      voltage: parameters.voltage,
      gap: parameters.gap / 1000,
      length: parameters.length / 1000,
      v0: parameters.v0 * 1e6,
    };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.upperPlate = new THREE.Mesh(
      new THREE.BoxGeometry(1, PLATE_THICKNESS, PLATE_DEPTH),
      new THREE.MeshStandardMaterial({ color: COLOR.positivePlate, roughness: 0.45, metalness: 0.25 }),
    );
    this.lowerPlate = new THREE.Mesh(
      new THREE.BoxGeometry(1, PLATE_THICKNESS, PLATE_DEPTH),
      new THREE.MeshStandardMaterial({ color: COLOR.negativePlate, roughness: 0.45, metalness: 0.25 }),
    );

    // 极板间的匀强电场：一排向下的锥形箭头
    const cone = new THREE.ConeGeometry(1, 1, 6);
    cone.translate(0, 0.5, 0);
    cone.rotateX(Math.PI); // 指向 -y
    this.fieldArrows = new THREE.InstancedMesh(
      cone,
      new THREE.MeshBasicMaterial({ color: COLOR.field, transparent: true, opacity: 0.55 }),
      FIELD_COLS * FIELD_ROWS,
    );
    this.fieldArrows.frustumCulled = false;

    this.particle = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 18, 14),
      new THREE.MeshStandardMaterial({ color: COLOR.particle, roughness: 0.3, emissive: 0x7a4a00, emissiveIntensity: 0.4 }),
    );

    this.gun = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.16, 0.7, 14),
      new THREE.MeshStandardMaterial({ color: COLOR.gun, roughness: 0.6, metalness: 0.4 }),
    );
    this.gun.rotation.z = Math.PI / 2;

    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 500, opacity: 0.75 });
    this.impact = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.03, 8, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.impact }),
    );
    this.impact.visible = false;

    this.centerLine = new GuideLine(COLOR.axis, 0.6);

    this.root.add(
      this.upperPlate,
      this.lowerPlate,
      this.fieldArrows,
      this.particle,
      this.gun,
      this.trail.object,
      this.impact,
      this.centerLine.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createDeflectionState(this.#si());
    this.time = 0;

    const lengthUnits = this.parameters.length * UNITS_PER_MM;
    const gapUnits = this.parameters.gap * UNITS_PER_MM;

    this.upperPlate.scale.x = lengthUnits;
    this.lowerPlate.scale.x = lengthUnits;
    this.upperPlate.position.set(0, gapUnits / 2, 0);
    this.lowerPlate.position.set(0, -gapUnits / 2, 0);

    this.gun.position.set(-lengthUnits / 2 - 0.5, 0, 0);
    this.centerLine.set(-lengthUnits / 2 - 0.5, 0, 0, lengthUnits / 2 + lengthUnits * 0.6, 0, 0);

    this.#layoutField(lengthUnits, gapUnits);
    this.trail.reset();
    this.impact.visible = false;
    this.#sync();
  }

  #layoutField(lengthUnits, gapUnits) {
    const inner = Math.max(0.15, gapUnits - PLATE_THICKNESS * 1.6);
    let index = 0;
    for (let j = 0; j < FIELD_ROWS; j++) {
      for (let i = 0; i < FIELD_COLS; i++) {
        const x = -lengthUnits / 2 + (lengthUnits * (i + 0.5)) / FIELD_COLS;
        const z = -PLATE_DEPTH / 2 + (PLATE_DEPTH * (j + 0.5)) / FIELD_ROWS;
        this.dummy.position.set(x, inner / 2, z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0.045, inner, 0.045);
        this.dummy.updateMatrix();
        this.fieldArrows.setMatrixAt(index++, this.dummy.matrix);
      }
    }
    this.fieldArrows.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepDeflection(this.state, this.#si(), dt);
    this.#sync();
    if (this.state.done) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const lengthUnits = this.parameters.length * UNITS_PER_MM;
    const result = state.result;

    // 场景坐标：极板覆盖 [-L/2, +L/2]，x=0 为入射点
    const x = -lengthUnits / 2 + state.x * 1000 * UNITS_PER_MM;
    const y = state.y * 1000 * UNITS_PER_MM;

    this.particle.position.set(x, y, 0);
    this.trail.push({ x, y, z: 0 });
    this.fieldArrows.visible = this.view.fieldArrows;
    this.trail.object.visible = this.view.trail;

    // 撞板：在极板表面留一个打击环
    if (result.exit === 'hit' && state.progress > 0.02) {
      const halfGap = (this.parameters.gap * UNITS_PER_MM) / 2;
      this.impact.visible = true;
      this.impact.position.set(x, Math.sign(y) * halfGap, 0);
      this.impact.rotation.x = Math.PI / 2;
    } else {
      this.impact.visible = false;
    }

    this.particle.visible = Math.abs(x) < lengthUnits * 1.4;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const parameters = this.#si();
    const result = state.result;
    return Object.freeze({
      t: this.time,
      x: state.x * 1000,
      y: state.y * 1000,
      voltage: parameters.voltage,
      fieldStrength: fieldStrength(parameters) / 1000,
      acceleration: transverseAcceleration(parameters) / 1e12,
      transverseSpeed: state.vy / 1e6,
      speed: Math.hypot(parameters.v0, state.vy) / 1e6,
      exitAngle: result.exitAngle,
      criticalVoltage: criticalVoltage(parameters),
      hitPlate: result.exit === 'hit' ? 1 : 0,
      hitPosition: (plateHitX(parameters) ?? -1) * 1000,
    });
  }
}

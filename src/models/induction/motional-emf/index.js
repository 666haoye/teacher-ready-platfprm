import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import {
  ampereForceAt,
  createRodState,
  currentSign,
  electricPowerAt,
  settleTime,
  stepRod,
  timeConstant,
  terminalSpeed,
} from './physics.js';

/** 1 m 直线位移对应多少场景单位 */
const UNITS_PER_M = 1;
/** 导轨在场景中的最大可用长度 */
const TRACK_SPAN = 8;
const MAX_ROD_X = 3.8;

const COLOR = {
  rail: 0x94a3b8,
  rod: 0xc2410c,
  field: 0x7c3aed,
  current: 0x2563eb,
  ampere: 0xea580c,
  applied: 0x15803d,
  resistor: 0x0f766e,
};

export default class MotionalEmfModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { fieldMarkers: true, forceVectors: true, currentDots: true };
    this.dummy = new THREE.Object3D();
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.railMaterial = new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.5, metalness: 0.5 });
    this.railTop = new THREE.Mesh(new THREE.BoxGeometry(1, 0.09, 0.09), this.railMaterial);
    this.railBottom = new THREE.Mesh(new THREE.BoxGeometry(1, 0.09, 0.09), this.railMaterial);

    // 磁场区域：半透明薄板 + 叉号标记（B 垂直于导轨平面）
    this.fieldSlab = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: COLOR.field, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.fieldSlab.rotation.x = -Math.PI / 2;
    this.fieldSlab.position.y = 0.02;

    this.fieldMarks = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLOR.field, transparent: true, opacity: 0.45 }),
    );

    this.rod = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.16, 1),
      new THREE.MeshStandardMaterial({ color: COLOR.rod, roughness: 0.35, metalness: 0.4 }),
    );

    // 左端电阻
    this.resistor = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.3, 0.5),
      new THREE.MeshStandardMaterial({ color: COLOR.resistor, roughness: 0.55 }),
    );

    this.ampereArrow = new VectorArrow(COLOR.ampere);
    this.appliedArrow = new VectorArrow(COLOR.applied);

    this.currentDots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.065, 10, 8),
      new THREE.MeshBasicMaterial({ color: COLOR.current }),
      24,
    );
    this.currentDots.frustumCulled = false;

    this.root.add(
      this.railTop, this.railBottom, this.fieldSlab, this.fieldMarks, this.rod, this.resistor,
      this.ampereArrow.object, this.appliedArrow.object, this.currentDots,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createRodState();
    this.phase = 0;

    const half = this.parameters.length * 2;
    this.railTop.position.set(0, 0, -half);
    this.railBottom.position.set(0, 0, half);
    this.railTop.scale.x = TRACK_SPAN;
    this.railBottom.scale.x = TRACK_SPAN;

    this.fieldSlab.scale.set(TRACK_SPAN, half * 2 + 0.3, 1);
    this.fieldSlab.position.x = 0;

    this.resistor.position.set(-TRACK_SPAN / 2, 0.05, 0);
    this.resistor.scale.z = half * 2 + 0.4;

    this.#rebuildFieldMarks(half);
    this.#sync();
  }

  #rebuildFieldMarks(half) {
    const positions = [];
    const size = 0.11;
    for (let x = -TRACK_SPAN / 2 + 0.5; x <= TRACK_SPAN / 2 - 0.2; x += 0.62) {
      for (let z = -half + 0.35; z <= half - 0.1; z += 0.62) {
        positions.push(x - size, 0.04, z - size, x + size, 0.04, z + size);
        positions.push(x - size, 0.04, z + size, x + size, 0.04, z - size);
      }
    }
    this.resources.release(this.fieldMarks.geometry);
    this.fieldMarks.geometry = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(positions), 3),
    );
    this.resources.track(this.fieldMarks.geometry);
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepRod(this.state, this.parameters, dt);
    this.phase += dt * (0.4 + Math.abs(this.state.v) * 0.9);
    this.#sync();
    if (this.state.done || this.state.x > MAX_ROD_X) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const half = this.parameters.length * 2;
    const rodX = Math.min(state.x * UNITS_PER_M, MAX_ROD_X) - 1.2;

    this.rod.position.set(rodX, 0.06, 0);
    this.rod.scale.z = half * 2 + 0.2;

    this.fieldMarks.visible = this.view.fieldMarkers;
    this.fieldSlab.visible = this.view.fieldMarkers;

    // 安培力恒与速度反向；外力沿运动方向
    const speed = Math.abs(state.v);
    if (this.view.forceVectors && speed > 0.02) {
      const direction = { x: -currentSign(state.v), y: 0, z: 0 };
      const length = THREE.MathUtils.clamp(ampereForceAt(speed, this.parameters) * 2.2, 0.15, 2.4);
      this.ampereArrow.set({ x: rodX, y: 0.2, z: 0 }, direction, length);
    } else {
      this.ampereArrow.hide();
    }

    if (this.view.forceVectors && this.parameters.appliedForce > 0.01) {
      const length = THREE.MathUtils.clamp(this.parameters.appliedForce * 2.2, 0.15, 2.4);
      this.appliedArrow.set({ x: rodX, y: 0.2, z: half * 0.5 }, { x: 1, y: 0, z: 0 }, length);
    } else {
      this.appliedArrow.hide();
    }

    // 电流小球：上轨向前、下轨向后
    this.currentDots.visible = this.view.currentDots && speed > 0.02;
    if (this.currentDots.visible) {
      const sign = currentSign(state.v);
      const left = -TRACK_SPAN / 2;
      const right = TRACK_SPAN / 2;
      const count = 12;
      for (let i = 0; i < count; i++) {
        const u = ((i / count) * 2 + this.phase * 0.12 * sign) % 1;
        const x = left + (right - left) * ((u + 1) % 1);
        // 上轨
        this.dummy.position.set(x, 0.06, -half);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.currentDots.setMatrixAt(i, this.dummy.matrix);
        // 下轨（反向）
        this.dummy.position.set(right - (x - left), 0.06, half);
        this.dummy.updateMatrix();
        this.currentDots.setMatrixAt(i + count, this.dummy.matrix);
      }
      this.currentDots.instanceMatrix.needsUpdate = true;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const speed = state.v;
    return Object.freeze({
      t: this.time,
      velocity: speed,
      position: state.x,
      emf: this.parameters.field * this.parameters.length * speed,
      current: (this.parameters.field * this.parameters.length * speed) / this.parameters.resistance,
      ampereForce: ampereForceAt(Math.abs(speed), this.parameters),
      electricPower: electricPowerAt(Math.abs(speed), this.parameters),
      mechanicalPower: this.parameters.appliedForce * speed,
      terminalSpeed: terminalSpeed(this.parameters),
      timeConstant: timeConstant(this.parameters),
      settleTime: settleTime(this.parameters),
    });
  }
}

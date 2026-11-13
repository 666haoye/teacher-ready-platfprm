import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  angularSpeed,
  createGeneratorState,
  peakEmf,
  rmsEmf,
  stepGenerator,
} from './physics.js';

const COIL = { width: 1.7, height: 2.2, thickness: 0.055 };
const POLE_X = 2.7;
const FIELD_GRID = { rows: 5, cols: 5 };

const COLOR = {
  north: 0xdb3a5c,
  south: 0x2563eb,
  coil: 0xc2410c,
  coilActive: 0xea580c,
  axis: 0x94a3b8,
  ring: 0xb45309,
  lamp: 0xf59e0b,
  wire: 0x64748b,
};

export default class AcGeneratorModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { fieldArrows: true, currentHighlight: true };
    this.dummy = new THREE.Object3D();
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // 磁极
    this.northPole = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 3.4, 3.4),
      new THREE.MeshStandardMaterial({ color: COLOR.north, roughness: 0.6, metalness: 0.2 }),
    );
    this.southPole = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 3.4, 3.4),
      new THREE.MeshStandardMaterial({ color: COLOR.south, roughness: 0.6, metalness: 0.2 }),
    );
    this.northPole.position.x = -POLE_X;
    this.southPole.position.x = POLE_X;

    // 磁极间的匀强磁场（由 N 指向 S，即 +x）
    const cone = new THREE.ConeGeometry(1, 1, 6);
    cone.translate(0, 0.5, 0);
    cone.rotateZ(-Math.PI / 2);
    this.fieldArrows = new THREE.InstancedMesh(
      cone,
      new THREE.MeshBasicMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.35 }),
      FIELD_GRID.rows * FIELD_GRID.cols,
    );
    this.fieldArrows.frustumCulled = false;
    this.#layoutField();

    // 线圈：绕竖直轴旋转的矩形，两条有效边平行于转轴
    this.coil = new THREE.Group();
    const coilMaterial = new THREE.MeshStandardMaterial({ color: COLOR.coil, roughness: 0.4, metalness: 0.3 });
    const barGeometryY = new THREE.BoxGeometry(COIL.thickness, COIL.height, COIL.thickness);
    const barGeometryZ = new THREE.BoxGeometry(COIL.thickness, COIL.thickness, COIL.width);
    this.coilBars = [];
    for (const sign of [-1, 1]) {
      const vertical = new THREE.Mesh(barGeometryY, coilMaterial.clone());
      vertical.position.set(0, 0, (sign * COIL.width) / 2);
      const top = new THREE.Mesh(barGeometryZ, coilMaterial.clone());
      top.position.set(0, (sign * COIL.height) / 2, 0);
      this.coil.add(vertical, top);
      this.coilBars.push(vertical, top);
    }

    // 转轴 + 集电环
    this.shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, COIL.height + 1.4, 10),
      new THREE.MeshStandardMaterial({ color: COLOR.axis, roughness: 0.5, metalness: 0.6 }),
    );
    this.shaft.position.y = -0.35;
    this.rings = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.17, 0.035, 8, 20),
        new THREE.MeshStandardMaterial({ color: COLOR.ring, roughness: 0.4, metalness: 0.5 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, -COIL.height / 2 - 0.28 - i * 0.18, 0);
      this.rings.add(ring);
    }

    // 外电路：两个电刷 + 一根横线 + 灯泡
    this.wire = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.055, 0.055),
      new THREE.MeshStandardMaterial({ color: COLOR.wire, roughness: 0.5, metalness: 0.4 }),
    );
    this.wire.position.set(0, -COIL.height / 2 - 0.75, 2.1);
    this.lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 18, 14),
      new THREE.MeshStandardMaterial({ color: COLOR.lamp, emissive: COLOR.lamp, emissiveIntensity: 0, roughness: 0.3 }),
    );
    this.lamp.position.set(0, -COIL.height / 2 - 0.75, 2.35);

    this.root.add(
      this.northPole, this.southPole, this.fieldArrows,
      this.coil, this.shaft, this.rings, this.wire, this.lamp,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #layoutField() {
    let index = 0;
    for (let j = 0; j < FIELD_GRID.rows; j++) {
      for (let i = 0; i < FIELD_GRID.cols; i++) {
        const y = -1.4 + (2.8 * j) / (FIELD_GRID.rows - 1);
        const z = -1.4 + (2.8 * i) / (FIELD_GRID.cols - 1);
        this.dummy.position.set(-POLE_X + 0.45, y, z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0.05, 4.6, 0.05);
        this.dummy.updateMatrix();
        this.fieldArrows.setMatrixAt(index++, this.dummy.matrix);
      }
    }
    this.fieldArrows.instanceMatrix.needsUpdate = true;
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createGeneratorState();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepGenerator(this.state, this.parameters, dt);
    this.#sync();
  }

  #sync() {
    const state = this.state;
    const theta = (angularSpeed(this.parameters) * state.t) % (2 * Math.PI);
    this.coil.rotation.y = theta;
    this.fieldArrows.visible = this.view.fieldArrows;

    // 电流方向：正半周一侧亮橙、负半周另一侧，直观体现交变
    const power = Math.abs(state.emf) / Math.max(peakEmf(this.parameters), 1e-9);
    this.coilBars.forEach((bar, index) => {
      const forward = state.emf >= 0 ? index < 2 : index >= 2;
      bar.material.emissive = new THREE.Color(COLOR.coilActive);
      bar.material.emissiveIntensity = this.view.currentHighlight ? forward ? power * 0.9 : 0 : 0;
    });

    this.lamp.material.emissiveIntensity = power * 1.1;
    this.lamp.scale.setScalar(0.9 + power * 0.35);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const peak = peakEmf(this.parameters);
    return Object.freeze({
      t: this.time,
      emf: state.emf,
      current: state.current,
      peakEmf: peak,
      rmsEmf: rmsEmf(this.parameters),
      flux: state.flux,
      angle: state.angle,
      period: 1 / this.parameters.frequency,
      frequency: this.parameters.frequency,
      angularSpeed: angularSpeed(this.parameters),
      power: (state.emf * state.emf) / this.parameters.resistance,
      ratio: peak > 0 ? state.emf / peak : 0,
    });
  }
}

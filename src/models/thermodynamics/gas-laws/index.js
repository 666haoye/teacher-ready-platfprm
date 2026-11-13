import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { PlotPanel } from '../../../utils/render.js';
import { PROCESS_DURATION, createGasState, gasWork, pvCurve, stateAt, stepGas } from './physics.js';

const CYLINDER = { radius: 1.15, maxHeight: 3.6, wall: 0.06 };
const COLOR = {
  glass: 0x94a3b8,
  gasCold: 0x3b82f6,
  gasHot: 0xea580c,
  piston: 0x475569,
  heater: 0xdc2626,
  base: 0x64748b,
};

export default class GasLawsModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { pvPanel: true, heatGlow: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.glass = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius, CYLINDER.radius, CYLINDER.maxHeight, 32, 1, true),
      new THREE.MeshStandardMaterial({
        color: COLOR.glass, roughness: 0.15, metalness: 0.1,
        transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.glass.position.y = CYLINDER.maxHeight / 2;

    // 气体：随体积伸缩的柱体
    this.gas = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius * 0.95, CYLINDER.radius * 0.95, 1, 28),
      new THREE.MeshStandardMaterial({
        color: COLOR.gasCold, transparent: true, opacity: 0.55,
        emissive: COLOR.gasCold, emissiveIntensity: 0.2,
      }),
    );

    this.piston = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius * 0.98, CYLINDER.radius * 0.98, 0.14, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.piston, roughness: 0.45, metalness: 0.5 }),
    );
    this.pistonRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1.1, 12),
      new THREE.MeshStandardMaterial({ color: COLOR.piston, roughness: 0.5, metalness: 0.5 }),
    );

    this.base = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius * 1.16, CYLINDER.radius * 1.24, 0.16, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.base, roughness: 0.7 }),
    );
    this.base.position.y = -0.08;

    this.heater = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius * 1.05, CYLINDER.radius * 1.05, 0.06, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.heater, transparent: true, opacity: 0 }),
    );
    this.heater.position.y = 0.04;

    this.panel = new PlotPanel({ width: 2.3, height: 1.6, curveColor: 0x7c3aed, samples: 90 });
    this.panel.object.position.set(2.55, 2.0, 0);

    this.root.add(this.glass, this.gas, this.piston, this.pistonRod, this.base, this.heater, this.panel.object);
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createGasState(this.parameters);
    this.time = 0;

    // 体积换算：全过程的最大体积落到汽缸高度的 0.9
    const curve = pvCurve(this.parameters);
    this.maxVolume = Math.max(...curve.map((point) => point.volume));
    this.maxPressure = Math.max(...curve.map((point) => point.pressure));
    this.volumePerUnit = (CYLINDER.maxHeight * 0.9) / this.maxVolume;

    this.panel.setCurve(curve.map((point) => ({ u: point.volume / this.maxVolume, v: point.pressure / this.maxPressure })));
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepGas(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.done) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const height = THREE.MathUtils.clamp(state.volume * this.volumePerUnit, 0.25, CYLINDER.maxHeight * 0.94);

    this.gas.scale.y = height;
    this.gas.position.y = height / 2;

    this.piston.position.y = height + 0.07;
    this.pistonRod.position.y = height + 0.07 + 0.55;

    // 温度映射到气体颜色：冷蓝 → 热橙
    const t = THREE.MathUtils.clamp((state.temperature - 220) / 480, 0, 1);
    const color = new THREE.Color(COLOR.gasCold).lerp(new THREE.Color(COLOR.gasHot), t);
    this.gas.material.color.copy(color);
    this.gas.material.emissive.copy(color);
    this.gas.material.emissiveIntensity = 0.12 + t * 0.3;

    this.heater.material.opacity = this.view.heatGlow ? 0.15 + t * 0.5 : 0;

    this.panel.object.visible = this.view.pvPanel;
    this.panel.setMarker(
      THREE.MathUtils.clamp(state.volume / this.maxVolume, 0, 1),
      THREE.MathUtils.clamp(state.pressure / this.maxPressure, 0, 1),
    );
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const initial = stateAt(0, this.parameters);
    return Object.freeze({
      t: this.time,
      progress: state.progress * 100,
      volume: state.volume,
      pressure: state.pressure / 1000,
      temperature: state.temperature,
      pv: (state.pressure * state.volume) / 1000,
      initialPressure: initial.pressure / 1000,
      initialVolume: initial.volume,
      initialTemperature: initial.temperature,
      volumeRatio: state.volume / initial.volume,
      pressureRatio: state.pressure / initial.pressure,
      gasWork: gasWork(state.progress, this.parameters),
      duration: PROCESS_DURATION,
    });
  }
}

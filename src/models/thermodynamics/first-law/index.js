import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine } from '../../../utils/render.js';
import { PROCESS_DURATION, createFirstLawState, stateAt, stepFirstLaw } from './physics.js';

const CYLINDER = { radius: 1.1, height: 3.4 };
const BAR = { width: 0.34, maxHeight: 1.5, gap: 0.52, baseY: 1.9 };

const COLOR = {
  glass: 0x94a3b8,
  gas: 0x0ea5e9,
  piston: 0x475569,
  base: 0x64748b,
  heater: 0xdc2626,
  work: 0x2563eb,
  heat: 0xea580c,
  delta: 0x7c3aed,
  zero: 0xcbd5e1,
};

export default class FirstLawModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { energyBars: true, heatGlow: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.glass = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius, CYLINDER.radius, CYLINDER.height, 32, 1, true),
      new THREE.MeshStandardMaterial({
        color: COLOR.glass, roughness: 0.15, metalness: 0.1,
        transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.glass.position.y = CYLINDER.height / 2;

    this.gas = new THREE.Mesh(
      new THREE.CylinderGeometry(CYLINDER.radius * 0.95, CYLINDER.radius * 0.95, 1, 28),
      new THREE.MeshStandardMaterial({
        color: COLOR.gas, transparent: true, opacity: 0.5, emissive: COLOR.gas, emissiveIntensity: 0.2,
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
      new THREE.CylinderGeometry(CYLINDER.radius * 1.05, CYLINDER.radius * 1.05, 0.07, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.heater, transparent: true, opacity: 0 }),
    );
    this.heater.position.y = 0.05;

    // 三根能量条：W / Q / ΔU
    this.bars = new THREE.Group();
    this.barMeshes = {};
    const entries = [
      ['work', COLOR.work],
      ['heat', COLOR.heat],
      ['deltaU', COLOR.delta],
    ];
    entries.forEach(([key, color], index) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(BAR.width, 1, BAR.width),
        new THREE.MeshStandardMaterial({ color, roughness: 0.45, emissive: color, emissiveIntensity: 0.15 }),
      );
      mesh.position.set(index * BAR.gap, BAR.baseY, 0);
      this.barMeshes[key] = mesh;
      this.bars.add(mesh);
    });
    this.zeroLine = new GuideLine(COLOR.zero, 0.9);
    this.zeroLine.set(-BAR.width, BAR.baseY, 0, BAR.gap * 2 + BAR.width, BAR.baseY, 0);

    this.barsGroup = new THREE.Group();
    this.barsGroup.position.x = 2.5;
    this.barsGroup.add(this.bars, this.zeroLine.object);

    this.root.add(this.glass, this.gas, this.piston, this.pistonRod, this.base, this.heater, this.barsGroup);
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createFirstLawState(this.parameters);
    this.time = 0;

    const initial = stateAt(0, this.parameters);
    this.initialVolume = initial.volume;
    this.maxDeviation = Math.max(Math.abs(this.parameters.work), Math.abs(this.parameters.heat), 1e-6);
    // 体积变化折算成场景高度：允许的体积变化占汽缸高度的 40%
    this.volumePerUnit = (CYLINDER.height * 0.4) / Math.max(this.initialVolume * 0.6, 0.5);
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepFirstLaw(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.progress >= 1) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const height = THREE.MathUtils.clamp(
      this.initialVolume * this.volumePerUnit + (state.volume - this.initialVolume) * this.volumePerUnit,
      0.4,
      CYLINDER.height * 0.94,
    );

    this.gas.scale.y = height;
    this.gas.position.y = height / 2;
    this.piston.position.y = height + 0.07;
    this.pistonRod.position.y = height + 0.07 + 0.55;

    // 颜色随温度：冷蓝 → 热橙
    const t = THREE.MathUtils.clamp((state.temperature - 200) / 600, 0, 1);
    this.gas.material.emissiveIntensity = 0.12 + t * 0.35;

    this.heater.material.opacity = this.view.heatGlow ? THREE.MathUtils.clamp(Math.abs(state.heat) / this.maxDeviation, 0, 1) * 0.75 : 0;

    this.barsGroup.visible = this.view.energyBars;
    const scale = BAR.maxHeight / this.maxDeviation;
    for (const [key, value] of [['work', state.work], ['heat', state.heat], ['deltaU', state.deltaU]]) {
      const mesh = this.barMeshes[key];
      const h = Math.max(Math.abs(value) * scale, 0.001);
      mesh.scale.y = h;
      mesh.position.y = BAR.baseY + (Math.sign(value) * h) / 2;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    return Object.freeze({
      t: this.time,
      progress: state.progress * 100,
      heat: state.heat,
      work: state.work,
      deltaU: state.deltaU,
      internalEnergy: state.internalEnergy,
      temperature: state.temperature,
      temperatureChange: state.temperature - this.parameters.startTemperature,
      volume: state.volume,
      pressure: state.pressure / 1000,
      duration: PROCESS_DURATION,
      balance: state.deltaU - (state.work + state.heat),
    });
  }
}

import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { PlotPanel } from '../../../utils/render.js';
import {
  SWEEP_MIN,
  characteristicCurves,
  currentAt,
  efficiencyAt,
  internalPowerAt,
  maxOutputPower,
  outputPowerAt,
  shortCircuitCurrent,
  stepCircuit,
  terminalVoltageAt,
  totalPowerAt,
} from './physics.js';

const LEFT = -4.2;
const RIGHT = 0.9;
const TOP = 1.5;
const BOTTOM = -1.5;
const WIRE = 0.075;
/** 回路周长 */
const PERIMETER = 2 * (RIGHT - LEFT) + 2 * (TOP - BOTTOM);

const COLOR = {
  wire: 0x64748b,
  battery: 0x0f766e,
  resistor: 0xc2410c,
  electron: 0x2563eb,
  wiper: 0x7c3aed,
};

export default class ClosedCircuitModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { currentFlow: true, curves: true };
    this.dots = 26;
    this.phase = 0;
    this.dummy = new THREE.Object3D();
  }

  /** 用单位立方体表示一段导线 */
  #segment(x1, y1, x2, y2, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    mesh.scale.set(Math.max(Math.abs(x2 - x1), WIRE), Math.max(Math.abs(y2 - y1), WIRE), WIRE);
    mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
    this.root.add(mesh);
    return mesh;
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    const wireMaterial = new THREE.MeshStandardMaterial({ color: COLOR.wire, roughness: 0.55, metalness: 0.4 });

    // 电源位于左边中部，其余部分用导线连通
    this.#segment(LEFT, 0.62, LEFT, TOP, wireMaterial);
    this.#segment(LEFT, -0.53, LEFT, BOTTOM, wireMaterial);
    this.#segment(LEFT, TOP, -2.1, TOP, wireMaterial);
    this.#segment(-0.4, TOP, RIGHT, TOP, wireMaterial);
    this.#segment(RIGHT, TOP, RIGHT, BOTTOM, wireMaterial);
    this.#segment(RIGHT, BOTTOM, LEFT, BOTTOM, wireMaterial);

    // 电源：长板为正极、短板为负极
    this.batteryLong = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.78, 0.26),
      new THREE.MeshStandardMaterial({ color: COLOR.battery, roughness: 0.45, metalness: 0.3, emissive: COLOR.battery, emissiveIntensity: 0 }),
    );
    this.batteryShort = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.46, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
    );
    this.batteryLong.position.set(LEFT, 0.21, 0);
    this.batteryShort.position.set(LEFT, -0.3, 0);

    // 滑动变阻器
    this.resistor = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: COLOR.resistor, roughness: 0.5 }),
    );
    this.resistor.position.set(-1.25, TOP, 0);
    this.wiper = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.22, 4),
      new THREE.MeshStandardMaterial({ color: COLOR.wiper, roughness: 0.4 }),
    );
    this.wiper.rotation.z = Math.PI;
    this.wiper.position.set(-1.9, TOP + 0.3, 0);

    // 电流方向指示
    this.flow = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      new THREE.MeshBasicMaterial({ color: COLOR.electron }),
      this.dots,
    );
    this.flow.frustumCulled = false;

    // 两个曲线面板：路端电压–外阻、输出功率–外阻
    this.voltagePanel = new PlotPanel({ width: 1.8, height: 1.0, curveColor: 0x0f766e, samples: 90 });
    this.powerPanel = new PlotPanel({ width: 1.8, height: 1.0, curveColor: 0xc2410c, samples: 90 });
    this.voltagePanel.object.position.set(3.2, 1.05, 0);
    this.powerPanel.object.position.set(3.2, -0.65, 0);

    this.root.add(
      this.batteryLong, this.batteryShort, this.resistor, this.wiper, this.flow,
      this.voltagePanel.object, this.powerPanel.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = { t: 0, progress: 0, externalResistance: SWEEP_MIN, done: false };
    this.phase = 0;

    // 曲线只与电动势、内阻、外阻范围有关，重建参数时才重算
    this.curves = characteristicCurves(this.parameters);
    const maxR = this.parameters.maxResistance;
    this.voltagePanel.setCurve(this.curves.voltage.map((point) => ({ u: point.r / maxR, v: point.u })));
    this.powerPanel.setCurve(this.curves.power.map((point) => ({ u: point.r / maxR, v: point.p })));
    this.#sync();
  }

  /** 回路周长路径上的点（顺时针：上边 → 右边 → 下边 → 左边） */
  #pathPoint(distance) {
    const width = RIGHT - LEFT;
    const height = TOP - BOTTOM;
    let d = ((distance % PERIMETER) + PERIMETER) % PERIMETER;
    if (d < width) return { x: LEFT + d, y: TOP };
    d -= width;
    if (d < height) return { x: RIGHT, y: TOP - d };
    d -= height;
    if (d < width) return { x: RIGHT - d, y: BOTTOM };
    d -= width;
    return { x: LEFT, y: BOTTOM + d };
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    const before = this.state.externalResistance;
    stepCircuit(this.state, this.parameters, dt);
    const current = currentAt({ ...this.parameters, externalResistance: this.state.externalResistance });
    this.phase += dt * (0.5 + current * 1.6);
    if (this.state.done && Math.abs(this.state.externalResistance - before) < 1e-9) this.status = 'ended';
    this.#sync();
  }

  #sync() {
    const externalResistance = this.state.externalResistance;
    const parameters = { ...this.parameters, externalResistance };
    const current = currentAt(parameters);
    const maxR = this.parameters.maxResistance;
    const u = (externalResistance - SWEEP_MIN) / (maxR - SWEEP_MIN);

    this.voltagePanel.setMarker(u, terminalVoltageAt(parameters) / this.parameters.emf);
    this.powerPanel.setMarker(u, outputPowerAt(parameters) / maxOutputPower(this.parameters));
    this.voltagePanel.object.visible = this.view.curves;
    this.powerPanel.object.visible = this.view.curves;

    // 滑片位置随外阻移动
    this.wiper.position.x = -2.0 + u * 1.55;

    // 电流小球：电流越大跑得越快、球越大
    this.flow.visible = this.view.currentFlow;
    if (this.view.currentFlow) {
      const scale = THREE.MathUtils.clamp(0.45 + current * 0.16, 0.45, 1.3);
      for (let i = 0; i < this.dots; i++) {
        const point = this.#pathPoint((i / this.dots) * PERIMETER + this.phase * 0.6);
        this.dummy.position.set(point.x, point.y, 0);
        this.dummy.scale.setScalar(scale);
        this.dummy.updateMatrix();
        this.flow.setMatrixAt(i, this.dummy.matrix);
      }
      this.flow.instanceMatrix.needsUpdate = true;
    }

    this.batteryLong.material.emissiveIntensity = THREE.MathUtils.clamp(current / 12, 0, 0.45);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const externalResistance = this.state.externalResistance;
    const parameters = { ...this.parameters, externalResistance };
    return Object.freeze({
      t: this.time,
      resistance: externalResistance,
      current: currentAt(parameters),
      terminalVoltage: terminalVoltageAt(parameters),
      outputPower: outputPowerAt(parameters),
      internalPower: internalPowerAt(parameters),
      totalPower: totalPowerAt(parameters),
      efficiency: efficiencyAt(parameters) * 100,
      voltageDrop: currentAt(parameters) * this.parameters.internalResistance,
      shortCircuitCurrent: shortCircuitCurrent(this.parameters),
      maxOutputPower: maxOutputPower(this.parameters),
      matchedResistance: this.parameters.internalResistance,
    });
  }
}

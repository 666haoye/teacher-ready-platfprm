import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { PlotPanel } from '../../../utils/render.js';
import {
  SLOW_FACTOR,
  boxSide,
  createKineticState,
  distributionCurve,
  idealPressure,
  meanKineticEnergy,
  meanSpeed,
  mostProbableSpeed,
  numberDensity,
  pressureRatio,
  rmsSpeed,
  stepKinetic,
} from './physics.js';

/** 容器在场景中的边长 */
const BOX = 3.6;
const MAX_PARTICLES = 320;

const COLOR = {
  box: 0x94a3b8,
  molecule: 0x0f766e,
  wall: 0xe2e8f0,
};

export default class KineticTheoryModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { distribution: true, boxWalls: true };
    this.dummy = new THREE.Object3D();
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // 立方容器：线框 + 半透明面
    this.box = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(BOX, BOX, BOX)),
      new THREE.LineBasicMaterial({ color: 0x64748b }),
    );
    this.box.position.y = BOX / 2;

    this.walls = new THREE.Mesh(
      new THREE.BoxGeometry(BOX, BOX, BOX),
      new THREE.MeshStandardMaterial({
        color: COLOR.wall, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.walls.position.y = BOX / 2;

    this.molecules = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshStandardMaterial({ color: COLOR.molecule, roughness: 0.35, emissive: COLOR.molecule, emissiveIntensity: 0.25 }),
      MAX_PARTICLES,
    );
    this.molecules.frustumCulled = false;

    this.panel = new PlotPanel({ width: 2.1, height: 1.4, curveColor: 0x0f766e, markerColor: 0xdb3a5c, samples: 72 });
    this.panel.object.position.set(2.9, 2.4, 0);

    this.root.add(this.box, this.walls, this.molecules, this.panel.object);
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createKineticState(this.parameters);
    this.time = 0;

    this.molecules.count = this.parameters.particleCount;
    const radius = THREE.MathUtils.clamp(0.12 - this.parameters.particleCount * 0.00022, 0.05, 0.12);
    this.moleculeRadius = radius;

    this.distribution = distributionCurve(this.parameters.temperature, this.parameters.molarMass / 1000);
    this.panel.setCurve(this.distribution.map((point) => ({ u: point.u, v: point.height })));
    // 当前温度对应的最概然速率在归一化横轴上的位置
    this.panel.setMarker(1 / 2.6, 1);
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    // 物理时间按慢放系数推进，冲量与时间同步累计，压强仍是真实值
    stepKinetic(this.state, this.parameters, dt * SLOW_FACTOR);
    this.#sync();
  }

  #sync() {
    const state = this.state;
    const scale = BOX / state.side;
    const count = this.parameters.particleCount;
    const { positions } = state;

    for (let i = 0; i < count; i++) {
      this.dummy.position.set(
        positions[i * 3] * scale,
        positions[i * 3 + 1] * scale + BOX / 2,
        positions[i * 3 + 2] * scale,
      );
      this.dummy.scale.setScalar(this.moleculeRadius);
      this.dummy.updateMatrix();
      this.molecules.setMatrixAt(i, this.dummy.matrix);
    }
    if (this.molecules.instanceMatrix) this.molecules.instanceMatrix.needsUpdate = true;

    this.box.visible = this.view.boxWalls;
    this.walls.visible = this.view.boxWalls;
    this.panel.object.visible = this.view.distribution;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const parameters = this.parameters;
    const molarMass = parameters.molarMass / 1000;
    return Object.freeze({
      t: this.time,
      temperature: parameters.temperature,
      rmsSpeed: rmsSpeed(parameters.temperature, molarMass),
      meanSpeed: meanSpeed(parameters.temperature, molarMass),
      mostProbable: mostProbableSpeed(parameters.temperature, molarMass),
      meanKinetic: meanKineticEnergy(parameters.temperature) * 1e21,
      pressure: idealPressure(parameters) * 1e17,
      pressureRatio: pressureRatio(this.state, parameters),
      reference: 1,
      numberDensity: numberDensity(parameters) / 1e25,
      boxSide: boxSide(parameters.volume) * 100,
      particles: parameters.particleCount,
    });
  }
}

import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, TrailLine } from '../../../utils/render.js';
import { relativeIntensity, stateAt } from './physics.js';

const BARRIER_HEIGHT = 1.5;
const ANGULAR_RANGE = 80;
const DEG = Math.PI / 180;

export default class WaveDiffractionModel extends BaseModel {
  async init(options) {
    await super.init(options);
    this.view = Object.fromEntries(this.definition.viewOptions.map((item) => [item.key, item.default]));
    const barrierGeometry = new THREE.BoxGeometry(1, BARRIER_HEIGHT, 0.28);
    const barrierMaterial = new THREE.MeshStandardMaterial({ color: 0x64748b });
    this.barriers = [new THREE.Mesh(barrierGeometry, barrierMaterial), new THREE.Mesh(barrierGeometry, barrierMaterial)];
    this.screen = new TrailLine({ color: 0x64748b, maxPoints: 161 });
    this.profile = new TrailLine({ color: 0x2563eb, maxPoints: 161, opacity: 1 });
    this.axis = new GuideLine(0x94a3b8);
    this.probeRay = new GuideLine(0x0f766e, 0.85);
    this.incoming = new THREE.Group();
    this.wavefronts = Array.from({ length: 5 }, () => {
      const front = new GuideLine(0x38bdf8, 0.9);
      front.set(-4.4, 0.13, 0, 4.4, 0.13, 0);
      this.incoming.add(front.object);
      return front.object;
    });
    this.probe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0x0f766e }));
    this.intensityBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, 0.12), new THREE.MeshBasicMaterial({ color: 0x0f766e }));

    this.root.add(...this.barriers, this.screen.object, this.profile.object, this.axis.object,
      this.probeRay.object, this.incoming, this.probe, this.intensityBar);
    this.viewBounds = new THREE.Box3(new THREE.Vector3(-9, -0.5, -6), new THREE.Vector3(9, 3, 9));
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { slitWidth, wavelength, screenDistance, angle } = this.parameters;
    const halfGap = 0.45 * slitWidth;
    const width = 4.8 - halfGap;
    for (let i = 0; i < this.barriers.length; i++) {
      this.barriers[i].scale.x = width;
      this.barriers[i].position.set((i === 0 ? -1 : 1) * (halfGap + width / 2), BARRIER_HEIGHT / 2, 0);
    }

    // 半圆接收阵列用极角均匀采样。平屏上的展宽另由 L 和极小角计算。
    const radius = 4 + Math.sqrt(screenDistance);
    this.screen.reset();
    this.profile.reset();
    for (let degrees = -ANGULAR_RANGE; degrees <= ANGULAR_RANGE; degrees++) {
      const theta = degrees * DEG;
      const x = radius * Math.sin(theta);
      const z = radius * Math.cos(theta);
      this.screen.push({ x, y: 0.15, z });
      this.profile.push({ x, y: 0.15 + 2.4 * relativeIntensity(theta, slitWidth, wavelength), z });
    }
    this.axis.set(0, 0.12, -4.9, 0, 0.12, radius);
    const x = radius * Math.sin(angle * DEG);
    const z = radius * Math.cos(angle * DEG);
    const height = Math.max(0.005, stateAt(0, this.parameters).intensity * 2.4);
    this.probeRay.set(0, 0.13, 0, x, 0.13, z);
    this.probe.position.set(x, 0.15 + height, z);
    this.intensityBar.position.set(x, 0.15 + height / 2, z);
    this.intensityBar.scale.y = height;
    this.#moveWavefronts();
    this.setViewOptions();
  }

  #moveWavefronts() {
    const spacing = Math.min(2, Math.max(0.45, this.parameters.wavelength * 0.55));
    for (let i = 0; i < this.wavefronts.length; i++) {
      const distance = (i * spacing - this.time * 1.4 % spacing + this.wavefronts.length * spacing) % (this.wavefronts.length * spacing);
      this.wavefronts[i].position.z = -0.18 - distance;
      this.wavefronts[i].visible = distance < 5.4;
    }
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(12, this.time + Math.max(0, dt));
    this.#moveWavefronts();
    if (this.time >= 12) this.status = 'ended';
  }

  setViewOptions(options = {}) {
    Object.assign(this.view, options);
    this.incoming.visible = this.view.forceVectors;
    this.probeRay.object.visible = this.view.forceVectors;
    this.profile.object.visible = this.view.trail;
    this.axis.object.visible = this.view.guides;
    this.screen.object.visible = this.view.guides;
    this.probe.visible = this.view.bars;
    this.intensityBar.visible = this.view.bars;
  }

  getState() {
    return Object.freeze({ t: this.time, ...stateAt(this.time, this.parameters) });
  }
}

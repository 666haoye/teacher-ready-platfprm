import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, TrailLine } from '../../../utils/render.js';
import { stateAt } from './physics.js';

const SCREEN_HALF_WIDTH = 10;
const PROFILE_POINTS = 241;
const SCENE_SCALE = 0.68;

export default class WaveInterferenceModel extends BaseModel {
  async init(options) {
    await super.init(options);
    this.view = Object.fromEntries(this.definition.viewOptions.map((item) => [item.key, item.default]));
    const source = new THREE.SphereGeometry(0.21, 20, 12);
    this.sources = [0x0284c7, 0x7c3aed].map((color) =>
      new THREE.Mesh(source, new THREE.MeshBasicMaterial({ color })),
    );
    this.paths = [new GuideLine(0x0284c7, 0.85), new GuideLine(0x7c3aed, 0.85)];
    this.screen = new GuideLine(0x64748b, 0.85);
    this.axis = new GuideLine(0x94a3b8, 0.6);
    this.profile = new TrailLine({ color: 0x2563eb, maxPoints: PROFILE_POINTS, opacity: 1 });
    this.probe = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd97706 }));
    this.intensityBar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1, 0.13), new THREE.MeshBasicMaterial({ color: 0xd97706 }));
    this.root.add(...this.sources, ...this.paths.map((path) => path.object), this.screen.object,
      this.axis.object, this.profile.object, this.probe, this.intensityBar);
    this.viewBounds = new THREE.Box3(new THREE.Vector3(-8, -0.5, -1), new THREE.Vector3(8, 3.2, 13.7));
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { sourceSeparation, screenDistance, probeX } = this.parameters;
    const halfGap = sourceSeparation * SCENE_SCALE / 2;
    const z = screenDistance * SCENE_SCALE;
    const x = probeX * SCENE_SCALE;
    const height = Math.max(0.005, 0.65 * stateAt(0, parameters).intensity);
    for (let i = 0; i < this.sources.length; i++) {
      const sourceX = (i === 0 ? 1 : -1) * halfGap;
      this.sources[i].position.set(sourceX, 0.18, 0);
      this.sources[i].scale.setScalar(1);
      this.paths[i].set(sourceX, 0.18, 0, x, 0.18, z);
    }
    this.axis.set(0, 0.14, 0, 0, 0.14, z);
    this.screen.set(-SCREEN_HALF_WIDTH * SCENE_SCALE, 0.18, z,
      SCREEN_HALF_WIDTH * SCENE_SCALE, 0.18, z);
    this.probe.position.set(x, 0.18 + height, z);
    this.intensityBar.position.set(x, 0.18 + height / 2, z);
    this.intensityBar.scale.y = height;
    this.profile.reset();
    for (let i = 0; i < PROFILE_POINTS; i++) {
      const probeX = SCREEN_HALF_WIDTH * (2 * i / (PROFILE_POINTS - 1) - 1);
      const sample = stateAt(0, { ...parameters, probeX });
      this.profile.push({ x: probeX * SCENE_SCALE, y: 0.18 + 0.65 * sample.intensity, z });
    }
    this.setViewOptions();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(12, this.time + Math.max(0, dt));
    // 两源同相脉动，屏上曲线为时间平均的强度分布。
    const size = 1 + 0.2 * Math.sin(this.time * 2 * Math.PI);
    for (const source of this.sources) source.scale.setScalar(size);
    if (this.time >= 12) this.status = 'ended';
  }

  setViewOptions(options = {}) {
    Object.assign(this.view, options);
    for (const path of this.paths) path.object.visible = this.view.forceVectors;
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

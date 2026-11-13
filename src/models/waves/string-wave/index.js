import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { TrailLine } from '../../../utils/render.js';
import {
  crestPosition,
  createStringState,
  displacementAt,
  particleVelocityAt,
  stepString,
  wavelengthOf,
  waveSpeed,
} from './physics.js';

const STRING_SEGMENTS = 140;
const PARTICLE_COUNT = 14;
const PROBE_INDEX = 7;
const SCENE_HALF = 4.2;          // 绳长在世界坐标中的半长

const COLOR = {
  string: 0x1d4ed8,
  particle: 0x2563eb,
  probe: 0xdb3a5c,
  post: 0x94a3b8,
  crest: 0x7c3aed,
  ruler: 0xcbd5e1,
};

export default class StringWaveModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.view = { particles: true, waveFront: true, probeTrail: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 绳（两端固定于立柱） ——
    this.stringPositions = new Float32Array((STRING_SEGMENTS + 1) * 3);
    this.string = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.stringPositions, 3)),
      new THREE.LineBasicMaterial({ color: COLOR.string }),
    );
    this.string.frustumCulled = false;

    // —— 质点标记（x 固定，只上下振动） ——
    this.particles = Array.from({ length: PARTICLE_COUNT }, (_, index) => {
      const isProbe = index === PROBE_INDEX;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(isProbe ? 0.075 : 0.055, 14, 12),
        new THREE.MeshBasicMaterial({ color: isProbe ? COLOR.probe : COLOR.particle }),
      );
      return { mesh, isProbe, index };
    });
    this.probeTrail = new TrailLine({ color: COLOR.probe, maxPoints: 900, opacity: 0.75 });

    // —— 波峰标记 + 相邻波峰间距虚线（直观显示 λ） ——
    this.crestMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.2, 12),
      new THREE.MeshBasicMaterial({ color: COLOR.crest }),
    );
    this.crestMarker.rotation.z = -Math.PI / 2;
    this.wavelengthLines = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)),
      new THREE.LineDashedMaterial({ color: COLOR.crest, dashSize: 0.12, gapSize: 0.08 }),
    );
    this.wavelengthLines.frustumCulled = false;

    // —— 立柱与刻度尺 ——
    this.posts = new THREE.Group();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.7, 0.09),
        new THREE.MeshStandardMaterial({ color: COLOR.post, roughness: 0.85 }),
      );
      post.position.set(side * SCENE_HALF, -0.35, 0);
      this.posts.add(post);
    }

    this.root.add(
      this.string,
      this.probeTrail.object,
      this.crestMarker,
      this.wavelengthLines,
      this.posts,
      ...this.particles.map((item) => item.mesh),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createStringState();
    this.time = 0;
    this.scale = (SCENE_HALF * 2) / Math.max(this.parameters.stringLength, 0.5);
    this.probeTrail.reset();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepString(this.state, this.parameters, dt);
    this.#sync();
  }

  #sync() {
    const params = this.parameters;
    const t = this.state.t;
    const half = SCENE_HALF;
    const metersToUnits = this.scale;

    // 绳上各点位移（世界单位）
    for (let i = 0; i <= STRING_SEGMENTS; i++) {
      const xMeters = (-params.stringLength / 2) + (params.stringLength * i) / STRING_SEGMENTS;
      const y = displacementAt(xMeters, t, params) * metersToUnits;
      this.stringPositions[i * 3] = xMeters * metersToUnits;
      this.stringPositions[i * 3 + 1] = y;
      this.stringPositions[i * 3 + 2] = 0;
    }
    this.string.geometry.attributes.position.needsUpdate = true;

    // 质点：x 固定，只上下振动
    for (const item of this.particles) {
      const xMeters = (-params.stringLength / 2) + (params.stringLength * item.index) / (PARTICLE_COUNT - 1);
      const y = displacementAt(xMeters, t, params) * metersToUnits;
      item.mesh.position.set(xMeters * metersToUnits, y, 0);
      item.mesh.visible = this.view.particles;
    }

    // 探点轨迹（竖直方向的往返直线）
    const probeXMeters = (-params.stringLength / 2) + (params.stringLength * PROBE_INDEX) / (PARTICLE_COUNT - 1);
    const probeY = displacementAt(probeXMeters, t, params) * metersToUnits;
    if (this.view.probeTrail) {
      this.probeTrail.push({ x: probeXMeters * metersToUnits, y: probeY, z: 0 });
    }
    this.probeTrail.object.visible = this.view.probeTrail;

    // 波峰位置与波长标记
    const lambda = wavelengthOf(params);
    const crest = crestPosition(t, params);
    const crestX = (crest - params.stringLength / 2) * metersToUnits;
    this.crestMarker.position.set(crestX, 0.34, 0);
    this.crestMarker.visible = this.view.waveFront;
    const linePositions = this.wavelengthLines.geometry.attributes.position.array;
    const marks = [crest, crest + lambda, crest - lambda].map((value) => (value - params.stringLength / 2) * metersToUnits);
    for (let i = 0; i < 3; i++) {
      const x = Math.max(-half, Math.min(half, marks[i]));
      linePositions[i * 4] = x;
      linePositions[i * 4 + 1] = 0.42;
      linePositions[i * 4 + 2] = 0;
      linePositions[i * 4 + 3] = x;
    }
    // 每条虚线两个端点（y = 0.42 与 0.62）
    for (let i = 0; i < 3; i++) {
      linePositions[i * 4 + 1] = 0.42;
      linePositions[i * 4 + 3] = 0.62;
    }
    this.wavelengthLines.geometry.attributes.position.needsUpdate = true;
    this.wavelengthLines.computeLineDistances();
    this.wavelengthLines.visible = this.view.waveFront;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const params = this.parameters;
    const probeXMeters = (-params.stringLength / 2) + (params.stringLength * PROBE_INDEX) / (PARTICLE_COUNT - 1);
    return Object.freeze({
      t: this.time,
      wavelength: wavelengthOf(params),
      waveSpeed: waveSpeed(params),
      frequency: params.frequency,
      period: 1 / params.frequency,
      probeY: displacementAt(probeXMeters, this.state.t, params),
      probeV: particleVelocityAt(probeXMeters, this.state.t, params),
      crestX: crestPosition(this.state.t, params),
    });
  }
}

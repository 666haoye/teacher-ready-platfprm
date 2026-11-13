import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  HALF_SPAN,
  OBSERVER_A,
  OBSERVER_B,
  createDopplerState,
  machNumber,
  observedWavelength,
  observerFrequencies,
  stepDoppler,
} from './physics.js';

const SCENE_SCALE = 0.4;          // 米 → 世界单位
const WAVE_POOL = 26;
const WAVE_SEGMENTS = 48;
const SOURCE_LENGTH = 1.1;

const COLOR = {
  ground: 0xe9eef4,
  wave: 0x2563eb,
  waveBack: 0x60a5fa,
  source: 0xdc2626,
  observer: 0x0f766e,
  bar: 0x0f766e,
  barRef: 0xdb3a5c,
  label: 0x475569,
};

export default class DopplerModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.view = { wavefronts: true, observers: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10),
      new THREE.MeshStandardMaterial({ color: COLOR.ground, roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;

    // —— 波源（匀速前进的鸣笛小车） ——
    this.source = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(SOURCE_LENGTH, 0.42, 0.5),
      new THREE.MeshStandardMaterial({ color: COLOR.source, roughness: 0.45 }),
    );
    body.position.y = 0.21;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.32, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.35 }),
    );
    cabin.position.set(0.1, 0.55, 0);
    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.26, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 }),
    );
    horn.rotation.z = -Math.PI / 2;
    horn.position.set(SOURCE_LENGTH / 2 + 0.1, 0.3, 0);
    this.source.add(body, cabin, horn);

    // —— 波前圆环池 ——
    this.waves = Array.from({ length: WAVE_POOL }, () => {
      const positions = new Float32Array((WAVE_SEGMENTS + 1) * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const line = new THREE.LineLoop(
        geometry,
        new THREE.LineBasicMaterial({ color: COLOR.wave, transparent: true, opacity: 0.5 }),
      );
      line.frustumCulled = false;
      line.visible = false;
      return { line, positions, alive: false, x: 0, tEmit: 0 };
    });
    this.waveCursor = 0;
    this.renderedCount = 0;

    // —— 观察者（各带一根接收频率指示条） ——
    this.observers = [
      { key: 'ahead', x: OBSERVER_A, label: '前方观察者' },
      { key: 'behind', x: OBSERVER_B, label: '后方观察者' },
    ].map((config) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.13, 0.34, 4, 12),
        new THREE.MeshStandardMaterial({ color: COLOR.observer, roughness: 0.6 }),
      );
      body.position.y = 0.34;
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.55 }),
      );
      head.position.y = 0.68;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 1, 0.12),
        new THREE.MeshStandardMaterial({ color: COLOR.bar, roughness: 0.5 }),
      );
      const ref = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-0.14, 0, 0),
          new THREE.Vector3(0.26, 0, 0),
        ]),
        new THREE.LineDashedMaterial({ color: COLOR.barRef, dashSize: 0.07, gapSize: 0.05 }),
      );
      ref.computeLineDistances();
      group.add(body, head, bar, ref);
      group.position.set(config.x * SCENE_SCALE, 0, 0.9);
      return { ...config, group, bar, ref, body, head };
    });

    this.root.add(
      this.ground,
      this.source,
      ...this.waves.map((wave) => wave.line),
      ...this.observers.map((observer) => observer.group),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createDopplerState();
    this.time = 0;
    this.renderedCount = 0;
    for (const wave of this.waves) {
      wave.alive = false;
      wave.line.visible = false;
    }
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepDoppler(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.finished) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const params = this.parameters;
    const { waveSpeed } = params;

    this.source.position.set(state.sourceX * SCENE_SCALE, 0, 0);

    // 新发射的波前：从池中取一个槽位（中心固定为发射点，半径随时间增长）
    while (this.renderedCount < state.emitCount && state.lastEmit) {
      const slot = this.waves[this.waveCursor];
      this.waveCursor = (this.waveCursor + 1) % WAVE_POOL;
      slot.alive = true;
      slot.x = state.lastEmit.x;
      slot.tEmit = state.lastEmit.t;
      this.renderedCount += 1;
    }

    const maxAge = ((HALF_SPAN + 3) * SCENE_SCALE) / Math.max(waveSpeed * SCENE_SCALE, 1e-6);
    for (const wave of this.waves) {
      if (!wave.alive) continue;
      const radius = (state.t - wave.tEmit) * waveSpeed * SCENE_SCALE;
      if (radius > (HALF_SPAN + 3) * SCENE_SCALE) {
        wave.alive = false;
        wave.line.visible = false;
        continue;
      }
      // 年龄越大颜色越淡：新波前醒目，旧波前退后
      const age = Math.min((state.t - wave.tEmit) / maxAge, 1);
      wave.line.material.color.setHSL(0.58, 0.72, 0.62 - 0.26 * age);
      wave.line.material.opacity = 0.62 - 0.24 * age;
      for (let i = 0; i <= WAVE_SEGMENTS; i++) {
        const angle = (i / WAVE_SEGMENTS) * Math.PI * 2;
        wave.positions[i * 3] = wave.x * SCENE_SCALE + Math.cos(angle) * radius;
        wave.positions[i * 3 + 1] = 0.32 + Math.sin(angle) * radius;
        wave.positions[i * 3 + 2] = 0;
      }
      wave.line.geometry.attributes.position.needsUpdate = true;
      wave.line.visible = this.view.wavefronts;
    }

    // 观察者频率指示条：高度 ∝ 接收频率，参考线为发射频率
    const frequencies = observerFrequencies(state, params);
    const reference = params.emitFrequency;
    const maxScale = Math.max(frequencies.ahead, frequencies.behind, reference) * 1.15;
    for (const observer of this.observers) {
      const value = observer.key === 'ahead' ? frequencies.ahead : frequencies.behind;
      const height = (value / maxScale) * 1.5;
      observer.bar.scale.y = Math.max(height, 0.001);
      observer.bar.position.set(observer.x * SCENE_SCALE + 0.5, height / 2, 0.9);
      observer.ref.position.set(observer.x * SCENE_SCALE + 0.5, (reference / maxScale) * 1.5, 0.9);
      observer.group.visible = this.view.observers;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const params = this.parameters;
    const frequencies = observerFrequencies(this.state, params);
    return Object.freeze({
      t: this.time,
      sourceX: this.state.sourceX,
      freqAhead: frequencies.ahead,
      freqBehind: frequencies.behind,
      freqEmit: params.emitFrequency,
      wavelengthAhead: observedWavelength({
        emitFrequency: params.emitFrequency,
        waveSpeed: params.waveSpeed,
        sourceSpeed: params.sourceSpeed,
        approaching: true,
      }),
      wavelengthBehind: observedWavelength({
        emitFrequency: params.emitFrequency,
        waveSpeed: params.waveSpeed,
        sourceSpeed: params.sourceSpeed,
        approaching: false,
      }),
      machNumber: machNumber({ sourceSpeed: params.sourceSpeed, waveSpeed: params.waveSpeed }),
      emitCount: this.state.emitCount,
    });
  }
}

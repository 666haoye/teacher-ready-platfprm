import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  amplitudeAt,
  createDampedState,
  decayTime,
  energyAt,
  periodOf,
  positionAt,
  qualityFactor,
  stepDamped,
  velocityAt,
} from './physics.js';

const ROD_LENGTH = 2.4;
const BLOCK = { w: 0.5, h: 0.4, d: 0.5 };
const SPRING_COILS = 16;
const ENVELOPE_SAMPLES = 140;

const COLOR = {
  rod: 0xb6c2ce,
  wall: 0x94a3b8,
  block: 0x7c3aed,
  spring: 0x475569,
  velocity: 0x1db954,
  envelope: 0xdb3a5c,
  bar: 0x0f766e,
  barRef: 0xdb3a5c,
};

const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_X_NEG = { x: -1, y: 0, z: 0 };

export default class DampedOscillatorModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.view = { velocityVectors: true, strobe: true, trail: true, envelope: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 光滑水平杆与固定墙 ——
    this.rod = new THREE.Mesh(
      new THREE.BoxGeometry(ROD_LENGTH, 0.06, 0.22),
      new THREE.MeshStandardMaterial({ color: COLOR.rod, roughness: 0.6, metalness: 0.3 }),
    );
    this.wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.7, 0.4),
      new THREE.MeshStandardMaterial({ color: COLOR.wall, roughness: 0.85 }),
    );
    this.wall.position.x = -ROD_LENGTH / 2 - 0.06;

    // —— 物块 ——
    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.4 }),
    );

    // —— 弹簧（锯齿线） ——
    this.springPositions = new Float32Array((SPRING_COILS * 2 + 2) * 3);
    this.spring = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.springPositions, 3)),
      new THREE.LineBasicMaterial({ color: COLOR.spring }),
    );
    this.spring.frustumCulled = false;

    // —— 振幅包络线（±A(t)，随 reset 重建一次） ——
    this.envelopePos = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: COLOR.envelope, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.85 }),
    );
    this.envelopeNeg = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: COLOR.envelope, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.85 }),
    );
    for (const line of [this.envelopePos, this.envelopeNeg]) line.frustumCulled = false;

    // 包络图的零轴线（与包络同平面，位于振子后方）
    this.envelopeAxis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-ROD_LENGTH / 2, 0, -0.6),
        new THREE.Vector3(ROD_LENGTH / 2, 0, -0.6),
      ]),
      new THREE.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.9 }),
    );
    this.envelopeAxis.frustumCulled = false;

    // —— 振幅指示条 + 初始振幅参考线 ——
    this.bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1, 0.1),
      new THREE.MeshStandardMaterial({ color: COLOR.bar, roughness: 0.5 }),
    );
    this.barRef = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.14, 0, 0),
        new THREE.Vector3(0.28, 0, 0),
      ]),
      new THREE.LineDashedMaterial({ color: COLOR.barRef, dashSize: 0.07, gapSize: 0.05 }),
    );
    this.barRef.computeLineDistances();

    this.arrow = new VectorArrow(COLOR.velocity);
    this.block.add(this.arrow.object);
    this.strobe = new StrobePool({ color: COLOR.block, count: 200, radius: 0.05 });
    this.trail = new TrailLine({ color: COLOR.block, maxPoints: 2600, opacity: 0.5 });

    this.root.add(
      this.rod,
      this.wall,
      this.block,
      this.spring,
      this.envelopePos,
      this.envelopeNeg,
      this.envelopeAxis,
      this.bar,
      this.barRef,
      this.strobe.group,
      this.trail.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createDampedState();
    this.time = 0;

    const { initialAmplitude } = this.parameters;
    this.scale = THREE.MathUtils.clamp(1.5 / Math.max(initialAmplitude, 0.05), 0.5, 1.8);
    this.root.scale.setScalar(this.scale);

    // 包络线：从 t=0 画到振幅衰减到 2% 的时刻
    const span = Math.min(decayTime(this.parameters, 50), 40);
    const points = [];
    for (let i = 0; i <= ENVELOPE_SAMPLES; i++) {
      const t = (span * i) / ENVELOPE_SAMPLES;
      const amplitude = amplitudeAt(t, this.parameters);
      // 时间轴映射到水平方向：总跨度对应杆的全长
      const x = -ROD_LENGTH / 2 + (ROD_LENGTH * t) / span;
      points.push(new THREE.Vector3(x, amplitude, 0));
    }
    this.resources.release(this.envelopePos.geometry);
    this.envelopePos.geometry = new THREE.BufferGeometry().setFromPoints(points);
    this.resources.release(this.envelopeNeg.geometry);
    this.envelopeNeg.geometry = new THREE.BufferGeometry().setFromPoints(
      points.map((p) => new THREE.Vector3(p.x, -p.y, 0)),
    );
    this.resources.track(this.envelopePos.geometry);
    this.resources.track(this.envelopeNeg.geometry);
    for (const line of [this.envelopePos, this.envelopeNeg]) line.position.z = -0.6;

    this.strobe.reset();
    this.trail.reset();
    this.lastStrobe = 0;
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepDamped(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.finished) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const { initialAmplitude } = this.parameters;
    this.block.position.set(state.x, 0, 0);

    // 弹簧：从墙连到物块左侧
    const startX = -ROD_LENGTH / 2;
    const endX = state.x - BLOCK.w / 2;
    const amplitude = Math.min(0.1, Math.max(0.025, (endX - startX) / 30));
    const total = SPRING_COILS * 2 + 2;
    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      const x = startX + (endX - startX) * t;
      const y = (i % 2 === 0 ? amplitude : -amplitude) * (i > 0 && i < total - 1 ? 1 : 0);
      this.springPositions[i * 3] = x;
      this.springPositions[i * 3 + 1] = y;
      this.springPositions[i * 3 + 2] = 0;
    }
    this.spring.geometry.attributes.position.needsUpdate = true;

    if (this.view.velocityVectors && Math.abs(state.v) > 0.01) {
      this.arrow.set({ x: 0, y: 0, z: 0 }, state.v > 0 ? AXIS_X : AXIS_X_NEG, Math.abs(state.v) * 0.35);
    } else {
      this.arrow.hide();
    }

    if (state.t - this.lastStrobe >= 0.06 - 1e-9) {
      this.strobe.push({ x: state.x, y: 0, z: 0 });
      this.lastStrobe = state.t;
    }
    this.trail.push({ x: state.x, y: 0, z: 0 });

    // 振幅指示条：当前 |x| 与初始振幅参考
    const barX = ROD_LENGTH / 2 + 0.55;
    this.bar.scale.y = Math.max(Math.abs(state.x), 0.001);
    this.bar.position.set(barX, Math.abs(state.x) / 2, 0);
    this.barRef.position.set(barX, initialAmplitude, 0);
    this.bar.visible = this.view.envelope;
    this.barRef.visible = this.view.envelope;
    this.envelopePos.visible = this.view.envelope;
    this.envelopeNeg.visible = this.view.envelope;
    this.envelopeAxis.visible = this.view.envelope;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.strobe.group.visible = this.view.strobe;
    this.trail.object.visible = this.view.trail;
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const params = this.parameters;
    return Object.freeze({
      t: this.time,
      x: state.x,
      v: state.v,
      amplitude: state.amplitude,
      envelopePos: amplitudeAt(state.t, params),
      envelopeNeg: -amplitudeAt(state.t, params),
      energy: state.energy,
      initialEnergy: energyAt(0, params),
      period: periodOf(params),
      decayConstant: params.damping / (2 * params.mass),
      qualityFactor: qualityFactor(params),
    });
  }
}

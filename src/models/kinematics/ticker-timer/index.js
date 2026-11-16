import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import { dotPosition, stateAt } from './physics.js';

/** 打点计时器测速与测加速度 · 参数键：frequency, acceleration, initialSpeed, dotCount */
const COLOR = {
  plate: 0xb6c2d0, body: 0x1e9e50, second: 0xf07a24, marker: 0x7c3aed,
  bars: [0x2563eb, 0xdc2626, 0x15803d],
};
const TAPE_START = -7.4;
const TAPE_LENGTH = 14.8;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export default class TickerTimerModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { forceVectors: true, trail: true, guides: true, bars: true };
    this.recorded = 0;
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    this.plate = new THREE.Mesh(new THREE.BoxGeometry(16, 0.12, 3.2), mat(COLOR.plate));
    this.plate.position.y = -2.2;
    this.body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 14), mat(COLOR.body));
    this.second = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.8), mat(COLOR.second));
    this.marker = new THREE.Mesh(
      new THREE.TorusGeometry(0.30, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.marker }),
    );
    this.marker.rotation.x = Math.PI / 2;
    this.marker.position.set(0, 3, 0);
    this.velocity = new VectorArrow(0x2563eb);
    this.guide = new GuideLine(0x94a3b8, 0.5);
    const maxDots = this.definition.parameters.find((parameter) => parameter.key === 'dotCount').max;
    this.trail = new TrailLine({ color: 0x2563eb, maxPoints: maxDots, opacity: 0.35 });
    this.strobe = new StrobePool({ color: 0x2563eb, count: maxDots, radius: 0.085 });
    this.bars = COLOR.bars.map((c, i) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1, 0.52), mat(c));
      bar.position.set(-7.6 + i * 1.1, -1.7, 1.6);
      return bar;
    });

    this.root.add(
      this.plate, this.body, this.second, this.marker, this.guide.object,
      this.velocity.object,
      this.trail.object, this.strobe.group, ...this.bars,
    );
    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-10, -6, -5),
      new THREE.Vector3(10, 6, 5),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.recorded = 0;
    this.trail.reset();
    this.strobe.reset();
    const start = stateAt(0, this.parameters);
    this.duration = (start.totalDots - 1) * start.interval;
    const finalPosition = dotPosition(this.duration, this.parameters);
    this.positionScale = TAPE_LENGTH / Math.max(finalPosition, 0.001);
    this.second.position.set(TAPE_START, -1.65, -0.58);
    this.guide.set(TAPE_START, -1.98, 0, TAPE_START + TAPE_LENGTH, -1.98, 0);
    this.#applyView();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(this.duration, this.time + Math.max(0, dt));
    this.#sync();
    if (this.time >= this.duration) this.status = 'ended';
  }

  #bar(i, value, scale) {
    const h = clamp(Math.abs(Number.isFinite(value) ? value : 0) / Math.max(scale, 1e-6), 0.02, 3.4);
    this.bars[i].scale.y = h;
    this.bars[i].position.y = -2.0 + h / 2;
  }

  #sync() {
    const s = stateAt(this.time, this.parameters);
    const position = TAPE_START + s.dotPosition * this.positionScale;
    this.body.position.set(position, -1.55, 0);
    this.marker.position.set(position, -2.04, 0);
    this.velocity.set(this.body.position, { x: 1, y: 0, z: 0 }, clamp(s.trueSpeed * 0.22, 0, 2.7));
    this.velocity.object.visible = this.view.forceVectors && this.velocity.object.visible;
    this.#bar(0, s.measuredSpeed, 20);
    this.#bar(1, s.measuredAccel, 10);
    this.#bar(2, s.spacing, 2);
    while (this.recorded <= s.dotIndex) {
      const x = TAPE_START + dotPosition(this.recorded * s.interval, this.parameters) * this.positionScale;
      const point = { x, y: -2.03, z: 0 };
      this.strobe.push(point);
      this.trail.push(point);
      this.recorded++;
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    this.trail.object.visible = this.view.trail;
    this.strobe.group.visible = this.view.trail;
    this.guide.object.visible = this.view.guides;
    this.marker.visible = this.view.guides;
    this.bars.forEach((b) => { b.visible = this.view.bars; });
    this.velocity.object.visible = this.view.forceVectors && stateAt(this.time, this.parameters).trueSpeed * 0.22 > 0.003;
  }

  getState() {
    return Object.freeze({ t: this.time, ...stateAt(this.time, this.parameters) });
  }
}

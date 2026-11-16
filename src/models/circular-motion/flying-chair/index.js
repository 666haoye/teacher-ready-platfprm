import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import { stateAt } from './physics.js';

/** 飞椅转盘的绳角与张力 · 参数键：pivotRadius, ropeLength, angularSpeed, mass, gravity */
const COLOR = {
  plate: 0xb6c2d0, body: 0x1e9e50, second: 0xf07a24, marker: 0x7c3aed,
  arrows: [0x2563eb, 0xdc2626, 0x15803d, 0xd97706],
  bars: [0x2563eb, 0xdc2626, 0x15803d],
};
const MAX_TIME = 12;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export default class FlyingChairModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { forceVectors: true, trail: true, guides: true, bars: true };
    this.lastStrobe = 0;
    this.strobeInterval = 0.25;
    this.trailPoint = null;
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
    this.arrows = COLOR.arrows.map((c) => new VectorArrow(c));
    this.forceArrows = new THREE.Group();
    this.forceArrows.add(...this.arrows.map((arrow) => arrow.object));
    this.guide = new GuideLine(0x94a3b8, 0.5);
    this.trail = new TrailLine({ color: 0x2563eb, maxPoints: 600, opacity: 0.6 });
    this.strobe = new StrobePool({ color: 0x2563eb, count: 100, radius: 0.055 });
    this.bars = COLOR.bars.map((c, i) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1, 0.52), mat(c));
      bar.position.set(-7.6 + i * 1.1, -1.7, 1.6);
      return bar;
    });

    this.root.add(
      this.plate, this.body, this.second, this.marker, this.guide.object,
      this.forceArrows,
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
    this.lastStrobe = 0;
    this.trail.reset();
    this.strobe.reset();
    this.#applyView();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(MAX_TIME, this.time + Math.max(0, dt));
    this.#sync();
    if (this.time >= MAX_TIME - 1e-9) this.status = 'ended';
  }

  #arrow(i, pos, dir, len) {
    if (!(len > 1e-4)) {
      this.arrows[i].hide();
      return;
    }
    this.arrows[i].set(pos, dir, clamp(len, 0.05, 3.2));
  }

  #bar(i, value, scale) {
    const h = clamp(Math.abs(Number.isFinite(value) ? value : 0) / Math.max(scale, 1e-6), 0.02, 3.4);
    this.bars[i].scale.y = h;
    this.bars[i].position.y = -2.0 + h / 2;
  }

  #sync() {
    const s = stateAt(this.time, this.parameters);
    const p = this.parameters;
    this.trailPoint = null;
    this.arrows.forEach((a) => a.hide());
    this.#bar(0, 0, 1);
    this.#bar(1, 0, 1);
    this.#bar(2, 0, 1);
    const th = s.thetaDeg * Math.PI / 180;
    const ph = this.time * s.angularSpeed;
    const R = Math.min(4.2, 1.2 + s.radius * 0.9);
    const bx = R * Math.cos(ph), by = 1.6 - s.heightDrop * 0.6, bz = R * Math.sin(ph) * 0.4;
    this.body.position.set(bx, by, bz);
    this.second.position.set(0, 2.2, 0);
    this.guide.set(0, 2.2, 0, bx, by, bz);
    this.marker.position.set(R * Math.cos(ph), -1.9, R * Math.sin(ph) * 0.4);
    this.#arrow(0, this.body.position, { x: -Math.cos(ph) * Math.sin(th), y: Math.cos(th), z: -Math.sin(ph) * Math.sin(th) * 0.4 }, 0.4 + s.tension / 500);
    this.#arrow(1, this.body.position, { x: 0, y: -1, z: 0 }, 0.5);
    this.#arrow(2, this.body.position, { x: -Math.cos(ph), y: 0, z: -Math.sin(ph) * 0.4 }, 0.3 + s.centripetal / 500);
    this.#bar(0, s.thetaDeg, 90);
    this.#bar(1, s.radius, 6);
    this.#bar(2, s.tension, 2000);
    const tp = this.trailPoint ?? this.body.position;
    this.trail.push({ x: tp.x, y: tp.y, z: tp.z });
    if (this.time - this.lastStrobe >= this.strobeInterval) {
      this.strobe.push({ x: tp.x, y: tp.y, z: tp.z });
      this.lastStrobe = this.time;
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
    this.forceArrows.visible = this.view.forceVectors;
  }

  getState() {
    const s = stateAt(this.time, this.parameters);
    return Object.freeze({
      t: this.time,
      thetaDeg: s.thetaDeg,
      radius: s.radius,
      tension: s.tension,
      heightDrop: s.heightDrop,
      centripetal: s.centripetal,
      linearSpeed: s.linearSpeed,
      angularSpeed: s.angularSpeed,
      period: s.period,
      tanTheta: s.tanTheta,
      verticalBalance: s.verticalBalance,
      horizontalBalance: s.horizontalBalance,
    });
  }
}

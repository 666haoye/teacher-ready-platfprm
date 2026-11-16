import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow } from '../../../utils/render.js';
import { computeState, normalizedMode } from './physics.js';

const COLOR = {
  nozzle: 0x64748b,
  jet: 0x38bdf8,
  wall: 0x94a3b8,
  pan: 0x475569,
  pile: 0xf5c26b,
  force: 0xc2410c,
  weight: 0x2563eb,
  support: 0x1e9e50,
  barForce: 0xc2410c,
  barReading: 0x7c3aed,
  barRatio: 0xf07a24,
  guide: 0x64748b,
};
const MAX_TIME = 8;
const DOT_COUNT = 48;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const safe = (v, lo, hi, fb) => clamp(Number.isFinite(v) ? v : fb, lo, hi);

function makeDots(count, color, radius) {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(radius, 10, 8);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
  const items = [];
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    group.add(mesh);
    items.push(mesh);
  }
  return { group, items };
}

function makeBar(color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 1, 0.62),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.9 }),
  );
}

export default class FluidImpactModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { particles: true, forceVectors: true, bars: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.5, 16),
      new THREE.MeshStandardMaterial({ color: COLOR.nozzle, roughness: 0.45 }),
    );
    this.nozzle.rotation.z = Math.PI / 2;
    this.nozzle.position.set(-7.2, 2.4, 0);

    this.wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 6.2, 4.2),
      new THREE.MeshStandardMaterial({ color: COLOR.wall, roughness: 0.85 }),
    );
    this.wall.position.set(4.4, 0.5, 0);

    this.pan = new THREE.Mesh(
      new THREE.BoxGeometry(5.4, 0.28, 4.2),
      new THREE.MeshStandardMaterial({ color: COLOR.pan, roughness: 0.7 }),
    );
    this.pan.position.set(0, -2.5, 0);

    this.pile = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 1, 3.2),
      new THREE.MeshStandardMaterial({ color: COLOR.pile, roughness: 0.95 }),
    );
    this.pile.position.set(0, -2.3, 0);

    this.dots = makeDots(DOT_COUNT, COLOR.jet, 0.13);
    this.impactMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.07, 8, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.force }),
    );
    this.impactMark.rotation.x = Math.PI / 2;

    this.arrowForce = new VectorArrow(COLOR.force);
    this.arrowWeight = new VectorArrow(COLOR.weight);
    this.arrowSupport = new VectorArrow(COLOR.support);

    this.barForce = makeBar(COLOR.barForce);
    this.barReading = makeBar(COLOR.barReading);
    this.barRatio = makeBar(COLOR.barRatio);
    this.barForce.position.set(-8.6, -3, 0);
    this.barReading.position.set(-7.2, -3, 0);
    this.barRatio.position.set(-5.8, -3, 0);

    this.guide = new GuideLine(COLOR.guide, 0.6);
    this.reference = new GuideLine(COLOR.guide, 0.3);

    this.root.add(
      this.nozzle, this.wall, this.pan, this.pile, this.dots.group, this.impactMark,
      this.arrowForce.object, this.arrowWeight.object, this.arrowSupport.object,
      this.barForce, this.barReading, this.barRatio,
      this.guide.object, this.reference.object,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-11, -7, -7),
      new THREE.Vector3(11, 8, 7),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const p = this.parameters;
    this.mode = normalizedMode(p.mode);
    this.density = safe(p.density, 1, 5000, 1000);
    this.area = safe(p.area, 1e-5, 0.1, 0.002);
    this.speed = safe(p.speed, 0.1, 100, 8);
    this.fallHeight = safe(p.fallHeight, 0, 20, 2);
    this.gravity = safe(p.gravity, 0.1, 50, 9.8);

    this.nozzle.position.y = this.mode === 'wall' ? 0.4 : 3.4;
    this.wall.visible = this.mode === 'wall';
    this.pan.visible = this.mode !== 'wall';
    this.pile.visible = this.mode !== 'wall';
    this.impactMark.position.set(this.mode === 'wall' ? 4.1 : 0, this.mode === 'wall' ? 0.4 : -2.2, 0);
    this.impactMark.rotation.x = this.mode === 'wall' ? Math.PI / 2 : 0;

    this.guide.set(this.mode === 'wall' ? -7 : -2.6, -2.7, 0, this.mode === 'wall' ? 4 : 2.6, -2.7, 0);
    this.reference.set(-8.8, -3, 0, -5.2, -3, 0);
    this.#applyView();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(MAX_TIME, this.time + Math.max(0, dt));
    this.#sync();
    if (this.time >= MAX_TIME - 1e-9) this.status = 'ended';
  }

  #sync() {
    const s = computeState(this.time, this.parameters);
    const cycle = clamp(this.speed / 12, 0.15, 1.6);

    for (let i = 0; i < this.dots.items.length; i++) {
      const dot = this.dots.items[i];
      const phase = (this.time * cycle * 0.55 + i / this.dots.items.length) % 1;
      const lateral = Math.sin(i * 2.399) * 0.32;
      if (this.mode === 'wall') {
        dot.position.set(
          clamp(-7 + 11.2 * phase, -8, 8),
          clamp(0.4 - 0.55 * phase * phase + lateral, -3, 4),
          lateral,
        );
      } else {
        dot.position.set(
          lateral * 2.1,
          clamp(3.4 - 5.7 * phase * phase, -2.3, 4),
          lateral,
        );
      }
      dot.visible = phase < 0.97;
    }

    const pileHeight = clamp(s.piledMass / 40, 0.02, 3.2);
    this.pile.scale.y = pileHeight;
    this.pile.position.y = -2.35 + pileHeight / 2;

    if (this.view.bars) {
      const setBar = (bar, value, scale) => {
        const h = Math.max(0.02, clamp(value / scale, 0, 4.2));
        bar.scale.y = h;
        bar.position.y = -3 + h / 2;
      };
      setBar(this.barForce, s.impactForce, 200);
      setBar(this.barReading, s.scaleReading, 600);
      setBar(this.barRatio, s.readingRatio, 6);
    }

    if (this.view.forceVectors) {
      const len = 0.4 + clamp(s.impactForce / 160, 0, 2);
      const origin = this.mode === 'wall'
        ? { x: 4.1, y: 0.4, z: 0 }
        : { x: 0, y: -2.1, z: 0 };
      this.arrowForce.set(origin, this.mode === 'wall' ? { x: 1, y: 0, z: 0 } : { x: 0, y: -1, z: 0 }, len);
      this.arrowWeight.set({ x: 1.6, y: -1.6, z: 0 }, { x: 0, y: -1, z: 0 }, 0.35 + clamp(s.piledMass * this.gravity / 600, 0, 1.6));
      this.arrowSupport.set({ x: 1.6, y: -1.6, z: 0 }, { x: 0, y: 1, z: 0 }, 0.35 + clamp(s.scaleReading / 600, 0, 1.6));
      if (this.mode === 'wall') {
        this.arrowWeight.hide();
        this.arrowSupport.hide();
      }
    } else {
      this.arrowForce.hide();
      this.arrowWeight.hide();
      this.arrowSupport.hide();
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    this.#sync();
  }

  #applyView() {
    this.dots.group.visible = this.view.particles;
    this.arrowForce.object.visible = this.view.forceVectors && this.arrowForce.object.visible;
    if (!this.view.forceVectors) {
      this.arrowForce.hide();
      this.arrowWeight.hide();
      this.arrowSupport.hide();
    }
    this.barForce.visible = this.view.bars;
    this.barReading.visible = this.view.bars;
    this.barRatio.visible = this.view.bars;
    this.guide.object.visible = this.view.guides;
    this.reference.object.visible = this.view.guides;
    this.impactMark.visible = this.view.guides;
  }

  getState() {
    const s = computeState(this.time, this.parameters);
    return Object.freeze({ t: this.time, ...s });
  }
}

import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow } from '../../../utils/render.js';
import { computeState, normalizedMode, externalPressureOf } from './physics.js';

const COLOR = {
  cylinder: 0x93c5fd,
  base: 0x64748b,
  piston: 0x475569,
  liquid: 0xdc2626,
  molecule: 0x1e9e50,
  gasUp: 0xc2410c,
  loadDown: 0x2563eb,
  gravity: 0x7c3aed,
  barPressure: 0xc2410c,
  barVolume: 0x1e9e50,
  barPV: 0xf07a24,
  guide: 0x64748b,
};
const MAX_TIME = 8;
const MOLECULES = 42;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const safe = (v, lo, hi, fb) => clamp(Number.isFinite(v) ? v : fb, lo, hi);

function makeMolecules(count, color) {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(0.085, 8, 6);
  const material = new THREE.MeshBasicMaterial({ color });
  const items = [];
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    items.push(mesh);
  }
  return { group, items };
}

function makeBar(color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1, 0.55),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.9 }),
  );
}

export default class GasColumnPistonModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { molecules: true, forceVectors: true, bars: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.cylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.55, 6, 28, 1, true),
      new THREE.MeshStandardMaterial({
        color: COLOR.cylinder, transparent: true, opacity: 0.22,
        side: THREE.DoubleSide, roughness: 0.3,
      }),
    );
    this.cylinder.position.y = 1;
    this.base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 0.28, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.base, roughness: 0.7 }),
    );
    this.base.position.y = -2.14;
    this.piston = new THREE.Mesh(
      new THREE.CylinderGeometry(1.48, 1.48, 0.26, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.piston, roughness: 0.5 }),
    );
    this.liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(1.46, 1.46, 1, 28),
      new THREE.MeshStandardMaterial({
        color: COLOR.liquid, transparent: true, opacity: 0.55, roughness: 0.35,
      }),
    );
    this.molecules = makeMolecules(MOLECULES, COLOR.molecule);

    this.arrowUp = new VectorArrow(COLOR.gasUp);
    this.arrowDown = new VectorArrow(COLOR.loadDown);
    this.arrowGravity = new VectorArrow(COLOR.gravity);

    this.barPressure = makeBar(COLOR.barPressure);
    this.barVolume = makeBar(COLOR.barVolume);
    this.barPV = makeBar(COLOR.barPV);
    this.barPressure.position.set(4.4, -3, 0);
    this.barVolume.position.set(5.7, -3, 0);
    this.barPV.position.set(7, -3, 0);

    this.guide = new GuideLine(COLOR.guide, 0.7);
    this.reference = new GuideLine(COLOR.guide, 0.3);

    this.root.add(
      this.cylinder, this.base, this.piston, this.liquid, this.molecules.group,
      this.arrowUp.object, this.arrowDown.object, this.arrowGravity.object,
      this.barPressure, this.barVolume, this.barPV,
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
    this.temperature = safe(p.temperature, 1, 5000, 300);
    this.amount = safe(p.amount, 1e-4, 100, 0.5);
    this.pistonMass = safe(p.pistonMass, 0, 100, 2);
    this.pistonArea = safe(p.pistonArea, 1e-4, 1, 0.01);
    this.liquidHeight = safe(p.liquidHeight, 0, 2, 0.2);
    this.atmPressure = safe(p.atmPressure, 1, 1000, 101);
    this.external = externalPressureOf(p) / 1000;

    this.liquid.visible = this.mode === 'liquid';
    this.reference.set(3.9, -3, 0, 7.5, -3, 0);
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
    const height = this.mode === 'inflate' ? 5.4 : clamp(s.gasHeight * 2.2, 0.18, 5.5);
    const pistonY = -2 + height;
    this.piston.position.y = pistonY;

    const liquidH = clamp(this.liquidHeight * 1.5, 0.05, 2.2);
    this.liquid.scale.y = liquidH;
    this.liquid.position.y = pistonY + 0.18 + liquidH / 2;

    const thermal = clamp(Math.sqrt(s.temperature / 300), 0.3, 2.2);
    const usable = Math.max(0.2, height - 0.25);
    for (let i = 0; i < this.molecules.items.length; i++) {
      const dot = this.molecules.items[i];
      const angle = i * 2.399 + this.time * thermal * 0.75;
      const radius = 1.25 * Math.sqrt(((i * 37) % 43) / 43);
      const level = ((i * 17 + Math.floor(this.time * thermal * 22)) % 101) / 101;
      dot.position.set(
        clamp(radius * Math.cos(angle), -1.4, 1.4),
        clamp(-1.85 + level * usable, -1.85, 3.65),
        clamp(radius * Math.sin(angle), -1.4, 1.4),
      );
    }

    this.guide.set(2.1, -2, 0, 2.1, pistonY, 0);

    if (this.view.bars) {
      const setBar = (bar, value, scale) => {
        const h = Math.max(0.02, clamp(value / scale, 0, 4.2));
        bar.scale.y = h;
        bar.position.y = -3 + h / 2;
      };
      setBar(this.barPressure, s.pressure, 300);
      setBar(this.barVolume, s.volume, 0.06);
      setBar(this.barPV, s.pvProduct, 12000);
    }

    if (this.view.forceVectors) {
      const origin = { x: 0, y: pistonY + 0.2, z: 0 };
      const load = 0.45 + clamp(s.externalPressure / 250, 0, 1.4);
      this.arrowUp.set(origin, { x: 0, y: 1, z: 0 }, 0.45 + clamp(s.pressure / 250, 0, 1.4));
      this.arrowDown.set({ x: -0.7, y: pistonY + 0.2, z: 0 }, { x: 0, y: -1, z: 0 }, load);
      this.arrowGravity.set({ x: 0.7, y: pistonY + 0.2, z: 0 }, { x: 0, y: -1, z: 0 }, 0.3 + clamp(this.pistonMass / 20, 0, 1.2));
      if (this.mode !== 'piston') this.arrowGravity.hide();
    } else {
      this.arrowUp.hide();
      this.arrowDown.hide();
      this.arrowGravity.hide();
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    this.#sync();
  }

  #applyView() {
    this.molecules.group.visible = this.view.molecules;
    this.barPressure.visible = this.view.bars;
    this.barVolume.visible = this.view.bars;
    this.barPV.visible = this.view.bars;
    this.guide.object.visible = this.view.guides;
    this.reference.object.visible = this.view.guides;
    if (!this.view.forceVectors) {
      this.arrowUp.hide();
      this.arrowDown.hide();
      this.arrowGravity.hide();
    }
  }

  getState() {
    const s = computeState(this.time, this.parameters);
    return Object.freeze({ t: this.time, ...s });
  }
}

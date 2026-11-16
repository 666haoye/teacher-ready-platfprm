import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine } from '../../../utils/render.js';
import { computeState, normalizedTopic, levelEnergyOf, TOPICS } from './physics.js';

const COLOR = {
  base: 0x475569,
  level: 0x38bdf8,
  levelActive: 0xf59e0b,
  photon: 0xfbbf24,
  electron: 0x22d3ee,
  metal: 0x94a3b8,
  nucleus: 0xf87171,
  nucleusGone: 0x334155,
  product: 0x34d399,
  screen: 0x1e293b,
  fringe: 0xa78bfa,
  mass: 0x7c3aed,
  energy: 0xf07a24,
  barEnergy: 0x2563eb,
  barNuclei: 0x1e9e50,
  barRate: 0xc2410c,
  guide: 0x64748b,
};
const MAX_TIME = 8;
const DECAY_DOTS = 40;
const FLOW_DOTS = 12;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const safe = (v, lo, hi, fb) => clamp(Number.isFinite(v) ? v : fb, lo, hi);

function makeDots(count, color, radius, geometry) {
  const group = new THREE.Group();
  const geom = geometry ?? new THREE.SphereGeometry(radius, 10, 8);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
  const items = [];
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(geom, material);
    group.add(mesh);
    items.push(mesh);
  }
  return { group, items };
}

function makeBar(color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1, 0.5),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.9 }),
  );
}

function makeBox(w, h, d, color, opacity = 1) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({
      color, roughness: 0.6, transparent: opacity < 1, opacity,
    }),
  );
}

export default class ModernPhysicsSixModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { exhibits: true, particleFlow: true, bars: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    const positions = [
      [-6.2, 0, -2.6], [0, 0, -2.6], [6.2, 0, -2.6],
      [-6.2, 0, 2.8], [0, 0, 2.8], [6.2, 0, 2.8],
    ];
    this.stands = positions.map(([x, y, z]) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      const base = makeBox(4.2, 0.16, 2.4, COLOR.base);
      base.position.y = -2.2;
      group.add(base);
      return group;
    });

    // ① 能级跃迁：6 条能级 + 跃迁线 + 光子
    this.levelBars = [];
    for (let n = 1; n <= 6; n++) {
      const bar = makeBox(3.2, 0.16, 0.5, COLOR.level);
      bar.position.set(0, -1.8 + (n - 1) * 0.62, 0);
      this.levelBars.push(bar);
      this.stands[0].add(bar);
    }
    this.transitionLine = new GuideLine(COLOR.levelActive, 0.9);
    this.stands[0].add(this.transitionLine.object);
    this.levelPhoton = makeDots(3, COLOR.photon, 0.14);
    this.stands[0].add(this.levelPhoton.group);

    // ② 光电效应：金属板 + 入射光子 + 逸出电子
    this.metal = makeBox(3.2, 0.35, 1.6, COLOR.metal);
    this.metal.position.y = -1.4;
    this.stands[1].add(this.metal);
    this.photons = makeDots(8, COLOR.photon, 0.12);
    this.electrons = makeDots(6, COLOR.electron, 0.11);
    this.stands[1].add(this.photons.group, this.electrons.group);

    // ③ 半衰期：40 个核，按比例熄灭
    this.decayDots = makeDots(DECAY_DOTS, COLOR.nucleus, 0.16);
    this.stands[2].add(this.decayDots.group);

    // ④ 核反应：两簇核子 + 产物
    this.reactants = makeDots(12, COLOR.nucleus, 0.17);
    this.products = makeDots(8, COLOR.product, 0.17);
    this.stands[3].add(this.reactants.group, this.products.group);

    // ⑤ 波粒二象性：双缝板 + 屏 + 预建条纹
    this.slitA = makeBox(0.3, 2.2, 1.6, COLOR.metal);
    this.slitB = makeBox(0.3, 2.2, 1.6, COLOR.metal);
    this.slitA.position.set(-0.6, 0, 0);
    this.slitB.position.set(0.6, 0, 0);
    this.screen = makeBox(0.2, 2.8, 1.8, COLOR.screen);
    this.screen.position.set(1.7, 0, 0);
    this.stands[4].add(this.slitA, this.slitB, this.screen);
    this.fringes = [];
    for (let i = 0; i < 7; i++) {
      const line = makeBox(0.03, 0.5 + (i % 3) * 0.35, 0.06, COLOR.fringe, 0.85);
      line.position.set(1.82, -1 + i * 0.34, 0.92);
      this.fringes.push(line);
      this.stands[4].add(line);
    }

    // ⑥ 质能方程：两块质量 + 能量条
    this.massA = makeBox(0.8, 0.8, 0.8, COLOR.mass);
    this.massB = makeBox(0.8, 0.8, 0.8, COLOR.mass);
    this.massA.position.set(-1.1, -1.2, 0);
    this.massB.position.set(0.2, -1.2, 0);
    this.energyBar = makeBox(0.7, 1, 0.7, COLOR.energy, 0.85);
    this.energyBar.position.set(1.4, -1.2, 0);
    this.stands[5].add(this.massA, this.massB, this.energyBar);

    this.flow = makeDots(FLOW_DOTS, COLOR.photon, 0.1);
    this.barEnergy = makeBar(COLOR.barEnergy);
    this.barNuclei = makeBar(COLOR.barNuclei);
    this.barRate = makeBar(COLOR.barRate);
    this.barEnergy.position.set(-8.6, -3.6, 0);
    this.barNuclei.position.set(-7.3, -3.6, 0);
    this.barRate.position.set(-6, -3.6, 0);
    this.axis = new GuideLine(COLOR.guide, 0.3);

    this.root.add(
      ...this.stands, this.flow.group,
      this.barEnergy, this.barNuclei, this.barRate, this.axis.object,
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
    this.topic = normalizedTopic(p.topic);
    this.wavelength = safe(p.wavelength, 100, 800, 500);
    this.workFunction = safe(p.workFunction, 0.1, 10, 2.3);
    this.transitionLevel = clamp(Math.round(safe(p.transitionLevel, 2, 6, 3)), 2, 6);
    this.halfLife = safe(p.halfLife, 0.1, 20, 2);
    this.nucleiCount = safe(p.nucleiCount, 1, 1000, 200);

    for (let n = 1; n <= 6; n++) {
      const e = levelEnergyOf(n);
      const height = clamp((e + 13.6) / 13.6 * 2.4, 0.08, 2.4);
      this.levelBars[n - 1].scale.y = Math.max(0.05, height / 0.16);
      this.levelBars[n - 1].material.color.setHex(n === this.transitionLevel ? COLOR.levelActive : COLOR.level);
    }
    this.transitionLine.set(1.1, -1.8 + (this.transitionLevel - 1) * 0.62, 0, 1.1, -1.18, 0);
    this.axis.set(-8.9, -3.6, 0, -5.4, -3.6, 0);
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
    const focus = TOPICS.indexOf(this.topic);
    for (let i = 0; i < this.stands.length; i++) {
      const scale = i === focus ? 1.12 : 0.88;
      this.stands[i].scale.setScalar(scale);
    }

    // ① 跃迁光子
    for (let i = 0; i < this.levelPhoton.items.length; i++) {
      const phase = (this.time * 0.4 + i / this.levelPhoton.items.length) % 1;
      this.levelPhoton.items[i].position.set(1.1 + phase * 0.9, -1.18 + Math.sin(phase * Math.PI) * 0.5, 0);
    }

    // ② 光子入射 / 电子逸出，只有 hν>W₀ 时才显示逸出电子
    for (let i = 0; i < this.photons.items.length; i++) {
      const phase = (this.time * 0.55 + i / this.photons.items.length) % 1;
      this.photons.items[i].position.set(-1.5 + phase * 1.4, 1.4 - phase * 2.4, 0);
    }
    for (let i = 0; i < this.electrons.items.length; i++) {
      const phase = (this.time * 0.7 + i / this.electrons.items.length) % 1;
      this.electrons.items[i].position.set(-0.8 + phase * 2, -1.1 + phase * 1.9, 0.4);
      this.electrons.items[i].visible = s.maxKinetic > 0 && this.view.particleFlow;
    }

    // ③ 衰变统计：按比例熄灭
    const alive = Math.round(DECAY_DOTS * clamp(s.remainingNuclei / Math.max(1, this.nucleiCount), 0, 1));
    for (let i = 0; i < this.decayDots.items.length; i++) {
      const col = i % 8;
      const row = Math.floor(i / 8);
      this.decayDots.items[i].position.set(-1.6 + col * 0.45, -1.5 + row * 0.55, 0);
      this.decayDots.items[i].visible = i < alive;
      this.decayDots.items[i].scale.setScalar(i < alive ? 1 : 0.45);
    }

    // ④ 核子重排（反应前后两簇）
    for (let i = 0; i < this.reactants.items.length; i++) {
      const a = i * 2.399;
      this.reactants.items[i].position.set(-0.9 + 0.55 * Math.cos(a), -0.7 + 0.55 * Math.sin(a), 0);
    }
    for (let i = 0; i < this.products.items.length; i++) {
      const a = i * 2.399;
      this.products.items[i].position.set(1.1 + 0.5 * Math.cos(a), -0.7 + 0.5 * Math.sin(a), 0);
    }

    // ⑤ 条纹间距 ∝ 波长
    for (let i = 0; i < this.fringes.length; i++) {
      const spread = clamp(this.wavelength / 500, 0.4, 1.6);
      this.fringes[i].position.y = clamp((i - 3) * 0.34 * spread, -1.3, 1.3);
    }

    // ⑥ 能量条 ∝ 光子能量
    const energyH = clamp(s.photonEnergy / 8, 0.08, 2.2);
    this.energyBar.scale.y = energyH;
    this.energyBar.position.y = -1.2 + energyH / 2;

    // 展台间流动的光子
    for (let i = 0; i < this.flow.items.length; i++) {
      const phase = (this.time * 0.22 + i / this.flow.items.length) % 1;
      this.flow.items[i].position.set(-8.4 + 16.8 * phase, 3.5 + Math.sin(phase * Math.PI * 2) * 0.7, -0.5);
    }

    const setBar = (bar, value, scale) => {
      const h = Math.max(0.02, clamp(value / scale, 0, 3.2));
      bar.scale.y = h;
      bar.position.y = -3.6 + h / 2;
    };
    setBar(this.barEnergy, s.photonEnergy, 12);
    setBar(this.barNuclei, s.remainingNuclei, 500);
    setBar(this.barRate, s.decayRate, 180);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    this.#sync();
  }

  #applyView() {
    for (const stand of this.stands) stand.visible = this.view.exhibits;
    this.flow.group.visible = this.view.particleFlow;
    this.photons.group.visible = this.view.particleFlow;
    this.levelPhoton.group.visible = this.view.particleFlow;
    this.barEnergy.visible = this.view.bars;
    this.barNuclei.visible = this.view.bars;
    this.barRate.visible = this.view.bars;
    this.axis.object.visible = this.view.guides;
    this.transitionLine.object.visible = this.view.guides;
  }

  getState() {
    const s = computeState(this.time, this.parameters);
    return Object.freeze({ t: this.time, ...s });
  }
}

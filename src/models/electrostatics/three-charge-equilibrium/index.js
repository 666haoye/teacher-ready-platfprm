import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow } from '../../../utils/render.js';
import { computeState, fieldAt, potentialAt, probeY, normalizedMode } from './physics.js';

const COLOR = {
  positive: 0xdc2626,
  negative: 0x2563eb,
  neutral: 0x94a3b8,
  arrow: 0x7c3aed,
  zero: 0x1e9e50,
  probe: 0xf07a24,
  contours: [0x3b82f6, 0x22d3ee, 0x34d399, 0xa3e635, 0xfbbf24, 0xf87171],
  barForce: 0xc2410c,
  barField: 0x7c3aed,
  barBalance: 0x1e9e50,
  guide: 0x64748b,
};
const MAX_TIME = 8;
const GRID_X = 7;
const GRID_Y = 5;
const CONTOUR_X = 37;
const CONTOUR_Y = 29;
const CONTOUR_VERTICES = (CONTOUR_X - 1) * (CONTOUR_Y - 1) * 4;
const EPS = 1e-10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const safe = (v, lo, hi, fb) => clamp(Number.isFinite(v) ? v : fb, lo, hi);

function makeBar(color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1, 0.5),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.9 }),
  );
}

function writeContour(positions, triangles, level) {
  let count = 0;
  for (const triangle of triangles) {
    for (let i = 0; i < 3; i++) {
      const a = triangle[i];
      const b = triangle[(i + 1) % 3];
      if ((a.potential < level) === (b.potential < level)) continue;
      const fraction = (level - a.potential) / (b.potential - a.potential);
      positions[count * 3] = a.x + (b.x - a.x) * fraction;
      positions[count * 3 + 1] = a.y + (b.y - a.y) * fraction;
      count++;
    }
  }
  return count;
}

export default class ThreeChargeEquilibriumModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { fieldArrows: true, equipotential: true, zeroMark: true, forceVectors: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;
    this.up = new THREE.Vector3(0, 1, 0);
    this.dir = new THREE.Vector3(0, 1, 0);

    const chargeGeometry = new THREE.SphereGeometry(0.5, 18, 14);
    this.charges = [0, 1, 2].map(() => new THREE.Mesh(
      chargeGeometry,
      new THREE.MeshStandardMaterial({ color: COLOR.positive, roughness: 0.4 }),
    ));
    this.chargeHalos = [0, 1, 2].map(() => new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.035, 8, 28),
      new THREE.MeshBasicMaterial({ color: COLOR.neutral }),
    ));

    // 场强箭头阵列：预建网格，reset/update 只改 quaternion / scale / visible
    const arrowGeometry = new THREE.ConeGeometry(0.09, 1, 8);
    const arrowMaterial = new THREE.MeshBasicMaterial({
      color: COLOR.arrow, transparent: true, opacity: 0.85,
    });
    this.arrows = [];
    for (let gx = 0; gx < GRID_X; gx++) {
      for (let gy = 0; gy < GRID_Y; gy++) {
        const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
        arrow.position.set(-6 + gx * 12 / (GRID_X - 1), -2.6 + gy * 5.2 / (GRID_Y - 1), 0);
        this.arrows.push(arrow);
      }
    }

    this.contours = COLOR.contours.map((color) => {
      const positions = new THREE.BufferAttribute(new Float32Array(CONTOUR_VERTICES * 3), 3);
      const geometry = new THREE.BufferGeometry().setAttribute('position', positions);
      const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
      line.frustumCulled = false;
      return line;
    });

    this.zeroMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.zero }),
    );
    this.zeroMark.rotation.x = Math.PI / 2;
    this.probe = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.probe }),
    );

    this.forceArrows = this.charges.map(() => new VectorArrow(COLOR.barForce));
    this.arrowProbe = new VectorArrow(COLOR.barField);
    this.forceGroup = new THREE.Group();
    this.forceGroup.add(...this.forceArrows.map((arrow) => arrow.object), this.arrowProbe.object);

    this.barForce = makeBar(COLOR.barForce);
    this.barField = makeBar(COLOR.barField);
    this.barBalance = makeBar(COLOR.barBalance);
    this.barForce.position.set(-8.6, -4.2, 0);
    this.barField.position.set(-7.3, -4.2, 0);
    this.barBalance.position.set(-6, -4.2, 0);

    this.axis = new GuideLine(COLOR.guide, 0.55);
    this.probeLine = new GuideLine(COLOR.probe, 0.35);

    this.root.add(
      ...this.charges, ...this.chargeHalos, ...this.arrows, ...this.contours,
      this.zeroMark, this.probe,
      this.forceGroup,
      this.barForce, this.barField, this.barBalance,
      this.axis.object, this.probeLine.object,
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
    this.chargeA = safe(p.chargeA, -20, 20, 4);
    this.chargeB = safe(p.chargeB, -20, 20, 1);
    this.chargeC = safe(p.chargeC, -20, 20, 4);
    this.separation = safe(p.separation, 0.1, 5, 1);
    this.ratio = safe(p.ratio, 0.001, 0.999, 0.5);
    this.mode = normalizedMode(p.mode);

    const positions = [-4, -4 + 8 * this.ratio, 4];
    const values = [this.chargeA, this.chargeB, this.chargeC];
    for (let i = 0; i < 3; i++) {
      const size = 0.55 + Math.min(0.85, Math.cbrt(Math.abs(values[i])) * 0.28);
      this.charges[i].position.set(positions[i], 0, 0);
      this.charges[i].scale.setScalar(size);
      const color = values[i] > 0 ? COLOR.positive : values[i] < 0 ? COLOR.negative : COLOR.neutral;
      this.charges[i].material.color.setHex(color);
      this.chargeHalos[i].position.set(positions[i], 0, 0);
      this.chargeHalos[i].material.color.setHex(color);
    }
    this.axis.set(-4.6, 0, 0, 4.6, 0, 0);
    this.#buildContours();
    this.#buildFieldArrows();
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(MAX_TIME, this.time + Math.max(0, dt));
    this.#sync();
    if (this.time >= MAX_TIME - 1e-9) this.status = 'ended';
  }

  #buildContours() {
    const grid = [];
    const triangles = [];
    const L = this.separation;
    for (let iy = 0; iy < CONTOUR_Y; iy++) {
      const y = -4 + iy * 8 / (CONTOUR_Y - 1);
      for (let ix = 0; ix < CONTOUR_X; ix++) {
        const x = -6 + ix * 12 / (CONTOUR_X - 1);
        const potential = potentialAt((x + 4) / 8 * L, y / 8 * L, this.parameters);
        grid.push({ x, y, potential });
      }
    }
    for (let iy = 0; iy < CONTOUR_Y - 1; iy++) {
      for (let ix = 0; ix < CONTOUR_X - 1; ix++) {
        const corner = iy * CONTOUR_X + ix;
        const a = grid[corner];
        const b = grid[corner + 1];
        const c = grid[corner + CONTOUR_X];
        const d = grid[corner + CONTOUR_X + 1];
        triangles.push([a, b, d], [a, d, c]);
      }
    }
    // 用中间区间选取等间隔的电势值，避免近电荷的尖峰占据整个色阶。
    const levels = grid.map((point) => point.potential).sort((a, b) => a - b);
    const lo = levels[Math.floor(levels.length * 0.10)];
    const hi = levels[Math.floor(levels.length * 0.90)];
    for (const [i, contour] of this.contours.entries()) {
      const level = lo + (hi - lo) * (i + 1) / (this.contours.length + 1);
      const positions = contour.geometry.attributes.position;
      const count = hi - lo > EPS ? writeContour(positions.array, triangles, level) : 0;
      contour.geometry.setDrawRange(0, count);
      positions.needsUpdate = true;
    }
  }

  #buildFieldArrows() {
    const L = this.separation;
    const charges = [this.chargeA, this.chargeB, this.chargeC];
    for (let i = 0; i < this.arrows.length; i++) {
      const arrow = this.arrows[i];
      const xPhys = (arrow.position.x + 4) / 8 * L;
      const yPhys = arrow.position.y / 8 * L;
      const f = fieldAt(xPhys, yPhys, this.parameters, true);
      const mag = Math.hypot(f.x, f.y);
      const atCharge = this.charges.some((charge, index) =>
        charges[index] !== 0
        && Math.hypot(arrow.position.x - charge.position.x, arrow.position.y) < EPS);
      arrow.userData.hasField = mag > EPS && Number.isFinite(mag) && !atCharge;
      if (!arrow.userData.hasField) continue;
      this.dir.set(f.x / mag, f.y / mag, 0);
      arrow.quaternion.setFromUnitVectors(this.up, this.dir);
      const length = clamp(0.28 + 0.3 * Math.log10(1 + Math.min(1e16, mag)), 0.24, 2.1);
      arrow.scale.set(1, length, 1);
    }
  }

  #sync() {
    const s = this.getState();
    const L = this.separation;
    const probeSceneY = probeY(this.time, this.parameters) / L * 8;
    this.probe.position.set(0, probeSceneY, 0);
    this.probeLine.set(0, 0, 0, 0, probeSceneY, 0);

    const zeroScene = -4 + 8 * s.zeroFieldX;
    this.hasZero = s.zeroFieldX >= 0;
    if (this.hasZero) this.zeroMark.position.set(clamp(zeroScene, -6, 6), 0, 0);

    this.arrowProbe.set(this.probe.position, { x: s.fieldX, y: s.fieldY, z: 0 }, 0.35 + clamp(Math.log10(1 + Math.abs(s.fieldMagnitude)) * 0.22, 0, 1.4));
    const forces = [s.forceOnA, s.forceOnB, s.forceOnC];
    for (let i = 0; i < this.forceArrows.length; i++) {
      const force = forces[i];
      const arrow = this.forceArrows[i];
      if (Math.abs(force) <= EPS) {
        arrow.hide();
        continue;
      }
      arrow.set(
        this.charges[i].position,
        { x: Math.sign(force), y: 0, z: 0 },
        0.3 + clamp(Math.log10(1 + Math.abs(force)) * 0.28, 0, 1.8),
      );
    }

    const setBar = (bar, value, scale) => {
      const h = Math.max(0.02, clamp(value / scale, 0, 3.4));
      bar.scale.y = h;
      bar.position.y = -4.2 + h / 2;
    };
    setBar(this.barForce, Math.log10(1 + Math.abs(s.forceOnB)), 8);
    setBar(this.barField, Math.log10(1 + Math.abs(s.fieldMagnitude)), 9);
    setBar(this.barBalance, Math.log10(1 + s.balanceError), 5);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    for (const arrow of this.arrows) arrow.visible = this.view.fieldArrows && arrow.userData.hasField;
    for (const contour of this.contours) contour.visible = this.view.equipotential && this.mode !== 'balance';
    this.zeroMark.visible = this.view.zeroMark && this.hasZero;
    this.probe.visible = this.view.fieldArrows;
    this.probeLine.object.visible = this.view.fieldArrows;
    this.axis.object.visible = this.view.zeroMark;
    this.forceGroup.visible = this.view.forceVectors;
  }

  getState() {
    const s = computeState(this.time, this.parameters);
    return Object.freeze({ t: this.time, ...s });
  }
}

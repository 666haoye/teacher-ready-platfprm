import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow } from '../../../utils/render.js';
import {
  computeState, visualFrequencyOf, chargeToMassOf, SCREEN_DISTANCE,
} from './physics.js';

const COLOR = {
  gun: 0x475569,
  plate: 0x94a3b8,
  screen: 0x1e293b,
  beam: 0x38bdf8,
  field: 0x2563eb,
  screenTrace: 0x22d3ee,
  waveform: 0xf07a24,
  gravity: 0x7c3aed,
  electric: 0xc2410c,
  barVoltage: 0x2563eb,
  barG: 0x7c3aed,
  barY: 0x1e9e50,
  guide: 0x64748b,
};
const MAX_TIME = 8;
const TRACE_POINTS = 240;
const BEAM_DOTS = 18;
const FIELD_COLS = 6;
const FIELD_ROWS = 3;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const safe = (v, lo, hi, fb) => clamp(Number.isFinite(v) ? v : fb, lo, hi);

function makePolyline(color, count, opacity = 0.92, segments = false) {
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setDrawRange(0, 0);
  const Line = segments ? THREE.LineSegments : THREE.Line;
  const object = new Line(
    geometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  object.frustumCulled = false;
  return { object, geometry, positions, count };
}

function makeDots(count, color, radius) {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(radius, 8, 6);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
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
    new THREE.BoxGeometry(0.5, 1, 0.5),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.9 }),
  );
}

export default class EquivalentGravityOscilloscopeModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { fieldMarkers: true, vectors: true, screenTrace: true, waveform: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.gun = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.3, 16),
      new THREE.MeshStandardMaterial({ color: COLOR.gun, roughness: 0.5 }),
    );
    this.gun.rotation.z = Math.PI / 2;
    this.gun.position.set(-7.4, 0, 0);

    this.plateTop = new THREE.Mesh(
      new THREE.BoxGeometry(3, 0.16, 2.4),
      new THREE.MeshStandardMaterial({ color: COLOR.plate, roughness: 0.6 }),
    );
    this.plateBottom = this.plateTop.clone();
    this.screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 6.4, 6.4),
      new THREE.MeshStandardMaterial({ color: COLOR.screen, roughness: 0.85 }),
    );
    this.screen.position.set(7.3, 0, 0);

    this.beamDots = makeDots(BEAM_DOTS, COLOR.beam, 0.11);
    this.fieldDots = makeDots(FIELD_COLS * FIELD_ROWS, COLOR.field, 0.075);
    this.screenTrace = makePolyline(COLOR.screenTrace, 2 * (TRACE_POINTS - 1), 0.92, true);
    this.screenTraceCounts = new Uint16Array(TRACE_POINTS);
    this.waveLine = makePolyline(COLOR.waveform, TRACE_POINTS, 0.85);
    this.beamPath = makePolyline(COLOR.beam, 48, 0.7);

    this.arrowG = new VectorArrow(COLOR.gravity);
    this.arrowE = new VectorArrow(COLOR.electric);
    this.vectors = new THREE.Group();
    this.vectors.add(this.arrowG.object, this.arrowE.object);

    this.barVoltage = makeBar(COLOR.barVoltage);
    this.barG = makeBar(COLOR.barG);
    this.barY = makeBar(COLOR.barY);
    this.barVoltage.position.set(-8.4, -4, 0);
    this.barG.position.set(-7.2, -4, 0);
    this.barY.position.set(-6, -4, 0);

    this.guide = new GuideLine(COLOR.guide, 0.55);
    this.axis = new GuideLine(COLOR.guide, 0.3);

    this.root.add(
      this.gun, this.plateTop, this.plateBottom, this.screen,
      this.beamDots.group, this.fieldDots.group,
      this.screenTrace.object, this.waveLine.object, this.beamPath.object,
      this.vectors,
      this.barVoltage, this.barG, this.barY,
      this.guide.object, this.axis.object,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-11, -7, -7),
      new THREE.Vector3(11, 8, 7),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #buildTraces() {
    const p = this.parameters;
    const amplitude = Math.max(1, this.voltage);
    const frequency = visualFrequencyOf(p);
    let previous = null;
    let count = 0;
    for (let i = 0; i < TRACE_POINTS; i++) {
      const tt = i / (TRACE_POINTS - 1) * MAX_TIME;
      const sample = computeState(tt, p);
      const normalized = clamp(sample.voltageNow / amplitude, -1.2, 1.2);
      const sweep = Math.floor(tt * frequency);
      const y = this.#screenY(sample);
      const z = -3 + 6 * sample.screenX;
      // 撞板期间没有荧光点。扫描回程也不画连线。
      if (sample.screenReached && previous?.reached && previous.sweep === sweep) {
        this.screenTrace.positions.set([7.18, previous.y, previous.z, 7.18, y, z], count * 3);
        count += 2;
      }
      this.screenTraceCounts[i] = count;
      previous = { reached: sample.screenReached, sweep, y, z };

      // 板下方的 U–t 波形对照线
      const b = i * 3;
      this.waveLine.positions[b] = -3 + 9 * i / (TRACE_POINTS - 1);
      this.waveLine.positions[b + 1] = -4.4 + normalized * 1.1;
      this.waveLine.positions[b + 2] = -1.9;
    }
    this.screenTrace.geometry.attributes.position.needsUpdate = true;
    this.waveLine.geometry.attributes.position.needsUpdate = true;
    this.waveLine.geometry.setDrawRange(0, TRACE_POINTS);
  }

  #screenY(state) {
    return -state.screenY * this.screenScale;
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const p = this.parameters;
    this.voltage = safe(p.voltage, 0, 1000, 100);
    this.plateLength = safe(p.plateLength, 1e-4, 2, 0.05);
    this.gap = safe(p.gap, 1e-4, 1, 0.02);
    this.qOverM = chargeToMassOf(p);

    const plateLen = clamp(this.plateLength * 30, 0.8, 6);
    const halfGap = clamp(this.gap * 42, 0.35, 2.8);
    this.plateTop.scale.x = plateLen / 3;
    this.plateBottom.scale.x = plateLen / 3;
    this.plateTop.position.set(-1.2, halfGap + 0.08, 0);
    this.plateBottom.position.set(-1.2, -halfGap - 0.08, 0);
    this.verticalScale = 2 * halfGap / this.gap;
    // 到达屏幕的最大偏移对应束流擦过偏转板末端，按这个量程缩放描迹。
    this.screenScale = 2.9 / (this.gap / 2 * (1 + 2 * SCREEN_DISTANCE / this.plateLength));
    this.plateLen = plateLen;

    for (let i = 0; i < this.fieldDots.items.length; i++) {
      const col = i % FIELD_COLS;
      const row = Math.floor(i / FIELD_COLS);
      this.fieldDots.items[i].position.set(
        -1.2 - plateLen / 2 + (col + 0.5) * plateLen / FIELD_COLS,
        -halfGap + (row + 0.5) * 2 * halfGap / FIELD_ROWS,
        0.35,
      );
    }

    this.axis.set(-7, 0, 0, 7.1, 0, 0);
    this.guide.set(7.18, -3.1, -3.1, 7.18, 3.1, 3.1);
    this.#buildTraces();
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
    const revealed = Math.max(2, Math.floor(this.time / MAX_TIME * TRACE_POINTS));
    this.screenTrace.geometry.setDrawRange(0, this.screenTraceCounts[revealed - 1]);
    this.waveLine.geometry.setDrawRange(0, Math.min(TRACE_POINTS, revealed));

    const plateStart = -1.2 - this.plateLen / 2;
    const plateEnd = -1.2 + this.plateLen / 2;
    const beamEnd = s.hitsPlate ? plateStart + this.plateLen * s.beamEndX / this.plateLength : 7.18;
    const bentLength = (s.hitsPlate ? beamEnd : plateEnd) - plateStart;
    const plateY = -s.deflectionY * this.verticalScale;
    const screenY = this.#screenY(s);
    for (let i = 0; i < this.beamDots.items.length; i++) {
      const phase = (this.time * 0.42 + i / this.beamDots.items.length) % 1;
      const x = -7 + (beamEnd + 7) * phase;
      let y = 0;
      let z = 0;
      if (x >= plateEnd && s.screenReached) {
        const u = (x - plateEnd) / (beamEnd - plateEnd);
        y = plateY + (screenY - plateY) * u;
        z = (-3 + 6 * s.screenX) * u;
      } else if (x > plateStart) {
        y = plateY * ((x - plateStart) / bentLength) ** 2;
      }
      this.beamDots.items[i].position.set(x, y, z);
    }

    // 板内抛物线在撞板点或板末端结束。
    for (let i = 0; i < this.beamPath.count; i++) {
      const u = i / (this.beamPath.count - 1);
      const a = i * 3;
      this.beamPath.positions[a] = plateStart + bentLength * u;
      this.beamPath.positions[a + 1] = plateY * u * u;
      this.beamPath.positions[a + 2] = 0;
    }
    this.beamPath.geometry.attributes.position.needsUpdate = true;
    this.beamPath.geometry.setDrawRange(0, this.beamPath.count);

    const setBar = (bar, value, scale) => {
      const h = Math.max(0.02, clamp(value / scale, 0, 3.6));
      bar.scale.y = h;
      bar.position.y = -4 + h / 2;
    };
    setBar(this.barVoltage, Math.abs(s.voltageNow), 400);
    setBar(this.barG, Math.abs(s.effectiveG), 60);
    setBar(this.barY, Math.abs(s.screenY), 0.6);
    this.barY.visible = Boolean(s.screenReached);

    // 物理竖直正向向下，场景正向向上。
    this.arrowE.set({ x: -1.2, y: 0, z: 0.8 }, { x: 0, y: -Math.sign(this.qOverM * s.field), z: 0 }, 0.6 + clamp(Math.abs(s.field) / 20000, 0, 1.6));
    this.arrowG.set({ x: 1.4, y: 0, z: 0.8 }, { x: 0, y: -Math.sign(s.effectiveG), z: 0 }, 0.4 + clamp(Math.abs(s.effectiveG) / 60, 0, 1.6));
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    this.fieldDots.group.visible = this.view.fieldMarkers;
    this.screenTrace.object.visible = this.view.screenTrace;
    this.waveLine.object.visible = this.view.waveform;
    this.beamPath.object.visible = this.view.screenTrace;
    this.barVoltage.visible = true;
    this.barG.visible = true;
    this.guide.object.visible = this.view.screenTrace;
    this.axis.object.visible = this.view.waveform;
    this.vectors.visible = this.view.vectors;
  }

  getState() {
    const s = computeState(this.time, this.parameters);
    return Object.freeze({ t: this.time, ...s });
  }
}

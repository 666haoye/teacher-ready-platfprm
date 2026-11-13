import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  PENDULUM_COUNT,
  PENDULUM_RATIOS,
  createResonanceState,
  driveFrequency,
  pendulumLengths,
  resonantFrequency,
  steadyAmplitude,
  stepResonance,
} from './physics.js';

const BEAM_LENGTH = 5.2;
const POST_HEIGHT = 1.1;
const PANEL_W = 2.1;
const PANEL_H = 1.35;

const COLOR = {
  post: 0x94a3b8,
  beam: 0x64748b,
  motor: 0x334155,
  string: 0x475569,
  resonant: 0xdb3a5c,     // 与驱摆同长的摆（共振摆）
  normal: 0x3b82f6,
  curve: 0x7c3aed,
  marker: 0xdb3a5c,
  axis: 0xcbd5e1,
  panel: 0xf1f5f9,
};

export default class ResonanceModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.view = { pendulumBobs: true, resonanceCurve: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 立柱与横梁（横梁水平平动） ——
    this.posts = new THREE.Group();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 1, 0.14),
        new THREE.MeshStandardMaterial({ color: COLOR.post, roughness: 0.85 }),
      );
      post.position.set(side * (BEAM_LENGTH / 2 + 0.3), 0.5, 0);
      this.posts.add(post);
    }
    this.beam = new THREE.Group();
    const beamBar = new THREE.Mesh(
      new THREE.BoxGeometry(BEAM_LENGTH, 0.1, 0.22),
      new THREE.MeshStandardMaterial({ color: COLOR.beam, roughness: 0.6, metalness: 0.3 }),
    );
    const motor = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.3, 0.3),
      new THREE.MeshStandardMaterial({ color: COLOR.motor, roughness: 0.5, metalness: 0.4 }),
    );
    motor.position.set(-BEAM_LENGTH / 2 + 0.3, 0.22, 0);
    this.beam.add(beamBar, motor);

    // —— 摆：悬线 + 摆球 ——
    this.pendulums = PENDULUM_RATIOS.map((ratio, index) => {
      const resonant = Math.abs(ratio - 1) < 1e-9;
      const color = resonant ? COLOR.resonant : COLOR.normal;
      const stringPositions = new Float32Array(6);
      const string = new THREE.Line(
        new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(stringPositions, 3)),
        new THREE.LineBasicMaterial({ color: COLOR.string }),
      );
      string.frustumCulled = false;
      const bob = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 20, 16),
        new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1 }),
      );
      return { ratio, resonant, string, stringPositions, bob, x: -1.6 + index * 0.8 };
    });

    // —— 共振曲线面板（A–ω 曲线 + 当前频率标记） ——
    this.panel = new THREE.Group();
    this.panelBg = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_W + 0.5, PANEL_H + 0.5),
      new THREE.MeshBasicMaterial({ color: COLOR.panel, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    // 底色以曲线区（local y ∈ [0, PANEL_H]）为中心，四周留 0.25 边距
    this.panelBg.position.y = PANEL_H / 2;
    this.curve = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLOR.curve }),
    );
    this.curve.frustumCulled = false;
    this.marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 14, 12),
      new THREE.MeshBasicMaterial({ color: COLOR.marker }),
    );
    // 面板坐标轴：横轴（ω）+ 纵轴（A）
    this.axisX = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-PANEL_W / 2, 0, 0.01),
        new THREE.Vector3(PANEL_W / 2, 0, 0.01),
      ]),
      new THREE.LineBasicMaterial({ color: COLOR.axis }),
    );
    this.axisY = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-PANEL_W / 2, 0, 0.01),
        new THREE.Vector3(-PANEL_W / 2, PANEL_H, 0.01),
      ]),
      new THREE.LineBasicMaterial({ color: COLOR.axis }),
    );
    this.axisX.frustumCulled = false;
    this.axisY.frustumCulled = false;
    this.panel.add(this.panelBg, this.axisX, this.axisY, this.curve, this.marker);

    this.root.add(
      this.posts,
      this.beam,
      this.panel,
      ...this.pendulums.flatMap((item) => [item.string, item.bob]),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createResonanceState(PENDULUM_COUNT);
    this.time = 0;

    const lengths = pendulumLengths(this.parameters);
    const maxLength = Math.max(...lengths);
    this.scale = THREE.MathUtils.clamp(2.0 / maxLength, 0.9, 2.4);
    this.root.scale.setScalar(this.scale);

    this.beamHeight = maxLength + POST_HEIGHT;
    for (const post of this.posts.children) {
      post.scale.y = this.beamHeight + 0.4;
      post.position.y = (this.beamHeight + 0.4) / 2;
    }

    // 共振曲线：以共振摆的固有频率为标尺
    this.resonantOmega = Math.sqrt(this.parameters.gravity / this.parameters.driverLength);
    const samples = 60;
    const points = [];
    const amplitudes = [];
    for (let i = 0; i <= samples; i++) {
      const omega = this.resonantOmega * (0.25 + (1.95 * i) / samples);
      const amplitude = steadyAmplitude({
        length: this.parameters.driverLength,
        gravity: this.parameters.gravity,
        driveFreq: omega,
        damping: this.parameters.damping,
        driveX0: this.parameters.driveAmplitude,
      });
      amplitudes.push(amplitude);
      points.push(new THREE.Vector3(omega, amplitude, 0));
    }
    this.curveMax = Math.max(...amplitudes, 1e-6);
    const mapped = points.map((p) => new THREE.Vector3(
      -PANEL_W / 2 + PANEL_W * ((p.x / this.resonantOmega - 0.25) / 1.95),
      PANEL_H * (p.y / this.curveMax),
      0,
    ));
    this.resources.release(this.curve.geometry);
    this.curve.geometry = new THREE.BufferGeometry().setFromPoints(mapped);
    this.resources.track(this.curve.geometry);
    // 面板置于摆球下方的空白带：最长摆的摆球最低点恒为 beamHeight − maxLength ≈ 1.1，
    // 底色上沿（group y + PANEL_H/2 + 0.25）取 0.95 < 1.1，永不相交；
    // 水平居中于 ±2.9 的立柱之间，任何画布比例下都完整入画。
    this.panel.position.set(0, -0.65, 0);

    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepResonance(this.state, {
      lengths: pendulumLengths(this.parameters),
      gravity: this.parameters.gravity,
      damping: this.parameters.damping,
      driveX0: this.parameters.driveAmplitude,
      driverLength: this.parameters.driverLength,
      detune: this.parameters.detune,
    }, dt);
    this.#sync();
  }

  #sync() {
    const state = this.state;
    const lengths = pendulumLengths(this.parameters);
    this.beam.position.x = state.beamX;
    this.beam.position.y = this.beamHeight;

    for (const [index, item] of this.pendulums.entries()) {
      const theta = state.thetas[index];
      const length = lengths[index];
      const anchorX = item.x + state.beamX;
      const anchorY = this.beamHeight;
      const bobX = anchorX + length * Math.sin(theta);
      const bobY = anchorY - length * Math.cos(theta);

      item.stringPositions[0] = anchorX;
      item.stringPositions[1] = anchorY;
      item.stringPositions[2] = 0;
      item.stringPositions[3] = bobX;
      item.stringPositions[4] = bobY;
      item.stringPositions[5] = 0;
      item.string.geometry.attributes.position.needsUpdate = true;
      item.bob.position.set(bobX, bobY, 0);
      item.bob.visible = this.view.pendulumBobs;
      item.string.visible = this.view.pendulumBobs;
    }

    // 共振曲线上的当前频率标记
    const omega = driveFrequency(this.parameters);
    const fraction = (omega / this.resonantOmega - 0.25) / 1.95;
    const amplitude = steadyAmplitude({
      length: this.parameters.driverLength,
      gravity: this.parameters.gravity,
      driveFreq: omega,
      damping: this.parameters.damping,
      driveX0: this.parameters.driveAmplitude,
    });
    this.marker.position.set(
      -PANEL_W / 2 + PANEL_W * THREE_CLAMP(fraction, 0, 1),
      PANEL_H * THREE_CLAMP(amplitude / this.curveMax, 0, 1),
      0.01,
    );
    this.panel.visible = this.view.resonanceCurve;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const degrees = state.thetas.map((theta) => (theta * 180) / Math.PI);
    return Object.freeze({
      t: this.time,
      driveFreq: driveFrequency(this.parameters) / (2 * Math.PI),
      beamX: state.beamX,
      theta0: degrees[0],
      theta1: degrees[1],
      theta2: degrees[2],
      theta3: degrees[3],
      theta4: degrees[4],
      maxTheta: Math.max(...degrees.map(Math.abs)),
      resonantFreq: resonantFrequency(this.parameters),
    });
  }
}

const THREE_CLAMP = (value, min, max) => Math.min(Math.max(value, min), max);

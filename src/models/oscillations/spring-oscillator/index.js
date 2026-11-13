import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  createOscillator,
  periodOf,
  stepOscillator,
} from './physics.js';

const RAIL_Y = 0.85;                 // 导轨上表面高度
const BLOCK = { w: 0.5, h: 0.5, d: 0.5 };
const BLOCK_Y = RAIL_Y + BLOCK.h / 2;
const WALL_X = -3.75;                // 固定端挡板
const WALL_THICK = 0.16;
const SPRING_RADIUS = 0.13;
const SPRING_TURNS = 15;
const SPRING_POINTS = 300;
const ARROW_Z = 0.55;                // 箭头绘制平面（避开木块遮挡）
const PHASOR = { x: 0, y: 0.03, z: 2.15, radius: 0.85 };

const COLOR = {
  block: 0x5d7183,
  rail: 0xc9d2da,
  wall: 0xaab6c1,
  spring: 0x93a3b1,
  displacement: 0x8b5cf6,
  velocity: 0x1db954,
  force: 0xe0433c,
  phasorX: 0x8b5cf6,
  phasorV: 0x1db954,
};

export default class SpringOscillatorModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.lastStrobe = 0;
    this.strobeInterval = 0.1;
    this.velocityScale = 1;
    this.forceScale = 1;
    this.view = { forceVectors: true, displacementVector: true, trail: true, strobe: true, phasor: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.rail = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 0.1, 0.9),
      new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.75 }),
    );
    this.rail.position.set(0.35, RAIL_Y - 0.05, 0);

    this.wall = new THREE.Mesh(
      new THREE.BoxGeometry(WALL_THICK, 2.0, 1.3),
      new THREE.MeshStandardMaterial({ color: COLOR.wall, roughness: 0.85 }),
    );
    this.wall.position.set(WALL_X, RAIL_Y + 0.95, 0);

    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.55, metalness: 0.12 }),
    );

    // 平衡位置标记：导轨上的小圆环
    this.equilibrium = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.16, 24),
      new THREE.MeshBasicMaterial({ color: 0x7c8894, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    this.equilibrium.rotation.x = -Math.PI / 2;
    this.equilibrium.position.set(0, RAIL_Y + 0.002, 0);

    // —— 弹簧：固定顶点数的螺旋线，每帧只改顶点，不重建几何 ——
    this.springPositions = new Float32Array(SPRING_POINTS * 3);
    this.springGeometry = new THREE.BufferGeometry();
    this.springGeometry.setAttribute('position', new THREE.BufferAttribute(this.springPositions, 3));
    this.spring = new THREE.Line(
      this.springGeometry,
      new THREE.LineBasicMaterial({ color: COLOR.spring }),
    );
    this.spring.frustumCulled = false;

    this.arrowDisplacement = new VectorArrow(COLOR.displacement);
    this.arrowVelocity = new VectorArrow(COLOR.velocity);
    this.arrowForce = new VectorArrow(COLOR.force);

    this.trail = new TrailLine({ color: COLOR.block, maxPoints: 2000, opacity: 0.45 });
    this.strobe = new StrobePool({ color: 0x8e6fb8, count: 180, radius: 0.055 });

    this.#buildPhasor();

    this.root.add(
      this.rail,
      this.wall,
      this.block,
      this.equilibrium,
      this.spring,
      this.arrowDisplacement.object,
      this.arrowVelocity.object,
      this.arrowForce.object,
      this.trail.object,
      this.strobe.group,
      this.phasor.group,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  /** 相位轮：地平面上的旋转矢量盘，两条半径相差 90°＝位移与速度的相位差 */
  #buildPhasor() {
    const group = new THREE.Group();
    group.position.set(PHASOR.x, PHASOR.y, PHASOR.z);

    const circle = [];
    for (let i = 0; i <= 64; i++) {
      const angle = (i / 64) * Math.PI * 2;
      circle.push(new THREE.Vector3(Math.cos(angle) * PHASOR.radius, 0, Math.sin(angle) * PHASOR.radius));
    }
    const ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(circle),
      new THREE.LineBasicMaterial({ color: 0x9aa7b2, transparent: true, opacity: 0.75 }),
    );

    const makeRadius = (color) => new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)),
      new THREE.LineBasicMaterial({ color }),
    );

    const makeTip = (color) => {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 12, 10),
        new THREE.MeshBasicMaterial({ color }),
      );
      dot.position.y = 0.03;
      return dot;
    };

    this.phasor = {
      group,
      radiusX: makeRadius(COLOR.phasorX),
      radiusV: makeRadius(COLOR.phasorV),
      tipX: makeTip(COLOR.phasorX),
      tipV: makeTip(COLOR.phasorV),
      arc: new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(new Array(17).fill(0).map(() => new THREE.Vector3())),
        new THREE.LineBasicMaterial({ color: 0xd08a4a, transparent: true, opacity: 0.9 }),
      ),
    };
    group.add(this.phasor.radiusX, this.phasor.radiusV, this.phasor.tipX, this.phasor.tipV, this.phasor.arc, ring);
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.strobeInterval = this.parameters.strobeInterval ?? 0.1;
    this.state = createOscillator(this.parameters);
    this.lastStrobe = 0;
    this.trail.reset();
    this.strobe.reset();

    const amplitude = Math.max(this.state.amplitude, 0.2);
    this.velocityScale = 1.25 / Math.max(amplitude * this.state.omega, 1e-6);
    this.forceScale = 1.25 / Math.max(this.parameters.stiffness * amplitude, 1e-6);

    this.#sync();
    this.#applyView();
    this.#pushStrobe();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepOscillator(this.state, dt);
    this.#sync();
    this.#pushStrobe();
  }

  #sync() {
    const { x, v, force, omega, amplitude, phase } = this.state;

    this.block.position.set(x, BLOCK_Y, 0);
    this.#updateSpring();
    this.trail.push(this.block.position);

    const origin = { x, y: BLOCK_Y, z: ARROW_Z };
    const equilibriumOrigin = { x: 0, y: BLOCK_Y, z: ARROW_Z };

    if (this.view.displacementVector && Math.abs(x) > 0.01) {
      // 位移矢量从平衡位置指向当前振子，长度即 |x|
      this.arrowDisplacement.set(equilibriumOrigin, { x: Math.sign(x), y: 0, z: 0 }, Math.abs(x));
    } else {
      this.arrowDisplacement.hide();
    }

    if (Math.abs(v) > 0.01) {
      this.arrowVelocity.set(origin, { x: Math.sign(v), y: 0, z: 0 }, Math.abs(v) * this.velocityScale);
    } else {
      this.arrowVelocity.hide();
    }

    if (this.view.forceVectors && Math.abs(force) > 0.01) {
      this.arrowForce.set(origin, { x: -Math.sign(force), y: 0, z: 0 }, Math.abs(force) * this.forceScale);
    } else {
      this.arrowForce.hide();
    }

    this.#updatePhasor(omega * this.state.t - phase, amplitude);
  }

  /** 螺旋弹簧：固定顶点数，按当前长度重算坐标（拉伸时线圈变稀，压缩时变密） */
  #updateSpring() {
    const x0 = WALL_X + WALL_THICK / 2;
    const x1 = this.block.position.x - BLOCK.w / 2;
    const span = Math.max(x1 - x0, 0.05);
    const positions = this.springPositions;
    const taper = 0.05;

    for (let i = 0; i < SPRING_POINTS; i++) {
      const u = i / (SPRING_POINTS - 1);
      const end = Math.min(1, u / taper, (1 - u) / taper);
      const radius = SPRING_RADIUS * Math.max(0, end);
      const angle = SPRING_TURNS * Math.PI * 2 * u;
      positions[i * 3] = x0 + span * u;
      positions[i * 3 + 1] = BLOCK_Y + Math.sin(angle) * radius;
      positions[i * 3 + 2] = Math.cos(angle) * radius;
    }
    this.springGeometry.attributes.position.needsUpdate = true;
    this.springGeometry.computeBoundingSphere();
  }

  /** 相位轮：x 的旋转矢量角为 ωt−φ，速度矢量超前 90° */
  #updatePhasor(angle, amplitude) {
    const r = PHASOR.radius;
    const { radiusX, radiusV, tipX, tipV, arc } = this.phasor;

    const setRadius = (line, theta) => {
      const p = line.geometry.attributes.position.array;
      p[3] = Math.cos(theta) * r;
      p[4] = 0.03;
      p[5] = Math.sin(theta) * r;
      line.geometry.attributes.position.needsUpdate = true;
    };

    setRadius(radiusX, angle);
    setRadius(radiusV, angle + Math.PI / 2);

    tipX.position.set(Math.cos(angle) * r, 0.03, Math.sin(angle) * r);
    tipV.position.set(Math.cos(angle + Math.PI / 2) * r, 0.03, Math.sin(angle + Math.PI / 2) * r);

    // 两条半径之间的小圆弧，直接把「相位差 90°」画出来
    const arcPositions = arc.geometry.attributes.position.array;
    for (let i = 0; i <= 16; i++) {
      const theta = angle + (Math.PI / 2) * (i / 16);
      const rr = r * 0.3;
      arcPositions[i * 3] = Math.cos(theta) * rr;
      arcPositions[i * 3 + 1] = 0.04;
      arcPositions[i * 3 + 2] = Math.sin(theta) * rr;
    }
    arc.geometry.attributes.position.needsUpdate = true;

    this.phasor.group.visible = this.view.phasor && amplitude > 1e-6;
  }

  #pushStrobe() {
    if (!this.view.strobe) return;
    if (this.time - this.lastStrobe < this.strobeInterval - 1e-9) return;
    this.strobe.push(this.block.position);
    this.lastStrobe = this.time;
  }

  #applyView() {
    this.trail.object.visible = this.view.trail;
    this.strobe.group.visible = this.view.strobe;
    this.phasor.group.visible = this.view.phasor;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const { x, v, a, force, kinetic, potential, energy, amplitude } = this.state;
    return Object.freeze({
      t: this.time,
      x,
      v,
      a,
      force,
      kinetic,
      potential,
      energy,
      amplitude,
      period: periodOf(this.state),
    });
  }
}

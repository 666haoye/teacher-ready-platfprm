import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import { createRocketState, estimateApex, stepRocket } from './physics.js';

const PAD_TOP = 0.08;
const BODY_HEIGHT = 0.82;
const BODY_RADIUS = 0.088;
const NOSE_HEIGHT = 0.24;
const PARTICLE_COUNT = 620;
const ROCKET_SCALE = 2.3;    // 火箭外形示意放大，高度标尺仍为真实米数
const SPAWN_RATE = 380;      // 每秒喷出的粒子数
const PARTICLE_LIFE = 0.34;
const FORCE_UNIT = 0.13;     // 每牛顿对应的箭头长度
const VELOCITY_UNIT = 0.3;   // 每 m/s 对应的箭头长度
const RULER_HEIGHT = 8;

const COLOR = {
  body: 0xf1f5f9,
  nose: 0xdc2626,
  fin: 0xb91c1c,
  nozzle: 0x334155,
  pad: 0x94a3b8,
  thrust: 0xf97316,
  gravity: 0xe0433c,
  velocity: 0x15803d,
  ruler: 0x8fa2b5,
  flame: 0xffb020,
};

export default class RocketRecoilModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.apex = 0;
    this.spawnAccumulator = 0;
    this.view = { particles: true, forceVectors: true, velocityVector: true, ruler: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 发射台 ——
    this.pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.72, 0.12, 40),
      new THREE.MeshStandardMaterial({ color: COLOR.pad, roughness: 0.85, metalness: 0.15 }),
    );
    this.pad.position.y = PAD_TOP - 0.06;

    // —— 火箭：壳体 + 整流罩 + 尾翼 + 喷管 ——
    this.rocket = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(BODY_RADIUS, BODY_RADIUS, BODY_HEIGHT, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.body, roughness: 0.35, metalness: 0.45 }),
    );
    body.position.y = BODY_HEIGHT / 2;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(BODY_RADIUS, NOSE_HEIGHT, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.nose, roughness: 0.4, metalness: 0.35 }),
    );
    nose.position.y = BODY_HEIGHT + NOSE_HEIGHT / 2;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(BODY_RADIUS * 0.85, BODY_RADIUS * 0.55, 0.1, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: COLOR.nozzle, roughness: 0.6, metalness: 0.7, side: THREE.DoubleSide }),
    );
    nozzle.position.y = -0.04;

    const finMaterial = new THREE.MeshStandardMaterial({ color: COLOR.fin, roughness: 0.5, metalness: 0.3 });
    this.fins = [];
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.26, 0.12), finMaterial);
      const angle = (Math.PI / 2) * i;
      fin.position.set(Math.cos(angle) * 0.1, 0.12, Math.sin(angle) * 0.1);
      fin.rotation.y = -angle;
      this.rocket.add(fin);
      this.fins.push(fin);
    }
    this.rocket.add(body, nose, nozzle);
    this.rocket.scale.setScalar(ROCKET_SCALE);

    // —— 尾焰：核心锥（随推力抖动）+ 粒子流 ——
    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(BODY_RADIUS * 0.8, 0.55, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: COLOR.flame,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.flame.rotation.x = Math.PI;   // 尖端朝下
    this.flame.position.y = -0.3;

    this.#initParticles();
    this.#initRuler();

    this.arrows = {
      thrust: new VectorArrow(COLOR.thrust),
      gravity: new VectorArrow(COLOR.gravity),
      velocity: new VectorArrow(COLOR.velocity),
    };

    this.root.add(
      this.pad,
      this.rocket,
      this.flame,
      this.points,
      this.ruler,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #initParticles() {
    this.particles = Array.from({ length: PARTICLE_COUNT }, () => ({
      life: 0,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
    }));
    this.particlePositions = new Float32Array(PARTICLE_COUNT * 3);
    this.particleColors = new Float32Array(PARTICLE_COUNT * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: 0.17,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    this.points.frustumCulled = false;
  }

  /** 高度标尺：竖直虚线 + 每米一个刻度，帮助判断火箭爬升了多少 */
  #initRuler() {
    const points = [];
    points.push(new THREE.Vector3(1.15, 0, 0), new THREE.Vector3(1.15, RULER_HEIGHT, 0));
    for (let i = 1; i <= RULER_HEIGHT; i++) {
      const length = i % 5 === 0 ? 0.26 : 0.14;
      points.push(new THREE.Vector3(1.15, i, 0), new THREE.Vector3(1.15 - length, i, 0));
    }
    this.ruler = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: COLOR.ruler, transparent: true, opacity: 0.75 }),
    );
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createRocketState(this.parameters);
    this.apex = estimateApex(this.parameters);
    this.spawnAccumulator = 0;
    for (const particle of this.particles) particle.life = 0;
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    stepRocket(this.state, this.parameters, dt);
    this.time = this.state.t;

    this.#updateParticles(dt);
    this.#sync();

    if (this.state.phase === 'landed' || this.state.y > RULER_HEIGHT) this.status = 'ended';
  }

  #updateParticles(dt) {
    const { exhaustSpeed } = this.parameters;
    const burning = this.state.phase === 'burn';
    const exhaust = Math.min(exhaustSpeed * 0.045, 3.2);
    const baseY = this.state.y + PAD_TOP - 0.22;

    if (this.view.particles && burning) {
      this.spawnAccumulator += SPAWN_RATE * dt;
      let budget = Math.floor(this.spawnAccumulator);
      this.spawnAccumulator -= budget;
      for (const particle of this.particles) {
        if (budget <= 0) break;
        if (particle.life > 0) continue;
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 0.06;
        particle.life = PARTICLE_LIFE * (0.65 + Math.random() * 0.7);
        particle.x = Math.cos(angle) * radius;
        particle.y = baseY;
        particle.z = Math.sin(angle) * radius;
        particle.vx = Math.cos(angle) * 0.32 * Math.random();
        particle.vz = Math.sin(angle) * 0.32 * Math.random();
        particle.vy = -exhaust * (0.75 + Math.random() * 0.5);
        budget--;
      }
    }

    const positions = this.particlePositions;
    const colors = this.particleColors;
    const maxLife = PARTICLE_LIFE * 1.35;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const particle = this.particles[i];
      const offset = i * 3;
      if (particle.life <= 0) {
        colors[offset] = 0;
        colors[offset + 1] = 0;
        colors[offset + 2] = 0;
        continue;
      }
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
      // 越往后越冷：亮黄 → 橙红 → 暗红，靠颜色衰减冒充火焰降温
      const k = Math.max(particle.life, 0) / maxLife;
      colors[offset] = 1;
      colors[offset + 1] = 0.3 + 0.52 * k;
      colors[offset + 2] = 0.08 + 0.3 * k;
      positions[offset] = particle.x;
      positions[offset + 1] = particle.y;
      positions[offset + 2] = particle.z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    // 核心锥体：只在燃烧时出现，长度随推力抖动
    const flicker = 0.85 + Math.random() * 0.3;
    this.flame.visible = this.view.particles && burning;
    this.flame.position.y = this.state.y + PAD_TOP - 0.3;
    this.flame.scale.set(1.5, flicker * 1.15, 1.5);
  }

  #sync() {
    const s = this.state;
    const top = s.y + PAD_TOP;

    this.rocket.position.y = top;

    const origin = { x: -0.78, y: top + 1.0, z: 0.42 };
    const forceScale = Math.min(FORCE_UNIT, 2 / Math.max(s.thrust, s.weight, 1e-6));
    if (this.view.forceVectors) {
      this.arrows.thrust.set(origin, { x: 0, y: 1, z: 0 }, Math.max(s.thrust * forceScale, 0.001));
      this.arrows.gravity.set(origin, { x: 0, y: -1, z: 0 }, Math.max(s.weight * forceScale, 0.001));
      this.arrows.thrust.object.visible = s.thrust > 0.01;
    } else {
      this.arrows.thrust.hide();
      this.arrows.gravity.hide();
    }

    if (this.view.velocityVector) {
      this.arrows.velocity.set(
        { x: 0.78, y: top + 1.0, z: 0.42 },
        { x: 0, y: s.v >= 0 ? 1 : -1, z: 0 },
        Math.max(Math.abs(s.v) * VELOCITY_UNIT, 0.001),
      );
    } else {
      this.arrows.velocity.hide();
    }
  }

  #applyView() {
    this.points.visible = this.view.particles;
    this.flame.visible = this.view.particles;
    this.ruler.visible = this.view.ruler;
    this.#sync();
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  getState() {
    if (!this.state) return super.getState();
    const s = this.state;
    return Object.freeze({
      t: s.t,
      altitude: s.y,
      speed: s.v,
      mass: s.mass,
      thrust: s.thrust,
      weight: s.weight,
      acceleration: s.acceleration,
      fuelLeft: s.fuelLeft,
    });
  }
}

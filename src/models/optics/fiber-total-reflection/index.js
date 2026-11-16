import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine } from '../../../utils/render.js';
import { computeState, fiberPoint, rayTravel, traceFiber, CORE_RADIUS, MAX_RAY_POINTS } from './physics.js';

const COLOR = {
  core: 0x7dd3fc,
  cladding: 0x1d4ed8,
  rays: [0xfbbf24, 0xf472b6, 0x34d399, 0xa78bfa, 0xf87171],
  mark: 0xf59e0b,
  normal: 0x94a3b8,
  barCritical: 0xc2410c,
  barCount: 0x7c3aed,
  barLoss: 0xf07a24,
  guide: 0x64748b,
};
const MAX_TIME = 8;
const SEGMENTS = 32;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

function makeRayLine(color) {
  const positions = new Float32Array(MAX_RAY_POINTS * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setDrawRange(0, 0);
  const object = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 }),
  );
  object.frustumCulled = false;
  return { object, geometry, positions };
}

function makeBar(color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1, 0.5),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.9 }),
  );
}

export default class FiberTotalReflectionModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { cladding: true, rayPaths: true, normals: true, reflectionMarks: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    const coreGeometry = new THREE.CylinderGeometry(CORE_RADIUS, CORE_RADIUS, 1, 16);
    const coreMaterial = new THREE.MeshStandardMaterial({
      color: COLOR.core, transparent: true, opacity: 0.35, roughness: 0.25,
    });
    const cladGeometry = new THREE.CylinderGeometry(CORE_RADIUS * 1.28, CORE_RADIUS * 1.28, 1, 16);
    const cladMaterial = new THREE.MeshStandardMaterial({
      color: COLOR.cladding, transparent: true, opacity: 0.16, roughness: 0.4,
      side: THREE.DoubleSide,
    });
    this.cores = [];
    this.claddings = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const core = new THREE.Mesh(coreGeometry, coreMaterial);
      const clad = new THREE.Mesh(cladGeometry, cladMaterial);
      this.cores.push(core);
      this.claddings.push(clad);
    }

    this.rays = COLOR.rays.map((color) => makeRayLine(color));
    this.marks = [];
    const markGeometry = new THREE.SphereGeometry(0.11, 10, 8);
    const markMaterial = new THREE.MeshBasicMaterial({ color: COLOR.mark });
    this.normals = [];
    for (let i = 0; i < MAX_RAY_POINTS - 2; i++) {
      const mesh = new THREE.Mesh(markGeometry, markMaterial);
      this.marks.push(mesh);
      this.normals.push(new GuideLine(COLOR.normal, 0.55));
    }

    this.barCritical = makeBar(COLOR.barCritical);
    this.barCount = makeBar(COLOR.barCount);
    this.barLoss = makeBar(COLOR.barLoss);
    this.barCritical.position.set(-8.6, -4.6, 0);
    this.barCount.position.set(-7.3, -4.6, 0);
    this.barLoss.position.set(-6, -4.6, 0);
    this.axis = new GuideLine(COLOR.guide, 0.3);

    this.root.add(
      ...this.cores, ...this.claddings,
      ...this.rays.map((r) => r.object),
      ...this.marks,
      ...this.normals.map((n) => n.object),
      this.barCritical, this.barCount, this.barLoss, this.axis.object,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-11, -7, -7),
      new THREE.Vector3(11, 8, 7),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  #buildGeometry() {
    const { fiber, rays } = this.optics;
    for (let i = 0; i < SEGMENTS; i++) {
      const start = fiberPoint(fiber, fiber.length * i / SEGMENTS);
      const end = fiberPoint(fiber, fiber.length * (i + 1) / SEGMENTS);
      const angle = Math.atan2(end.y - start.y, end.x - start.x);
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      for (const mesh of [this.cores[i], this.claddings[i]]) {
        mesh.position.set((start.x + end.x) / 2, (start.y + end.y) / 2, 0);
        mesh.rotation.z = angle - Math.PI / 2;
        mesh.scale.y = length * 1.03;
      }
    }

    for (const [i, hit] of rays[0].reflections.entries()) {
      this.marks[i].position.set(hit.x, hit.y, 0);
      this.normals[i].set(hit.x, hit.y, 0, hit.x + 0.9 * hit.nx, hit.y + 0.9 * hit.ny, 0);
    }
    this.axis.set(-8, -5.8, 0, 8, -5.8, 0);
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.optics = traceFiber(this.parameters);
    const lastDistance = Math.max(...this.optics.rays.map((ray) => ray.length + (ray.leak ? 1 : 0)));
    this.duration = Math.max(MAX_TIME, lastDistance / rayTravel(1, this.optics));
    this.#buildGeometry();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(this.duration, this.time + Math.max(0, dt));
    this.#sync();
    if (this.time >= this.duration) this.status = 'ended';
  }

  #drawRay(line, traced, travel) {
    const { points, leak } = traced;
    let count = 0;
    for (const point of points) {
      if (point.distance > travel) {
        const previous = points[count - 1];
        const fraction = (travel - previous.distance) / (point.distance - previous.distance);
        line.positions[count * 3] = previous.x + (point.x - previous.x) * fraction;
        line.positions[count * 3 + 1] = previous.y + (point.y - previous.y) * fraction;
        count++;
        break;
      }
      line.positions[count * 3] = point.x;
      line.positions[count * 3 + 1] = point.y;
      count++;
    }
    if (leak && travel >= leak.distance) {
      const extension = Math.min(1, travel - leak.distance);
      line.positions[count * 3] = leak.x + extension * leak.dx;
      line.positions[count * 3 + 1] = leak.y + extension * leak.dy;
      count++;
    }
    line.geometry.attributes.position.needsUpdate = true;
    line.geometry.setDrawRange(0, count);
  }

  #sync() {
    const travel = rayTravel(this.time, this.optics);
    const s = this.getState();
    this.reflectionCount = s.reflectionCount;
    for (const [i, traced] of this.optics.rays.entries()) this.#drawRay(this.rays[i], traced, travel);
    this.#applyView();

    const setBar = (bar, value, scale) => {
      const h = Math.max(0.02, clamp(value / scale, 0, 3.4));
      bar.scale.y = h;
      bar.position.y = -4.6 + h / 2;
    };
    setBar(this.barCritical, s.criticalAngle, 90);
    setBar(this.barCount, s.reflectionCount, 4);
    setBar(this.barLoss, s.transmitted, 1);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    for (const clad of this.claddings) clad.visible = this.view.cladding;
    for (let i = 0; i < this.rays.length; i++) this.rays[i].object.visible = this.view.rayPaths && i < this.optics.rays.length;
    for (let i = 0; i < this.marks.length; i++) {
      this.marks[i].visible = this.view.reflectionMarks && i < this.reflectionCount;
      this.normals[i].object.visible = this.view.normals && i < this.reflectionCount;
    }
  }

  getState() {
    const s = computeState(this.time, this.parameters, this.optics);
    return Object.freeze({ t: this.time, ...s });
  }
}

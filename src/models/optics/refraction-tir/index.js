import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  SWEEP_DURATION,
  createRefractionState,
  criticalAngle,
  fresnel,
  isTotalReflection,
  lightSpeed,
  refractionAngle,
  stepRefraction,
  toRadians,
} from './physics.js';

const RAY_LENGTH = 3.3;
const SLAB = { width: 7.6, depth: 3.2, height: 3.0 };
const UP = new THREE.Vector3(0, 1, 0);

const COLOR = {
  incident: 0xfbbf24,
  reflected: 0xf59e0b,
  refracted: 0x38bdf8,
  normal: 0x94a3b8,
  slab: 0x60a5fa,
  arc: 0x0f766e,
  point: 0xe2e8f0,
};

export default class RefractionTirModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { normal: true, arcs: true, slab: true };
  }

  /** 建一根光束：单位长度圆柱，沿给定方向摆放 */
  #makeBeam(color) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 1, 10),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    this.root.add(mesh);
    return mesh;
  }

  #setBeam(mesh, from, direction, length) {
    const dir = new THREE.Vector3(direction.x, direction.y, direction.z).normalize();
    mesh.position.set(
      from.x + (dir.x * length) / 2,
      from.y + (dir.y * length) / 2,
      from.z + (dir.z * length) / 2,
    );
    mesh.quaternion.setFromUnitVectors(UP, dir);
    mesh.scale.set(1, length, 1);
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.slab = new THREE.Mesh(
      new THREE.BoxGeometry(SLAB.width, SLAB.height, SLAB.depth),
      new THREE.MeshStandardMaterial({
        color: COLOR.slab, transparent: true, opacity: 0.16, roughness: 0.1, metalness: 0.05,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.slab.position.y = -SLAB.height / 2;

    // 上层介质（光密→光疏时这里才是玻璃）
    this.upperSlab = new THREE.Mesh(
      new THREE.BoxGeometry(SLAB.width, SLAB.height, SLAB.depth),
      new THREE.MeshStandardMaterial({
        color: COLOR.slab, transparent: true, opacity: 0.12, roughness: 0.1, metalness: 0.05,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.upperSlab.position.y = SLAB.height / 2;

    this.interfacePlane = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(
          new Float32Array([
            -SLAB.width / 2, 0, -SLAB.depth / 2, -SLAB.width / 2, 0, SLAB.depth / 2,
            -SLAB.width / 2, 0, SLAB.depth / 2, SLAB.width / 2, 0, SLAB.depth / 2,
            SLAB.width / 2, 0, SLAB.depth / 2, SLAB.width / 2, 0, -SLAB.depth / 2,
            SLAB.width / 2, 0, -SLAB.depth / 2, -SLAB.width / 2, 0, -SLAB.depth / 2,
          ]),
          3,
        ),
      ),
      new THREE.LineBasicMaterial({ color: 0xcbd5e1 }),
    );

    this.incident = this.#makeBeam(COLOR.incident);
    this.reflected = this.#makeBeam(COLOR.reflected);
    this.refracted = this.#makeBeam(COLOR.refracted);

    this.normal = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -2.6, 0), new THREE.Vector3(0, 2.6, 0)]),
      new THREE.LineDashedMaterial({ color: COLOR.normal, dashSize: 0.14, gapSize: 0.1 }),
    );
    this.normal.computeLineDistances();

    this.arc = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(22 * 2 * 2 * 3), 3)),
      new THREE.LineBasicMaterial({ color: COLOR.arc, transparent: true, opacity: 0.9 }),
    );
    this.arc.frustumCulled = false;

    this.hitPoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.point }),
    );

    this.root.add(
      this.slab, this.upperSlab, this.interfacePlane, this.incident, this.reflected, this.refracted,
      this.normal, this.arc, this.hitPoint,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createRefractionState();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    stepRefraction(this.state, dt);
    this.#sync();
  }

  #sync() {
    const incidence = this.state.incidence;
    const theta1 = toRadians(incidence);
    const theta2Deg = refractionAngle(incidence, this.parameters);
    const theta2 = theta2Deg === null ? 0 : toRadians(theta2Deg);
    const { reflectance, transmittance } = fresnel(incidence, this.parameters);

    const origin = { x: 0, y: 0, z: 0 };
    const incidentDir = { x: Math.sin(theta1), y: -Math.cos(theta1), z: 0 };
    const reflectedDir = { x: Math.sin(theta1), y: Math.cos(theta1), z: 0 };

    // 入射光从左上射入
    this.#setBeam(this.incident, {
      x: origin.x - incidentDir.x * RAY_LENGTH,
      y: origin.y - incidentDir.y * RAY_LENGTH,
      z: 0,
    }, incidentDir, RAY_LENGTH);
    this.incident.material.opacity = 0.95;

    this.#setBeam(this.reflected, origin, reflectedDir, RAY_LENGTH);
    this.reflected.material.opacity = 0.3 + reflectance * 0.62;

    const totalReflection = theta2Deg === null;
    this.refracted.visible = !totalReflection;
    if (!totalReflection) {
      this.#setBeam(this.refracted, origin, { x: Math.sin(theta2), y: -Math.cos(theta2), z: 0 }, RAY_LENGTH);
      this.refracted.material.opacity = 0.28 + transmittance * 0.66;
      this.refracted.material.color.setHex(COLOR.refracted);
    }

    this.normal.visible = this.view.normal;
    this.slab.visible = this.view.slab;
    this.upperSlab.visible = this.view.slab;
    // 介质浓度：折射率越高，色调越深
    this.slab.material.opacity = 0.05 + (this.parameters.index2 - 1) * 0.22;
    this.upperSlab.material.opacity = 0.05 + (this.parameters.index1 - 1) * 0.22;
    this.hitPoint.visible = true;

    // 角度弧：法线到入射光、法线到折射光
    this.arc.visible = this.view.arcs;
    if (this.view.arcs) {
      const steps = 22;
      const attribute = this.arc.geometry.attributes.position;
      let vertex = 0;
      const writeArc = (angle, radius, xSign, ySign) => {
        for (let i = 0; i < steps; i++) {
          for (const j of [i, i + 1]) {
            const a = angle * j / steps;
            attribute.setXYZ(vertex++, xSign * Math.sin(a) * radius, ySign * Math.cos(a) * radius, 0);
          }
        }
      };
      // 入射光在法线左侧；全反射时不绘制不存在的折射角。
      writeArc(theta1, 0.85, -1, 1);
      if (!totalReflection) writeArc(theta2, 0.62, 1, -1);
      attribute.needsUpdate = true;
      this.arc.geometry.setDrawRange(0, vertex);
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const incidence = this.state.incidence;
    const refraction = refractionAngle(incidence, this.parameters);
    const { reflectance, transmittance } = fresnel(incidence, this.parameters);
    const critical = criticalAngle(this.parameters);
    return Object.freeze({
      t: this.time,
      incidence,
      refraction: refraction ?? Number.NaN,
      deviation: refraction === null ? Number.NaN : Math.abs(incidence - refraction),
      reflectance: reflectance * 100,
      transmittance: transmittance * 100,
      critical: critical ?? 0,
      totalReflection: isTotalReflection(incidence, this.parameters) ? 1 : 0,
      relativeIndex: this.parameters.index2 / this.parameters.index1,
      speedInMedium: lightSpeed(this.parameters.index2) / 1e8,
      sinRatio: refraction === null || incidence < 0.5
        ? this.parameters.index1 / this.parameters.index2
        : Math.sin(toRadians(refraction)) / Math.sin(toRadians(incidence)),
      progress: Math.min(100, (this.state.t / SWEEP_DURATION) * 100),
    });
  }
}

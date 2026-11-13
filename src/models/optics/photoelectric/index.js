import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  SWEEP_DURATION,
  createPhotoelectricState,
  emits,
  frequencyOf,
  lightColor,
  maxElectronSpeed,
  maxKineticEv,
  photonEnergyEv,
  photocurrent,
  stepPhotoelectric,
  stoppingVoltage,
  thresholdWavelength,
} from './physics.js';

const TUBE = { length: 5.4, radius: 1.05 };
const CATHODE_X = -1.9;
const ANODE_X = 1.9;
const ELECTRONS = 46;

const COLOR = {
  glass: 0xa5b4fc,
  cathode: 0xcbd5e1,
  anode: 0x94a3b8,
  electron: 0x22d3ee,
  meter: 0x0f766e,
  needle: 0xdb3a5c,
};

export default class PhotoelectricModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { electrons: true, lightBeam: true };
    this.particles = [];
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.tube = new THREE.Mesh(
      new THREE.CylinderGeometry(TUBE.radius, TUBE.radius, TUBE.length, 28, 1, true),
      new THREE.MeshStandardMaterial({
        color: COLOR.glass, roughness: 0.1, metalness: 0.05,
        transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.tube.rotation.z = Math.PI / 2;

    this.cathode = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.5, 1.5),
      new THREE.MeshStandardMaterial({ color: COLOR.cathode, roughness: 0.35, metalness: 0.6 }),
    );
    this.cathode.position.x = CATHODE_X;

    this.anode = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.5, 1.5),
      new THREE.MeshStandardMaterial({ color: COLOR.anode, roughness: 0.45, metalness: 0.5 }),
    );
    this.anode.position.x = ANODE_X;

    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.5, 2.4, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.25 }),
    );
    this.beam.rotation.z = Math.PI / 2;
    this.beam.position.set(CATHODE_X - 1.3, 0, 0);

    // 微安表：底座 + 表盘 + 指针
    this.meterBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.1, 24),
      new THREE.MeshStandardMaterial({ color: COLOR.meter, roughness: 0.5 }),
    );
    this.meterBase.rotation.x = Math.PI / 2;
    this.meterBase.position.set(0, -2.0, 0.6);
    this.needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.34, 0.02),
      new THREE.MeshBasicMaterial({ color: COLOR.needle }),
    );
    this.needle.position.set(0, -1.86, 0.66);

    this.electronPool = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshBasicMaterial({ color: COLOR.electron }),
      ELECTRONS,
    );
    this.electronPool.frustumCulled = false;
    this.dummy = new THREE.Object3D();

    this.root.add(this.tube, this.cathode, this.anode, this.beam, this.meterBase, this.needle, this.electronPool);
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createPhotoelectricState();
    this.time = 0;
    this.particles = [];
    for (let i = 0; i < ELECTRONS; i++) {
      this.particles.push(this.#spawn(Math.random()));
    }
    this.#sync();
  }

  #spawn(progress = 0) {
    return {
      x: CATHODE_X + 0.12 + progress * (ANODE_X - CATHODE_X - 0.2),
      y: (Math.random() - 0.5) * 1.1,
      z: (Math.random() - 0.5) * 1.1,
      vy: (Math.random() - 0.5) * 0.5,
      vz: (Math.random() - 0.5) * 0.5,
    };
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepPhotoelectric(this.state, dt);

    const parameters = this.parameters;
    const emitting = emits(this.state.wavelength, parameters.workFunction);
    const speed = maxElectronSpeed(this.state.wavelength, parameters.workFunction);
    // 速率映射到场景：越快的电子飞得越利索
    const sceneSpeed = THREE.MathUtils.clamp(0.4 + speed / 1.6e6, 0.4, 3.2);

    for (const particle of this.particles) {
      if (!emitting) {
        particle.x = CATHODE_X + 0.12;
        continue;
      }
      particle.x += sceneSpeed * dt;
      particle.y += particle.vy * dt * 0.35;
      particle.z += particle.vz * dt * 0.35;
      if (particle.x > ANODE_X) {
        const respawn = this.#spawn(0);
        particle.x = respawn.x;
        particle.y = respawn.y;
        particle.z = respawn.z;
      }
    }
    this.#sync();
  }

  #sync() {
    const parameters = this.parameters;
    const wavelength = this.state.wavelength;
    const emitting = emits(wavelength, parameters.workFunction);
    const rgb = lightColor(wavelength);
    const color = new THREE.Color(rgb.r, rgb.g, rgb.b);
    this.beam.material.color.copy(color);
    this.beam.material.opacity = this.view.lightBeam ? 0.12 + parameters.relativeIntensity * 0.045 : 0;
    this.beam.visible = this.view.lightBeam;

    this.electronPool.visible = this.view.electrons;
    if (this.view.electrons) {
      this.particles.forEach((particle, index) => {
        this.dummy.position.set(particle.x, particle.y, particle.z);
        this.dummy.scale.setScalar(emitting ? 1 : 0.0001);
        this.dummy.updateMatrix();
        this.electronPool.setMatrixAt(index, this.dummy.matrix);
      });
      this.electronPool.instanceMatrix.needsUpdate = true;
    }

    // 指针偏转角度 ∝ 光电流
    const current = photocurrent(wavelength, parameters.workFunction, parameters.relativeIntensity);
    const normalized = THREE.MathUtils.clamp(current / 12, 0, 1);
    this.needle.rotation.z = (0.7 - normalized * 1.4) * 1;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const parameters = this.parameters;
    const wavelength = this.state.wavelength;
    const workFunction = parameters.workFunction;
    return Object.freeze({
      t: this.time,
      wavelength,
      frequency: frequencyOf(wavelength) / 1e14,
      photonEnergy: photonEnergyEv(wavelength),
      maxKinetic: maxKineticEv(wavelength, workFunction),
      stoppingVoltage: stoppingVoltage(wavelength, workFunction),
      threshold: thresholdWavelength(workFunction),
      current: photocurrent(wavelength, workFunction, parameters.relativeIntensity),
      emitting: emits(wavelength, workFunction) ? 1 : 0,
      workFunction,
      progress: Math.min(100, (this.state.t / SWEEP_DURATION) * 100),
    });
  }
}

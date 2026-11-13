import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import {
  PROBE_DURATION,
  brightCount,
  createDoubleSlitState,
  fringeProfile,
  fringeSpacing,
  intensityAt,
  orderAt,
  pathDifference,
  stepDoubleSlit,
  wavelengthToRgb,
} from './physics.js';

const SCREEN = 3.0;
const SCREEN_X = 3.2;
const SLIT_PLATE = { height: 3.0, thickness: 0.12, depth: 3.0 };
const COLOR = {
  plate: 0x64748b,
  screen: 0x0b1220,
  source: 0xdb3a5c,
  probe: 0x0f766e,
};

export default class DoubleSlitModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.view = { fringes: true, wavefronts: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // 挡板：上下两块留出双缝
    this.plateTop = new THREE.Mesh(
      new THREE.BoxGeometry(SLIT_PLATE.thickness, 1.25, SLIT_PLATE.depth),
      new THREE.MeshStandardMaterial({ color: COLOR.plate, roughness: 0.6, metalness: 0.3 }),
    );
    this.plateTop.position.set(0, 0.85, 0);
    this.plateBottom = new THREE.Mesh(
      new THREE.BoxGeometry(SLIT_PLATE.thickness, 1.25, SLIT_PLATE.depth),
      new THREE.MeshStandardMaterial({ color: COLOR.plate, roughness: 0.6, metalness: 0.3 }),
    );
    this.plateBottom.position.set(0, -0.85, 0);
    this.plateMiddle = new THREE.Mesh(
      new THREE.BoxGeometry(SLIT_PLATE.thickness, 0.28, SLIT_PLATE.depth),
      new THREE.MeshStandardMaterial({ color: COLOR.plate, roughness: 0.6, metalness: 0.3 }),
    );

    // 屏：深色底板 + 叠加的彩色条纹面
    this.screenBack = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN, SCREEN),
      new THREE.MeshBasicMaterial({ color: COLOR.screen, side: THREE.DoubleSide }),
    );
    this.screenBack.rotation.y = Math.PI / 2;
    this.screenBack.position.set(SCREEN_X + 0.02, 0, 0);

    this.fringeGeometry = new THREE.PlaneGeometry(SCREEN, SCREEN, 1, 240);
    this.fringeGeometry.rotateY(Math.PI / 2);
    this.fringes = new THREE.Mesh(
      this.fringeGeometry,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    );
    this.fringes.position.set(SCREEN_X, 0, 0);

    // 光源
    this.source = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 12),
      new THREE.MeshBasicMaterial({ color: COLOR.source }),
    );
    this.source.position.set(-2.6, 0, 0);

    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.16, 2.6, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: COLOR.source, transparent: true, opacity: 0.22 }),
    );
    this.beam.rotation.z = Math.PI / 2;
    this.beam.position.set(-1.3, 0, 0);

    // 探针：贴在屏上随扫描上下移动
    this.probe = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.022, 8, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.probe }),
    );
    this.probe.position.set(SCREEN_X + 0.06, 0, 0);
    this.probe.rotation.y = Math.PI / 2;

    this.root.add(
      this.plateTop, this.plateBottom, this.plateMiddle,
      this.screenBack, this.fringes, this.source, this.beam, this.probe,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createDoubleSlitState();
    this.time = 0;

    // 双缝间距映射成中间的缝宽（视觉上随参数变化）
    const gapUnits = THREE.MathUtils.clamp(0.18 + this.parameters.slitSeparation * 0.5, 0.14, 0.62);
    this.plateTop.position.y = 0.85 + gapUnits / 2;
    this.plateBottom.position.y = -0.85 - gapUnits / 2;
    this.plateMiddle.scale.y = Math.max(0.2, 1.7 - gapUnits);
    this.plateMiddle.position.y = 0;

    this.#paintFringes();
    this.#sync();
  }

  /** 用顶点色把干涉条纹画到屏上 */
  #paintFringes() {
    const profile = fringeProfile(this.parameters, this.parameters.screenWidth / 1000, 240);
    const position = this.fringeGeometry.attributes.position;
    const colors = new Float32Array(position.count * 3);
    const rgb = wavelengthToRgb(this.parameters.wavelength);

    for (let i = 0; i < position.count; i++) {
      // 顶点 y ∈ [-SCREEN/2, SCREEN/2]，映射到屏幕位置
      const y = position.getY(i);
      const u = (y + SCREEN / 2) / SCREEN;
      const sample = profile[Math.min(profile.length - 1, Math.round(u * (profile.length - 1)))];
      const intensity = this.view.fringes ? sample.intensity : 0;
      colors[i * 3] = rgb.r * intensity;
      colors[i * 3 + 1] = rgb.g * intensity;
      colors[i * 3 + 2] = rgb.b * intensity;
    }
    this.fringeGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepDoubleSlit(this.state, this.parameters, dt);
    this.#sync();
  }

  #sync() {
    const width = this.parameters.screenWidth / 1000;
    const u = THREE.MathUtils.clamp(this.state.probeY / width + 0.5, 0, 1);
    this.probe.position.y = (u - 0.5) * SCREEN;
    this.probe.visible = this.view.fringes;
    this.source.visible = this.view.wavefronts;
    this.beam.visible = this.view.wavefronts;
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) {
      this.#paintFringes();
      this.#sync();
    }
  }

  getState() {
    if (!this.state) return super.getState();
    const parameters = this.parameters;
    const width = parameters.screenWidth / 1000;
    const y = this.state.probeY;
    return Object.freeze({
      t: this.time,
      probeY: y * 1000,
      intensity: intensityAt(y, parameters) * 100,
      pathDifference: pathDifference(y, parameters) * 1e9,
      order: orderAt(y, parameters),
      fringeSpacing: fringeSpacing(parameters) * 1000,
      brightCount: brightCount(parameters, width),
      wavelength: parameters.wavelength,
      slitSeparation: parameters.slitSeparation,
      screenDistance: parameters.screenDistance,
      progress: Math.min(100, (this.state.t / PROBE_DURATION) * 100),
    });
  }
}

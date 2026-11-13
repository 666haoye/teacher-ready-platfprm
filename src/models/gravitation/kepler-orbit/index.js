import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow, swapGeometry } from '../../../utils/render.js';
import {
  createOrbitState,
  orbitPolyline,
  sectorPoints,
  stepOrbit,
} from './physics.js';

/** 1 AU 对应的场景单位 */
const SCENE = 5;
/** 演示用慢放：1 秒 ≈ 0.15 年，否则一年一圈的行星会一闪而过 */
const YEARS_PER_SECOND = 0.15;
const SECTOR_SEGMENTS = 40;

const COLOR = {
  sun: 0xffd166,
  sunHalo: 0xffb703,
  planet: 0x3b82f6,
  orbit: 0x94a3b8,
  emptyFocus: 0x94a3b8,
  sector: 0x6366f1,
  perihelion: 0xf59e0b,
  aphelion: 0x14b8a6,
  velocity: 0x15803d,
  radius: 0xfbbf24,
};

/** 扇形：实时更新的三角扇（用 3×segments 个顶点拼三角形，避免索引反复重建） */
class SectorFan {
  constructor(color, { segments = SECTOR_SEGMENTS, opacity = 0.24, height = 0.02 } = {}) {
    this.segments = segments;
    this.height = height;
    this.positions = new Float32Array(segments * 9);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.object = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.object.frustumCulled = false;
  }

  /** points: [{x,y}...]，第 0 个是太阳，后续是弧上的点 */
  update(points) {
    const array = this.positions;
    for (let i = 0; i < this.segments; i++) {
      const a = points[0];
      const b = points[i + 1];
      const c = points[i + 2];
      const offset = i * 9;
      array[offset] = a.x * SCENE;
      array[offset + 1] = this.height;
      array[offset + 2] = a.y * SCENE;
      array[offset + 3] = b.x * SCENE;
      array[offset + 4] = this.height;
      array[offset + 5] = b.y * SCENE;
      array[offset + 6] = c.x * SCENE;
      array[offset + 7] = this.height;
      array[offset + 8] = c.y * SCENE;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}

export default class KeplerOrbitModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.elapsed = 0;
    this.sweepSpan = 0.1;    // 实时扇形覆盖的轨道相位（以周期为单位）
    this.view = { sweep: true, equalArea: true, orbit: true, velocity: true, radius: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 太阳：核心球 + 两层加色光晕 + 点光源 ——
    this.sun = new THREE.Group();
    this.sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 32, 24),
      new THREE.MeshStandardMaterial({ color: COLOR.sun, emissive: COLOR.sun, emissiveIntensity: 0.85, roughness: 0.35 }),
    );
    this.sunHalos = [0.6, 0.92, 1.28].map((radius, index) => new THREE.Mesh(
      new THREE.SphereGeometry(radius, 24, 18),
      new THREE.MeshBasicMaterial({
        color: COLOR.sunHalo,
        transparent: true,
        opacity: 0.2 - index * 0.055,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    ));
    this.sunLight = new THREE.PointLight(COLOR.sunHalo, 2.4, 26, 2);
    this.sun.add(this.sunCore, ...this.sunHalos, this.sunLight);

    this.planet = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 24, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.planet, roughness: 0.45, metalness: 0.15, emissive: 0x1e3a8a, emissiveIntensity: 0.35 }),
    );

    this.orbit = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLOR.orbit, transparent: true, opacity: 0.85 }),
    );

    // 空焦点：椭圆另一个焦点，教材强调「太阳只在一个焦点上」
    this.emptyFocus = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.025, 8, 32),
      new THREE.MeshBasicMaterial({ color: COLOR.emptyFocus, transparent: true, opacity: 0.9 }),
    );
    this.emptyFocus.rotation.x = Math.PI / 2;

    this.radiusLine = new GuideLine(COLOR.radius, 0.6);
    this.sweep = new SectorFan(COLOR.sector, { opacity: 0.26 });
    this.perihelionSector = new SectorFan(COLOR.perihelion, { opacity: 0.3 });
    this.aphelionSector = new SectorFan(COLOR.aphelion, { opacity: 0.3 });
    this.equalAreaGroup = new THREE.Group();
    this.equalAreaGroup.add(this.perihelionSector.object, this.aphelionSector.object);

    this.arrows = { velocity: new VectorArrow(COLOR.velocity) };

    this.root.add(
      this.sun,
      this.planet,
      this.orbit,
      this.emptyFocus,
      this.radiusLine.object,
      this.sweep.object,
      this.equalAreaGroup,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createOrbitState(this.parameters);
    this.elapsed = 0;
    this.#buildOrbit();
    this.#buildEqualArea();
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed) return;
    const step = dt * YEARS_PER_SECOND;
    this.elapsed += step;
    stepOrbit(this.state, step);
    this.time = this.elapsed;
    this.#sync();
  }

  /** 轨道线 + 空焦点位置（随 a、e 变化） */
  #buildOrbit() {
    const { elements } = this.state;
    const points = orbitPolyline(elements, 256).map(
      (point) => new THREE.Vector3(point.x * SCENE, 0, point.y * SCENE),
    );
    swapGeometry(this.resources, this.orbit, new THREE.BufferGeometry().setFromPoints(points));
    // 椭圆中心在 −a·e 处，另一个焦点在 −2a·e
    this.emptyFocus.position.set(-2 * elements.focalDistance * SCENE, 0, 0);
  }

  /** 等面积对照：近日点与远日点各取同样长的一段时间 */
  #buildEqualArea() {
    const { elements } = this.state;
    const span = elements.period * 0.12;
    this.perihelionSector.update(sectorPoints(elements, 0, span, SECTOR_SEGMENTS));
    this.aphelionSector.update(sectorPoints(elements, elements.period * 0.5, elements.period * 0.5 + span, SECTOR_SEGMENTS));
  }

  #sync() {
    const { elements, x, y } = this.state;
    const { period } = elements;

    this.planet.position.set(x * SCENE, 0.15, y * SCENE);

    const start = this.elapsed - this.sweepSpan * period;
    this.sweep.update(sectorPoints(elements, start, this.elapsed, SECTOR_SEGMENTS));

    this.radiusLine.set(0, 0.06, 0, this.planet.position.x, 0.06, this.planet.position.z);

    // 速度方向：对 (a(cosE−e), b·sinE) 求时间导数
    const dEdt = (2 * Math.PI) / period / (1 - elements.e * Math.cos(this.state.eccentricAnomaly));
    const vx = -elements.a * Math.sin(this.state.eccentricAnomaly) * dEdt;
    const vy = elements.b * Math.cos(this.state.eccentricAnomaly) * dEdt;
    const speedRef = Math.sqrt(elements.mu / elements.periapsis);
    this.arrows.velocity.set(
      { x: this.planet.position.x, y: 0.55, z: this.planet.position.z },
      { x: vx, y: 0, z: vy },
      0.55 + (this.state.speed / speedRef) * 1.0,
    );

  }

  #applyView() {
    this.orbit.visible = this.view.orbit;
    this.emptyFocus.visible = this.view.orbit;
    this.radiusLine.object.visible = this.view.radius;
    this.sweep.object.visible = this.view.sweep;
    this.equalAreaGroup.visible = this.view.equalArea;
    this.arrows.velocity.object.visible = this.view.velocity;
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
      t: this.elapsed,
      radius: s.r,
      speed: s.speedKmS,
      omega: s.omega,
      area: s.areal * this.elapsed,
      areal: s.areal,
      period: s.elements.period,
      eccentricity: s.elements.e,
      periapsis: s.elements.periapsis,
      apoapsis: s.elements.apoapsis,
    });
  }
}

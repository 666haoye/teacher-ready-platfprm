import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  angleRad,
  createState,
  footOnPlane,
  landTimeOf,
  maxDistanceOf,
  stateAt,
  stepState,
} from './physics.js';

const COLOR = {
  ball: 0x1e9e50,
  slope: 0x9fb0c2,
  platform: 0xc3ccd4,
  vx: 0x1db954,
  vy: 0xe0a825,
  trail: 0x1e9e50,
  family: 0x64748b,
  landing: 0xdb3a5c,
  farthest: 0x7c3aed,
  guide: 0x2563eb,
  normal: 0xc2410c,
};

const SLOPE_LENGTH = 9;      // 场景单位，几何固定不随参数重建
const FAMILY_POINTS = 180;   // 对照轨迹族每条线的预分配点数

export default class InclineProjectileModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.scale = 1;
    this.strobeInterval = 0.1;
    this.lastStrobe = 0;
    this.view = { velocityVectors: true, trail: true, strobe: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // —— 立体斜面（带厚度的长板，绕 Z 轴倾斜）+ 抛出平台 ——
    this.slope = new THREE.Mesh(
      new THREE.BoxGeometry(SLOPE_LENGTH, 0.22, 2.0),
      new THREE.MeshStandardMaterial({ color: COLOR.slope, roughness: 0.85, metalness: 0.05 }),
    );
    this.slopeEdge = new THREE.Mesh(
      new THREE.BoxGeometry(SLOPE_LENGTH, 0.05, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x4b6076 }),
    );
    this.platform = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.12, 1.2),
      new THREE.MeshStandardMaterial({ color: COLOR.platform, roughness: 0.8 }),
    );
    this.launchMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x334155 }),
    );
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 24, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.ball, roughness: 0.35, metalness: 0.08 }),
    );

    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 900, opacity: 0.6 });
    this.strobe = new StrobePool({ color: COLOR.ball, count: 150, radius: 0.065 });

    // 对照轨迹族：两条固定缓冲的 Line，reset 时只改顶点数组与 drawRange
    this.family = [0.6, 1.25].map((ratio) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FAMILY_POINTS * 3), 3));
      geometry.setDrawRange(0, 0);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
        color: COLOR.family, transparent: true, opacity: 0.7,
      }));
      line.frustumCulled = false;
      return { ratio, line };
    });

    this.landing = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.landing }),
    );
    this.farthest = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 14, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.farthest }),
    );

    this.arrowX = new VectorArrow(COLOR.vx);
    this.arrowY = new VectorArrow(COLOR.vy);
    this.velocityArrows = new THREE.Group();
    this.velocityArrows.add(this.arrowX.object, this.arrowY.object);
    this.guideDisp = new GuideLine(COLOR.guide, 0.45);       // 抛出点 → 球（位移矢量）
    this.guideNormal = new GuideLine(COLOR.normal, 0.6);      // 球 → 斜面垂足
    this.guideVelocity = new GuideLine(0xdb3a5c, 0.85);       // 落点处速度方向
    this.guideDisplacement = new GuideLine(0x0f766e, 0.85);   // 落点处位移方向（沿斜面）

    this.root.add(
      this.slope, this.slopeEdge, this.platform, this.launchMark, this.ball,
      this.trail.object, this.strobe.group,
      ...this.family.map((item) => item.line),
      this.landing, this.farthest,
      this.velocityArrows,
      this.guideDisp.object, this.guideNormal.object,
      this.guideVelocity.object, this.guideDisplacement.object,
    );

    // 取景包围盒固定：所有对象都被归一化到 ±10 场景单位内
    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-14, -12, -4),
      new THREE.Vector3(14, 12, 4),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { speed, angle, acceleration, strobeInterval } = this.parameters;
    this.strobeInterval = Math.max(0.01, strobeInterval);
    this.lastStrobe = 0;
    this.state = createState(this.parameters);

    const theta = angleRad(angle);
    const landing = landTimeOf(this.parameters);
    const xLand = speed * landing;
    const yLand = 0.5 * acceleration * landing * landing;
    // 物理量 → 场景单位：让最长边始终占 6 个单位，任何参数组合都能完整入画
    this.scale = 6 / Math.max(xLand, yLand, 1e-3);

    // 斜面板只改旋转与位置，不重建几何
    this.slope.rotation.z = -theta;
    this.slope.position.set((SLOPE_LENGTH / 2) * Math.cos(theta), -(SLOPE_LENGTH / 2) * Math.sin(theta), 0);
    this.slopeEdge.rotation.z = -theta;
    this.slopeEdge.position.set(
      (SLOPE_LENGTH / 2) * Math.cos(theta) + 0.13 * Math.sin(theta),
      -(SLOPE_LENGTH / 2) * Math.sin(theta) + 0.13 * Math.cos(theta),
      1.02,
    );
    this.platform.position.set(-0.42, 0.17, 0);
    this.launchMark.position.set(0, 0, 0);

    // 落点、最远点与两条角度辅助线（落点速度方向 vs 位移方向）
    const lx = xLand * this.scale;
    const ly = -yLand * this.scale;
    const impact = stateAt(landing, this.parameters);
    const vLen = Math.hypot(impact.vx, impact.vy) || 1;
    this.landing.position.set(lx, ly, 0);
    this.landing.rotation.z = -theta;
    const half = stateAt(landing / 2, this.parameters);
    this.farthest.position.set(half.x * this.scale, -half.y * this.scale, 0);
    this.guideDisplacement.set(lx, ly, 0, lx + 2.2 * Math.cos(theta), ly - 2.2 * Math.sin(theta), 0);
    this.guideVelocity.set(lx, ly, 0, lx + 2.2 * (impact.vx / vLen), ly - 2.2 * (impact.vy / vLen), 0);

    // 对照轨迹族：同一缩放、不同初速度，展示落在同一斜面上的轨迹族
    for (const item of this.family) {
      const params = { ...this.parameters, speed: speed * item.ratio };
      const familyLanding = landTimeOf(params);
      const array = item.line.geometry.attributes.position.array;
      for (let i = 0; i < FAMILY_POINTS; i++) {
        const p = stateAt((i / (FAMILY_POINTS - 1)) * familyLanding, params);
        array[i * 3] = p.x * this.scale;
        array[i * 3 + 1] = -p.y * this.scale;
        array[i * 3 + 2] = 0;
      }
      item.line.geometry.attributes.position.needsUpdate = true;
      item.line.geometry.setDrawRange(0, FAMILY_POINTS);
    }

    this.trail.reset();
    this.strobe.reset();
    this.#applyView();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    stepState(this.state, this.parameters, dt);
    this.time = this.state.t;
    this.#sync();
    if (this.state.landed) this.status = 'ended';
  }

  #sync() {
    const s = this.state;
    const x = s.x * this.scale;
    const y = -s.y * this.scale;
    this.ball.position.set(x, y, 0);

    const vMax = Math.max(this.parameters.speed, Math.abs(s.vy), 1e-6);
    this.arrowX.set(this.ball.position, { x: 1, y: 0, z: 0 }, 0.7 + 1.5 * (s.vx / vMax));
    if (s.vy) {
      this.arrowY.set(this.ball.position, { x: 0, y: -1, z: 0 }, 0.7 + 1.5 * (Math.abs(s.vy) / vMax));
    } else {
      this.arrowY.hide();
    }

    this.trail.push({ x, y, z: 0 });
    if (s.t - this.lastStrobe >= this.strobeInterval - 1e-9) {
      this.strobe.push({ x, y, z: 0 });
      this.lastStrobe = s.t;
    }

    const foot = footOnPlane(s.x, s.y, this.parameters.angle);
    this.guideDisp.set(0, 0, 0, x, y, 0);
    this.guideNormal.set(x, y, 0, foot.x * this.scale, -foot.y * this.scale, 0);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  #applyView() {
    this.velocityArrows.visible = this.view.velocityVectors;
    this.trail.object.visible = this.view.trail;
    this.strobe.group.visible = this.view.strobe;
    for (const item of this.family) item.line.visible = this.view.trail;
    const guides = this.view.guides;
    this.guideDisp.object.visible = guides;
    this.guideNormal.object.visible = guides;
    this.guideVelocity.object.visible = guides;
    this.guideDisplacement.object.visible = guides;
    this.landing.visible = guides;
    this.farthest.visible = guides;
  }

  getState() {
    const s = this.state;
    if (!s) return super.getState();
    return Object.freeze({
      t: this.time,
      x: s.x,
      y: s.y,
      vx: s.vx,
      vy: s.vy,
      V: s.V,
      tanTheta: s.tanTheta,
      tanAlpha: s.tanAlpha,
      distance: s.distance,
      landTime: s.landTime,
    });
  }
}

/** 供教学文案与调试使用：最远距离的理论值 */
export { maxDistanceOf };

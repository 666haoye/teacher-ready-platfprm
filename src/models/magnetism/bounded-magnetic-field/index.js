import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow } from '../../../utils/render.js';
import {
  FIELD_HALF_HEIGHT,
  SAMPLE_COUNT,
  VISUAL_DURATION,
  buildTrajectory,
  deflectionAt,
  insideField,
  realOrbitRadius,
  sceneRadius,
} from './physics.js';

const COLOR = {
  field: 0x2563eb,
  boundary: 0x1d4ed8,
  marker: 0x3b82f6,
  center: 0xdb3a5c,
  entry: 0x0f766e,
  exit: 0xc2410c,
  construction: 0x64748b,
  velocity: 0x15803d,
};
const BEAM_COLORS = [0xf59e0b, 0x10b981, 0x3b82f6, 0xa855f7, 0xef4444, 0x06b6d4, 0xeab308];
const MAX_BEAMS = 7;
const GRID = { cols: 11, rows: 9, spanX: 8, spanY: 6 };

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(value) ? value : lo));

export default class BoundedMagneticFieldModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.beams = [];
    this.primary = null;
    this.realR = 1;
    this.focusSpread = 0;
    this.view = { fieldMarkers: true, construction: true, trajectories: true, velocityVectors: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // —— 三维磁场区域：圆盘（按 shape 缩放）/ 平行条带，两者都预建，只切 visible ——
    this.fieldDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: COLOR.field, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    this.fieldDisc.rotation.x = Math.PI / 2;
    this.fieldStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2 * FIELD_HALF_HEIGHT, 0.28),
      new THREE.MeshStandardMaterial({ color: COLOR.field, transparent: true, opacity: 0.16, depthWrite: false }),
    );

    // 圆形边界轮廓（单位圆，reset 时按 R 缩放）
    const circlePoints = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      circlePoints.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
    }
    this.boundaryCircle = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(circlePoints),
      new THREE.LineBasicMaterial({ color: COLOR.boundary }),
    );
    // 条带边界轮廓（4 条边，8 个端点，reset 时只改顶点数组）
    this.boundaryStrip = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3)),
      new THREE.LineBasicMaterial({ color: COLOR.boundary }),
    );
    this.boundaryStrip.frustumCulled = false;

    // 磁场方向点阵（× 记号用圆环表示），场区外的实例缩放为 0
    this.fieldMarkers = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.045, 0.014, 6, 12),
      new THREE.MeshBasicMaterial({ color: COLOR.marker, transparent: true, opacity: 0.42 }),
      GRID.cols * GRID.rows,
    );
    this.fieldMarkers.frustumCulled = false;
    this.dummy = new THREE.Object3D();

    // 7 条粒子与 7 条预分配轨迹线
    this.particles = [];
    this.trajectories = [];
    for (let i = 0; i < MAX_BEAMS; i++) {
      const color = BEAM_COLORS[i];
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 16, 12),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.35 }),
      );
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SAMPLE_COUNT * 3), 3));
      geometry.setDrawRange(0, 0);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 }));
      line.frustumCulled = false;
      this.particles.push(ball);
      this.trajectories.push(line);
    }

    // —— 「一定圆心、二定半径、三定时间」的作图辅助线 ——
    this.centerMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.center }),
    );
    this.entryMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 10),
      new THREE.MeshBasicMaterial({ color: COLOR.entry }),
    );
    this.exitMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.045, 8, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.exit }),
    );
    this.guidePerp = new GuideLine(COLOR.construction, 0.75);     // 入射速度垂线：入射点 → 圆心
    this.guideRadius = new GuideLine(0xdb3a5c, 0.8);               // 圆心 → 粒子（半径）
    this.guideChord = new GuideLine(0x0f766e, 0.55);               // 入射点 → 出射点（弦）
    this.guideMidperp = new GuideLine(COLOR.construction, 0.55);   // 弦中点 → 圆心（中垂线）
    this.arrowVelocity = new VectorArrow(COLOR.velocity);

    this.root.add(
      this.fieldDisc, this.fieldStrip,
      this.boundaryCircle, this.boundaryStrip, this.fieldMarkers,
      ...this.particles, ...this.trajectories,
      this.centerMark, this.entryMark, this.exitMark,
      this.guidePerp.object, this.guideRadius.object,
      this.guideChord.object, this.guideMidperp.object,
      this.arrowVelocity.object,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-12, -10, -4),
      new THREE.Vector3(12, 10, 4),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { shape, beamCount } = this.parameters;
    const R = sceneRadius(this.parameters);
    const isCircle = shape !== 'strip';
    const count = Math.round(clamp(beamCount, 1, MAX_BEAMS));

    this.realR = realOrbitRadius(this.parameters);
    this.fieldDisc.visible = isCircle;
    this.fieldDisc.scale.set(R, 1, R);
    this.fieldStrip.visible = !isCircle;
    this.fieldStrip.scale.set(R, 1, 1);
    this.boundaryCircle.scale.set(R, R, 1);

    // 条带轮廓的四条边
    const stripArray = this.boundaryStrip.geometry.attributes.position.array;
    const hw = R / 2;
    const hh = FIELD_HALF_HEIGHT;
    const edges = [
      [-hw, -hh, hw, -hh], [hw, -hh, hw, hh],
      [hw, hh, -hw, hh], [-hw, hh, -hw, -hh],
    ];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      stripArray.set([e[0], e[1], 0, e[2], e[3], 0], i * 6);
    }
    this.boundaryStrip.geometry.attributes.position.needsUpdate = true;

    // 点阵：只保留落在场区内的实例
    let index = 0;
    for (let row = 0; row < GRID.rows; row++) {
      for (let col = 0; col < GRID.cols; col++) {
        const px = -GRID.spanX / 2 + (GRID.spanX * col) / (GRID.cols - 1);
        const py = -GRID.spanY / 2 + (GRID.spanY * row) / (GRID.rows - 1);
        const visible = insideField(px, py, this.parameters);
        this.dummy.position.set(px, py, -0.55);
        this.dummy.scale.setScalar(visible ? 1 : 0);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.fieldMarkers.setMatrixAt(index++, this.dummy.matrix);
      }
    }
    this.fieldMarkers.instanceMatrix.needsUpdate = true;

    // 预计算每条光束的完整轨迹；主光束取中间一条用于观测量
    this.beams = [];
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < MAX_BEAMS; i++) {
      const trajectory = buildTrajectory(this.parameters, i, count);
      this.beams.push(trajectory);
      const array = this.trajectories[i].geometry.attributes.position.array;
      for (let k = 0; k < SAMPLE_COUNT; k++) {
        array[k * 3] = trajectory.positions[k * 5];
        array[k * 3 + 1] = trajectory.positions[k * 5 + 1];
        array[k * 3 + 2] = 0;
      }
      this.trajectories[i].geometry.attributes.position.needsUpdate = true;
      this.trajectories[i].geometry.setDrawRange(0, SAMPLE_COUNT);
      const active = i < count;
      this.particles[i].visible = active;
      if (active && trajectory.exited) {
        minY = Math.min(minY, trajectory.exit.y);
        maxY = Math.max(maxY, trajectory.exit.y);
      }
    }
    this.focusSpread = Number.isFinite(minY) && Number.isFinite(maxY) ? maxY - minY : 0;
    this.primaryIndex = Math.floor((count - 1) / 2);
    this.primary = this.beams[this.primaryIndex];

    // 作图辅助线（用主光束的入射点、圆心、出射点）
    const { entry, center, exit } = this.primary;
    this.centerMark.position.set(center.x, center.y, 0.02);
    this.entryMark.position.set(entry.x, entry.y, 0.02);
    this.exitMark.position.set(exit.x, exit.y, 0.02);
    const midX = (entry.x + exit.x) / 2;
    const midY = (entry.y + exit.y) / 2;
    this.guidePerp.set(entry.x, entry.y, 0.02, center.x, center.y, 0.02);
    this.guideChord.set(entry.x, entry.y, 0.02, exit.x, exit.y, 0.02);
    this.guideMidperp.set(midX, midY, 0.02, center.x, center.y, 0.02);

    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time = Math.min(VISUAL_DURATION, this.time + Math.max(0, dt));
    this.#sync();
    this.#applyView();
    if (this.time >= VISUAL_DURATION - 1e-9) this.status = 'ended';
  }

  #index() {
    return Math.round(clamp((this.time / VISUAL_DURATION) * (SAMPLE_COUNT - 1), 0, SAMPLE_COUNT - 1));
  }

  #sync() {
    if (!this.primary) return;
    const i = this.#index();
    for (let b = 0; b < MAX_BEAMS; b++) {
      if (!this.particles[b].visible) continue;
      const p = this.beams[b].positions;
      this.particles[b].position.set(p[i * 5], p[i * 5 + 1], 0);
    }
    const p = this.primary.positions;
    const x = p[i * 5];
    const y = p[i * 5 + 1];
    const vx = p[i * 5 + 2];
    const vy = p[i * 5 + 3];
    const { center } = this.primary;
    this.guideRadius.set(center.x, center.y, 0.02, x, y, 0.02);
    this.arrowVelocity.set({ x, y, z: 0.02 }, { x: vx, y: vy, z: 0 }, 0.9);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.primary) this.#applyView();
  }

  #applyView() {
    this.fieldMarkers.visible = this.view.fieldMarkers;
    this.boundaryCircle.visible = this.view.fieldMarkers && this.parameters.shape !== 'strip';
    this.boundaryStrip.visible = this.view.fieldMarkers && this.parameters.shape === 'strip';
    const construction = this.view.construction;
    const { entered, exited, positions } = this.primary;
    this.centerMark.visible = construction && entered;
    this.entryMark.visible = construction && entered;
    this.exitMark.visible = construction && exited;
    this.guidePerp.object.visible = construction && entered;
    this.guideRadius.object.visible = construction && positions[this.#index() * 5 + 4] === 1;
    this.guideChord.object.visible = construction && exited;
    this.guideMidperp.object.visible = construction && exited;
    for (let i = 0; i < MAX_BEAMS; i++) {
      this.trajectories[i].visible = this.view.trajectories && this.particles[i].visible;
    }
    this.arrowVelocity.object.visible = this.view.velocityVectors;
  }

  getState() {
    if (!this.primary) return super.getState();
    const i = this.#index();
    const p = this.primary.positions;
    const R = sceneRadius(this.parameters);
    return Object.freeze({
      t: this.time,
      x: p[i * 5],
      y: p[i * 5 + 1],
      vx: p[i * 5 + 2],
      vy: p[i * 5 + 3],
      speedNow: Math.hypot(p[i * 5 + 2], p[i * 5 + 3]),
      orbitRadius: this.realR,
      fieldRadius: this.realR * R,
      deflection: deflectionAt(p[i * 5 + 2]),
      chord: this.primary.extras[i * 2 + 1],
      inside: p[i * 5 + 4],
      timeInField: this.primary.extras[i * 2],
      focusSpread: this.focusSpread,
    });
  }
}

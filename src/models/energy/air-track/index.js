import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import { TRACK_LENGTH, createTrackState, energyOf, stepTrack } from './physics.js';

const RAIL_THICK = 0.12;      // 导轨厚度
const RAIL_WIDTH = 0.34;
const GLIDER = { length: 0.36, height: 0.14, width: 0.5 };
const BAR_HEIGHT = 1.4;      // 总能量柱的高度（另外两根按同一比例缩放）
const BAR_BASE_X = 2.66;      // 能量柱立在导轨低端右侧
const BAR_GAP = 0.3;
const BAR_SIZE = 0.2;

const COLOR = {
  rail: 0xc7d0da,
  railEdge: 0x8b98a6,
  glider: 0x2563eb,
  gliderTop: 0xdbe6f7,
  gate: 0x64748b,
  beam: 0xef4444,
  kinetic: 0xf59e0b,
  potential: 0x2563eb,
  total: 0x10b981,
  guide: 0x94a3b8,
};

const UP = new THREE.Vector3(0, 1, 0);

export default class AirTrackModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { energyBars: true, gates: true, velocityVector: true, guide: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.rail = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_LENGTH, RAIL_THICK, RAIL_WIDTH),
      new THREE.MeshStandardMaterial({ color: COLOR.rail, roughness: 0.35, metalness: 0.55 }),
    );

    this.caps = [0, 1].map(() => new THREE.Mesh(
      new THREE.BoxGeometry(0.04, RAIL_THICK * 1.3, RAIL_WIDTH * 1.06),
      new THREE.MeshStandardMaterial({ color: COLOR.railEdge, roughness: 0.5, metalness: 0.6 }),
    ));

    // 气孔：一排朝向轨面的小圆柱（InstancedMesh，位置在 #buildTrack 里重算）
    this.holes = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.006, 10),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }),
      46,
    );

    this.glider = new THREE.Group();
    const gliderBody = new THREE.Mesh(
      new THREE.BoxGeometry(GLIDER.length, GLIDER.height, GLIDER.width),
      new THREE.MeshStandardMaterial({ color: COLOR.glider, roughness: 0.35, metalness: 0.3 }),
    );
    // 挡光片：竖起来的薄板，经过光电门时遮断光束
    this.flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.16, 0.1),
      new THREE.MeshStandardMaterial({ color: COLOR.gliderTop, roughness: 0.6 }),
    );
    this.flag.position.set(GLIDER.length / 2 - 0.06, GLIDER.height / 2 + 0.08, 0);
    this.glider.add(gliderBody, this.flag);

    // 两个光电门：两根立柱 + 一道横跨轨面的红色光束（局部坐标，整体只做平移）
    this.gates = [];
    const postMaterial = new THREE.MeshStandardMaterial({ color: COLOR.gate, roughness: 0.6, metalness: 0.3 });
    for (let index = 0; index < 2; index++) {
      const unit = new THREE.Group();
      for (const z of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.05), postMaterial);
        post.position.set(0, 0.23, z * 0.42);
        unit.add(post);
      }
      unit.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0.46, -0.42),
          new THREE.Vector3(0, 0.46, 0.42),
        ]),
        new THREE.LineBasicMaterial({ color: COLOR.beam, transparent: true, opacity: 0.85 }),
      ));
      this.gates.push(unit);
    }

    // —— 三根能量柱：几何底面在 y=0，靠 scale.y 长高 ——
    const barGeometry = new THREE.BoxGeometry(BAR_SIZE, 1, BAR_SIZE);
    barGeometry.translate(0, 0.5, 0);
    const makeBar = (color) => new THREE.Mesh(
      barGeometry.clone(),
      new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1, emissive: color, emissiveIntensity: 0.12 }),
    );
    this.bars = {
      kinetic: makeBar(COLOR.kinetic),
      potential: makeBar(COLOR.potential),
      total: makeBar(COLOR.total),
    };
    this.bars.kinetic.position.set(BAR_BASE_X, 0, 0);
    this.bars.potential.position.set(BAR_BASE_X + BAR_GAP, 0, 0);
    this.bars.total.position.set(BAR_BASE_X + BAR_GAP * 2, 0, 0);

    // 总能量参考线（恒高虚线）：一眼看出 Ek 柱 + Ep 柱 = 这条线
    this.barBaseline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(BAR_BASE_X - 0.22, BAR_HEIGHT, 0),
        new THREE.Vector3(BAR_BASE_X + BAR_GAP * 2 + 0.22, BAR_HEIGHT, 0),
      ]),
      new THREE.LineDashedMaterial({ color: COLOR.total, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.75 }),
    );
    this.barBaseline.computeLineDistances();

    this.arrows = { velocity: new VectorArrow(COLOR.kinetic) };

    this.root.add(
      this.rail,
      ...this.caps,
      this.holes,
      this.glider,
      ...this.gates,
      this.bars.kinetic,
      this.bars.potential,
      this.bars.total,
      this.barBaseline,
      this.arrows.velocity.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createTrackState(this.parameters);
    this.#buildTrack();
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    stepTrack(this.state, this.parameters, dt);
    this.time = this.state.t;
    this.#sync();
    if (this.state.phase === 'arrived') this.status = 'ended';
  }

  /** 倾角改变后重摆导轨、气孔和两端封头 */
  #buildTrack() {
    const theta = (this.parameters.angle * Math.PI) / 180;
    const normal = new THREE.Vector3(-Math.sin(theta), Math.cos(theta), 0);
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);

    this.rail.rotation.z = theta;
    this.rail.position.set((TRACK_LENGTH / 2) * cos, (TRACK_LENGTH / 2) * sin, 0);

    const ends = [[0, 0], [TRACK_LENGTH * cos, TRACK_LENGTH * sin]];
    this.caps.forEach((cap, index) => {
      cap.rotation.z = theta;
      cap.position.set(ends[index][0], ends[index][1], 0);
    });

    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, normal);
    const offset = normal.clone().multiplyScalar(RAIL_THICK / 2 + 0.002);
    const scale = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < this.holes.count; i++) {
      const u = (TRACK_LENGTH * (i + 0.5)) / this.holes.count;
      const position = new THREE.Vector3(u * cos, u * sin, 0).add(offset);
      matrix.compose(position, quaternion, scale);
      this.holes.setMatrixAt(i, matrix);
    }
    this.holes.instanceMatrix.needsUpdate = true;

    // 光电门：位置由滑块释放点与门位比例决定
    this.state.gates.forEach((gate, index) => {
      const unit = this.gates[index];
      const u = this.state.start - gate.s;
      unit.position.set(u * cos, u * sin, 0);
      unit.rotation.z = 0;
      unit.visible = this.view.gates && u > 0.05 && u < TRACK_LENGTH - 0.02;
    });
  }

  #sync() {
    const s = this.state;
    const theta = (this.parameters.angle * Math.PI) / 180;
    const normal = { x: -Math.sin(theta), y: Math.cos(theta) };
    const u = s.start - s.s;

    // 滑块底面贴在轨面上：沿法线抬起「半个导轨 + 半个滑块」
    const lift = RAIL_THICK / 2 + GLIDER.height / 2;
    const center = {
      x: u * Math.cos(theta) + normal.x * lift,
      y: u * Math.sin(theta) + normal.y * lift,
      z: 0,
    };
    this.glider.position.set(center.x, center.y, center.z);
    this.glider.rotation.z = theta;

    const { ek, ep, total } = energyOf(s, this.parameters);
    const ratio = BAR_HEIGHT / Math.max(s.energy0, 1e-6);
    this.bars.kinetic.scale.y = Math.max(ek * ratio, 0.002);
    this.bars.potential.scale.y = Math.max(ep * ratio, 0.002);
    this.bars.total.scale.y = Math.max(total * ratio, 0.002);

    if (this.view.velocityVector) {
      this.arrows.velocity.set(
        { x: center.x, y: center.y + 0.3, z: 0.45 },
        { x: Math.cos(theta), y: Math.sin(theta), z: 0 },
        Math.max(s.v * 0.45, 0.05),
      );
    } else {
      this.arrows.velocity.hide();
    }
  }

  #applyView() {
    const visible = this.view.energyBars;
    this.bars.kinetic.visible = visible;
    this.bars.potential.visible = visible;
    this.bars.total.visible = visible;
    this.barBaseline.visible = visible && this.view.guide;
    for (const unit of this.gates) unit.visible = this.view.gates;
    this.#sync();
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView();
  }

  getState() {
    if (!this.state) return super.getState();
    const s = this.state;
    const { ek, ep, total } = energyOf(s, this.parameters);
    return Object.freeze({
      t: s.t,
      s: s.s,
      v: s.v,
      h: s.h,
      kinetic: ek,
      potential: ep,
      total,
      drift: s.energy0 > 1e-12 ? Math.abs(total - s.energy0) / s.energy0 : 0,
      vSquared: s.v * s.v,
    });
  }
}

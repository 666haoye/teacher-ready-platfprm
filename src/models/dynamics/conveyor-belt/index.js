import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, VectorArrow } from '../../../utils/render.js';
import {
  BELT_LENGTH,
  createBeltState,
  stepBelt,
} from './physics.js';

const BELT_TOP = 0.55;
const BELT_THICK = 0.1;
const BELT_DEPTH = 0.95;
const ROLLER_RADIUS = 0.2;
const BLOCK = { w: 0.36, h: 0.3, d: 0.36 };

const MARKER_COUNT = 10;             // 带面上的运动标记，用来「看见」带在跑
const SCRATCH_Z = 0;
const SCRATCH_Y = BELT_TOP + 0.006;
const VELOCITY_UNIT = 1.2;
const FORCE_UNIT = 2.6;

const COLOR = {
  belt: 0x3f4a55,
  beltEdge: 0x27313a,
  roller: 0x9aa7b2,
  leg: 0xb9c4cd,
  block: 0x9a6b3f,
  marker: 0x7fd1e8,
  scratch: 0xd6453f,
  friction: 0xe0a825,
  velocity: 0x1db954,
  beltVelocity: 0x0e7490,
};

export default class ConveyorBeltModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.beltTravel = 0;
    this.lastScratch = -1;
    this.view = { velocityVectors: true, frictionVector: true, beltMotion: true, scratch: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 机架：带面 + 两端滚筒 + 两条支腿 ——
    this.belt = new THREE.Mesh(
      new THREE.BoxGeometry(BELT_LENGTH, BELT_THICK, BELT_DEPTH),
      new THREE.MeshStandardMaterial({ color: COLOR.belt, roughness: 0.72, metalness: 0.15 }),
    );
    this.belt.position.set(BELT_LENGTH / 2, BELT_TOP - BELT_THICK / 2, 0);

    this.beltEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.belt.geometry, 24),
      new THREE.LineBasicMaterial({ color: COLOR.beltEdge, transparent: true, opacity: 0.75 }),
    );
    this.beltEdges.position.copy(this.belt.position);

    const rollerGeometry = new THREE.CylinderGeometry(ROLLER_RADIUS, ROLLER_RADIUS, BELT_DEPTH, 28);
    const rollerMaterial = new THREE.MeshStandardMaterial({ color: COLOR.roller, roughness: 0.4, metalness: 0.45 });
    this.rollers = [
      new THREE.Mesh(rollerGeometry, rollerMaterial),
      new THREE.Mesh(rollerGeometry, rollerMaterial),
    ];
    this.rollers.forEach((roller, index) => {
      roller.rotation.x = Math.PI / 2;                 // 圆柱轴线从 +Y 转到 Z，滚筒横向放置
      roller.position.set(index === 0 ? ROLLER_RADIUS : BELT_LENGTH - ROLLER_RADIUS, BELT_TOP - ROLLER_RADIUS, 0);
    });

    const legGeometry = new THREE.BoxGeometry(0.1, BELT_TOP - ROLLER_RADIUS, 0.55);
    const legMaterial = new THREE.MeshStandardMaterial({ color: COLOR.leg, roughness: 0.85 });
    this.legs = [0.85, BELT_LENGTH - 0.85].map((x) => {
      const leg = new THREE.Mesh(legGeometry, legMaterial);
      leg.position.set(x, (BELT_TOP - ROLLER_RADIUS) / 2, 0);
      return leg;
    });

    // —— 带面标记：随带速平移，直观显示「带在动、物块在追」 ——
    this.markers = [];
    const markerGeometry = new THREE.BoxGeometry(0.05, 0.014, BELT_DEPTH * 0.82);
    const markerMaterial = new THREE.MeshBasicMaterial({ color: COLOR.marker, transparent: true, opacity: 0.55 });
    for (let i = 0; i < MARKER_COUNT; i++) {
      const marker = new THREE.Mesh(markerGeometry, markerMaterial);
      marker.position.set(0, BELT_TOP + 0.004, 0);
      this.markers.push(marker);
    }

    // —— 物块 ——
    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.6 }),
    );
    this.blockEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.block.geometry, 24),
      new THREE.LineBasicMaterial({ color: 0x5d4037, transparent: true, opacity: 0.5 }),
    );

    // —— 划痕：固定在带面坐标系里，随带一起向右带走（真实痕迹就是这样移动的） ——
    this.scratchGroup = new THREE.Group();
    this.scratch = new StrobePool({ color: COLOR.scratch, count: 220, radius: 0.028 });
    this.scratchGroup.add(this.scratch.group);
    this.scratchU = [];

    this.arrows = {
      velocity: new VectorArrow(COLOR.velocity),
      beltVelocity: new VectorArrow(COLOR.beltVelocity, { opacity: 0.85 }),
      friction: new VectorArrow(COLOR.friction),
    };

    this.root.add(
      this.belt,
      this.beltEdges,
      ...this.rollers,
      ...this.legs,
      ...this.markers,
      this.block,
      this.blockEdges,
      this.scratchGroup,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createBeltState(this.parameters);
    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-FORCE_UNIT - 0.1, 0, -BELT_DEPTH / 2),
      new THREE.Vector3(BELT_LENGTH + FORCE_UNIT + 0.1, 1.2, BELT_DEPTH / 2),
    );
    this.beltTravel = 0;
    this.rollerAngle = 0;
    this.rollers.forEach((roller) => { roller.rotation.y = 0; });
    this.lastScratch = -Infinity;
    this.scratchNext = 0;
    this.scratch.reset();
    this.scratchGroup.position.x = 0;
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    const previousSlip = this.state.slip;
    const previousTime = this.state.t;
    stepBelt(this.state, this.parameters, dt);
    const elapsed = this.state.t - previousTime;
    this.time = this.state.t;
    this.beltTravel += this.parameters.beltSpeed * elapsed;
    // 带面顶部向右运动 ⇒ 滚筒绕 −Z 转，角速度 v/r
    this.rollerAngle -= (this.parameters.beltSpeed / ROLLER_RADIUS) * elapsed;
    this.rollers.forEach((roller) => { roller.rotation.y = this.rollerAngle; });
    this.#sync();
    this.#pushScratch(previousSlip);
    this.#cullScratch();
    if (this.state.phase === 'delivered') this.status = 'ended';
  }

  #sync() {
    const s = this.state;

    this.scratchGroup.position.x = this.beltTravel;

    // 带面标记循环平移
    const spacing = BELT_LENGTH / MARKER_COUNT;
    this.markers.forEach((marker, index) => {
      const raw = (index * spacing + this.beltTravel) % BELT_LENGTH;
      marker.position.x = Math.min(Math.max(raw, 0.06), BELT_LENGTH - 0.06);
    });

    this.block.position.set(s.x, BELT_TOP + BLOCK.h / 2, 0);
    this.blockEdges.position.copy(this.block.position);

    const center = { x: s.x, y: BELT_TOP + BLOCK.h + 0.02, z: 0 };
    const speedScale = VELOCITY_UNIT / Math.max(this.parameters.beltSpeed, this.parameters.initialSpeed, 1);
    const forceScale = FORCE_UNIT / Math.max(this.parameters.mass * this.parameters.gravity, 1e-6);

    if (this.view.velocityVectors) {
      this.arrows.velocity.set(center, { x: 1, y: 0, z: 0 }, Math.abs(s.v) * speedScale);
      this.arrows.beltVelocity.set(
        // 放在带面右段：与物块的速度箭头分开，不会在演示前半程互相遮挡
        { x: BELT_LENGTH - 1.9, y: BELT_TOP + 0.22, z: 0 },
        { x: 1, y: 0, z: 0 },
        this.parameters.beltSpeed * speedScale,
      );
    } else {
      this.arrows.velocity.hide();
      this.arrows.beltVelocity.hide();
    }

    if (this.view.frictionVector && s.friction > 0) {
      const dir = Math.sign(this.parameters.beltSpeed - s.v) || 1;
      this.arrows.friction.set(
        // 抬到带面上方 0.12 m 并贴近前沿：既不被物块挡住，也不会把头埋进带面
        { x: s.x, y: BELT_TOP + 0.12, z: BLOCK.d / 2 + 0.02 },
        { x: dir, y: 0, z: 0 },
        s.friction * forceScale,
      );
    } else {
      this.arrows.friction.hide();
    }
  }

  /**
   * 打划痕：痕迹固定在带面上，所以记录的是「带面坐标」x − 带累计位移。
   * 带面带着痕迹一起向右走，走到带尾就自然看不见了 —— 与真实实验一致。
   */
  #pushScratch(previousSlip) {
    const s = this.state;
    if (this.parameters.friction <= 0 || s.slip <= previousSlip + 1e-12) return;
    if (this.time - this.lastScratch < 0.02 && s.phase === 'sliding') return;
    const items = this.scratch.items;
    const dot = items[this.scratchNext];
    dot.position.set(s.x - this.beltTravel, SCRATCH_Y, SCRATCH_Z);
    dot.visible = true;
    this.scratchNext = (this.scratchNext + 1) % items.length;
    this.scratch.count = Math.min(this.scratch.count + 1, items.length);
    this.lastScratch = this.time;
  }

  /** 划痕随带面移动，超出带面两端就隐藏（对象池复用，不增删节点） */
  #cullScratch() {
    for (let i = 0; i < this.scratch.count; i++) {
      const item = this.scratch.items[i];
      const worldX = item.position.x + this.scratchGroup.position.x;
      item.visible = worldX > 0.05 && worldX < BELT_LENGTH - 0.05;
    }
  }

  #applyView() {
    this.scratchGroup.visible = this.view.scratch;
    this.markers.forEach((marker) => { marker.visible = this.view.beltMotion; });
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
      t: this.time,
      x: s.x,
      v: s.v,
      vBelt: this.parameters.beltSpeed,
      acceleration: s.a,
      frictionForce: s.friction,
      slip: s.slip,
      heat: s.heat,
    });
  }
}

import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import { createFrictionState, slipTime, stepFriction } from './physics.js';

const BLOCK = { w: 0.55, h: 0.42, d: 0.85 };
const SPRING_COILS = 18;
const WALL_X = -0.9;

const COLOR = {
  board: 0xc8b28a,
  boardEdge: 0x8a6f4a,
  block: 0x8d6e63,
  spring: 0x475569,
  scale: 0x334155,
  applied: 0x1db954,     // 拉力：绿
  friction: 0xe0a825,    // 摩擦力：琥珀
  normal: 0x3b82f6,      // 支持力：蓝
  gravity: 0xe0433c,     // 重力：红
  trace: 0xe0a825,
  transition: 0xdb3a5c,
};

const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_X_NEG = { x: -1, y: 0, z: 0 };
const AXIS_Y = { x: 0, y: 1, z: 0 };
const AXIS_Y_DOWN = { x: 0, y: -1, z: 0 };

export default class FrictionModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.view = { forceVectors: true, frictionTrace: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 长木板与端墙 ——
    this.board = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.12, 1.3),
      new THREE.MeshStandardMaterial({ color: COLOR.board, roughness: 0.9 }),
    );
    this.boardEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.board.geometry, 20),
      new THREE.LineBasicMaterial({ color: COLOR.boardEdge, transparent: true, opacity: 0.8 }),
    );
    this.wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.9, 1.3),
      new THREE.MeshStandardMaterial({ color: 0xb6c2ce, roughness: 0.85 }),
    );

    // —— 木块 ——
    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.75 }),
    );

    // —— 弹簧（锯齿线，长度随拉力实时变化） + 测力计外壳 ——
    this.springPositions = new Float32Array((SPRING_COILS * 2 + 2) * 3);
    this.spring = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.springPositions, 3)),
      new THREE.LineBasicMaterial({ color: COLOR.spring }),
    );
    this.spring.frustumCulled = false;
    this.scale = 1;
    this.scaleHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.42, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.scale, roughness: 0.5, metalness: 0.3 }),
    );
    this.scaleHousing.rotation.z = Math.PI / 2;

    // —— 摩擦痕迹与临界点标记 ——
    this.trace = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.015, 0.7),
      new THREE.MeshBasicMaterial({ color: COLOR.trace, transparent: true, opacity: 0.55 }),
    );
    this.transitionMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.17, 20),
      new THREE.MeshBasicMaterial({ color: COLOR.transition, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    this.transitionMarker.rotation.x = -Math.PI / 2;
    this.transitionMarker.visible = false;

    // —— 受力箭头 ——
    this.arrows = {
      applied: new VectorArrow(COLOR.applied),
      friction: new VectorArrow(COLOR.friction),
      normal: new VectorArrow(COLOR.normal),
      gravity: new VectorArrow(COLOR.gravity),
    };

    this.root.add(
      this.board,
      this.boardEdges,
      this.wall,
      this.block,
      this.spring,
      this.scaleHousing,
      this.trace,
      this.transitionMarker,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { boardLength } = this.parameters;
    this.state = createFrictionState();
    this.time = 0;

    this.scale = Math.min(1, 11 / (boardLength + 2));
    this.root.scale.setScalar(this.scale);
    this.root.position.x = -(boardLength / 2 + 0.4) * this.scale;

    this.board.scale.x = boardLength;
    this.board.position.set(boardLength / 2, 0, 0);
    this.boardEdges.scale.x = boardLength;
    this.boardEdges.position.copy(this.board.position);
    this.wall.position.set(WALL_X, 0.45, 0);
    this.scaleHousing.position.set(WALL_X + 0.24, 0.32, 0);

    this.trace.visible = false;
    this.trace.scale.x = 0.001;
    this.transitionMarker.visible = false;
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepFriction(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.finished) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const { mass, gravity } = this.parameters;
    const normal = mass * gravity;

    this.block.position.set(state.x, BLOCK.h / 2 + 0.06, 0);

    // 弹簧：从测力计出口连到木块左侧面
    const startX = WALL_X + 0.45;
    const endX = state.x - BLOCK.w / 2;
    const amplitude = Math.min(0.12, Math.max(0.03, (endX - startX) / 26));
    const total = SPRING_COILS * 2 + 2;
    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      const x = startX + (endX - startX) * t;
      const y = 0.32 + (i % 2 === 0 ? amplitude : -amplitude) * (i > 0 && i < total - 1 ? 1 : 0);
      this.springPositions[i * 3] = x;
      this.springPositions[i * 3 + 1] = y;
      this.springPositions[i * 3 + 2] = 0;
    }
    this.spring.geometry.attributes.position.needsUpdate = true;

    // 摩擦痕迹：开始滑动后留下
    if (state.sliding && this.view.frictionTrace) {
      this.trace.visible = true;
      this.trace.scale.x = Math.max(state.x, 0.001);
      this.trace.position.set(state.x / 2, 0.068, 0);
    } else {
      this.trace.visible = false;
    }
    if (state.sliding && !this.transitionMarker.visible) {
      this.transitionMarker.position.set(state.transitionX, 0.07, 0);
      this.transitionMarker.visible = true;
    }

    if (!this.view.forceVectors) {
      for (const arrow of Object.values(this.arrows)) arrow.hide();
      return;
    }

    const origin = { x: state.x, y: BLOCK.h / 2 + 0.06, z: 0 };
    const forceScale = 1.25 / Math.max(normal, Math.abs(state.applied), Math.abs(state.friction), 1);
    this.arrows.gravity.set(origin, AXIS_Y_DOWN, normal * forceScale);
    this.arrows.normal.set(origin, AXIS_Y, normal * forceScale);
    this.arrows.applied.set(origin, AXIS_X, state.applied * forceScale);
    this.arrows.friction.set(origin, AXIS_X_NEG, state.friction * forceScale);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const { mass, staticFriction, kineticFriction, gravity, pullRate, pullMax } = this.parameters;
    return Object.freeze({
      t: this.time,
      appliedForce: state.applied,
      frictionForce: state.friction,
      maxStaticForce: mass * staticFriction * gravity,
      kineticForce: mass * kineticFriction * gravity,
      normalForce: mass * gravity,
      blockX: state.x,
      blockV: state.v,
      sliding: state.sliding ? 1 : 0,
      slipTime: slipTime({ mass, staticFriction, gravity, pullRate, pullMax }),
    });
  }
}

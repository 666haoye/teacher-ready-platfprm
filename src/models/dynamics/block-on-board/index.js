import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import {
  BLOCK_HALF_WIDTH,
  BOARD_LENGTH,
  createBlockBoard,
  kineticEnergy,
  stepBlockBoard,
} from './physics.js';

const BOARD_THICK = 0.14;
const BOARD_DEPTH = 0.9;
const BLOCK = { w: 0.36, h: 0.26, d: 0.36 };

const MARK_Y = BOARD_THICK + 0.004;
const MARK_Z = BOARD_DEPTH / 2 - 0.05;  // 划痕画在板面前沿，不会被滑块压住
const FORCE_UNIT = 1.4;                 // 一个「mg」对应的箭头长度
const VELOCITY_UNIT = 2.0;              // 一个「v₀」对应的箭头长度

const COLOR = {
  board: 0xd9c6a6,
  boardEdge: 0xa08c6c,
  block: 0x8d6e63,
  mark: 0xd6453f,
  friction: 0xe0a825,
  velocity: 0x1db954,
  ground: 0x64748b,
  strobe: 0x6d5fa0,
};

export default class BlockOnBoardModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.lastStrobe = 0;
    this.strobeInterval = 0.1;
    this.view = { forceVectors: true, velocityVectors: true, mark: true, strobe: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 木板：随滑块一起平移的局部坐标系，划痕才能「钉」在板面上 ——
    this.boardGroup = new THREE.Group();
    this.board = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_LENGTH, BOARD_THICK, BOARD_DEPTH),
      new THREE.MeshStandardMaterial({ color: COLOR.board, roughness: 0.82 }),
    );
    // 几何体以中心为原点，平移后使木板左端恰好落在 group 的 x=0
    this.board.position.set(BOARD_LENGTH / 2, BOARD_THICK / 2, 0);
    this.boardEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.board.geometry, 24),
      new THREE.LineBasicMaterial({ color: COLOR.boardEdge, transparent: true, opacity: 0.85 }),
    );
    this.boardEdges.position.copy(this.board.position);
    this.boardGroup.add(this.board, this.boardEdges);

    this.block = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK.w, BLOCK.h, BLOCK.d),
      new THREE.MeshStandardMaterial({ color: COLOR.block, roughness: 0.55 }),
    );
    this.blockEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.block.geometry, 24),
      new THREE.LineBasicMaterial({ color: 0x5d4037, transparent: true, opacity: 0.55 }),
    );
    this.boardGroup.add(this.block, this.blockEdges);

    // 划痕：板面坐标系里的一条红线，长度 = 相对滑动路程 Δs
    this.mark = new TrailLine({ color: COLOR.mark, maxPoints: 2000, opacity: 0.9 });
    this.boardGroup.add(this.mark.object);

    // —— 力与速度矢量：都画在世界坐标里，方向对比更直观 ——
    this.arrows = {
      frictionBlock: new VectorArrow(COLOR.friction),
      frictionBoard: new VectorArrow(COLOR.friction, { opacity: 0.75 }),
      velocityBlock: new VectorArrow(COLOR.velocity),
      velocityBoard: new VectorArrow(COLOR.velocity, { opacity: 0.7 }),
      ground: new VectorArrow(COLOR.ground, { opacity: 0.8 }),
    };

    this.strobe = new StrobePool({ color: COLOR.strobe, count: 160, radius: 0.045 });

    this.root.add(
      this.boardGroup,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
      this.strobe.group,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createBlockBoard(this.parameters);
    this.lastStrobe = 0;
    this.mark.reset();
    this.strobe.reset();
    this.#sync();
    this.#applyView();
    this.#pushStrobe();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepBlockBoard(this.state, this.parameters, dt);
    this.#sync();
    this.#pushStrobe();
    if (['stopped', 'fallen', 'exit'].includes(this.state.phase)) this.status = 'ended';
  }

  /** 把物理状态同步到场景：木板平移、滑块相对位置、划痕、四个矢量 */
  #sync() {
    const s = this.state;
    const { massBlock, gravity, friction } = this.parameters;

    this.boardGroup.position.x = s.xBoard;
    this.block.position.set(s.xBlock - s.xBoard, BOARD_THICK + BLOCK.h / 2, 0);
    this.blockEdges.position.copy(this.block.position);

    // 划痕：以滑块左端在板面上的轨迹为准，随相对滑动向右延伸
    if (this.view.mark && s.slip > 0) {
      this.mark.push({ x: s.xBlock - s.xBoard - BLOCK_HALF_WIDTH, y: MARK_Y, z: MARK_Z });
    }

    // 箭头起点刻意避开实体：埋在滑块里的箭头在投屏上等于没有
    const blockTop = { x: s.xBlock, y: BOARD_THICK + BLOCK.h + 0.05, z: 0 };
    const blockFace = { x: s.xBlock, y: BOARD_THICK + 0.03, z: BLOCK.d / 2 + 0.04 };
    const boardFront = { x: s.xBoard + BOARD_LENGTH * 0.22, y: BOARD_THICK + 0.03, z: BOARD_DEPTH / 2 - 0.06 };
    const boardBack = { x: s.xBlock, y: BOARD_THICK + 0.03, z: -BLOCK.d / 2 - 0.04 };

    const weight = Math.max(massBlock * gravity, 1e-6);
    const forceScale = FORCE_UNIT / Math.max(weight, s.friction, s.groundForce);
    const speedScale = VELOCITY_UNIT / Math.max(Math.abs(this.parameters.initialSpeed), 0.5);

    const vRel = s.vBlock - s.vBoard;
    const sliding = Math.abs(vRel) > 1e-6;

    if (this.view.forceVectors && sliding && friction > 0) {
      const dir = Math.sign(vRel);
      // 一对作用力与反作用力：画在接触点前后两侧，方向相反、长度相等
      this.arrows.frictionBlock.set(blockFace, { x: -dir, y: 0, z: 0 }, s.friction * forceScale);
      this.arrows.frictionBoard.set(boardBack, { x: dir, y: 0, z: 0 }, s.friction * forceScale);
    } else {
      this.arrows.frictionBlock.hide();
      this.arrows.frictionBoard.hide();
    }

    if (this.view.velocityVectors) {
      this.arrows.velocityBlock.set(blockTop, { x: Math.sign(s.vBlock) || 1, y: 0, z: 0 }, Math.abs(s.vBlock) * speedScale);
      this.arrows.velocityBoard.set(boardFront, { x: Math.sign(s.vBoard) || 1, y: 0, z: 0 }, Math.abs(s.vBoard) * speedScale);
    } else {
      this.arrows.velocityBlock.hide();
      this.arrows.velocityBoard.hide();
    }

    // 地面摩擦：只有木板确实在动、且 μ地 > 0 时才画，避免课堂上的视觉噪音
    if (this.view.forceVectors && s.groundForce > 1e-6 && Math.abs(s.vBoard) > 1e-6) {
      // 画在板底与地面的接触线上，和画在板面上的板速度箭头分开，避免同一处两根箭头打架
      const groundLine = { x: s.xBoard + BOARD_LENGTH * 0.5, y: 0.03, z: BOARD_DEPTH / 2 + 0.05 };
      this.arrows.ground.set(groundLine, { x: -Math.sign(s.vBoard), y: 0, z: 0 }, s.groundForce * forceScale);
    } else {
      this.arrows.ground.hide();
    }
  }

  #pushStrobe() {
    if (!this.view.strobe) return;
    if (this.time - this.lastStrobe < this.strobeInterval - 1e-9) return;
    this.strobe.push({ x: this.state.xBlock, y: BOARD_THICK + 0.005, z: -MARK_Z });
    this.lastStrobe = this.time;
  }

  #applyView() {
    this.mark.object.visible = this.view.mark;
    this.strobe.group.visible = this.view.strobe;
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
      vBlock: s.vBlock,
      vBoard: s.vBoard,
      aBlock: s.aBlock,
      aBoard: s.aBoard,
      slip: s.slip,
      heat: s.heat,
      kinetic: kineticEnergy(s, this.parameters),
      frictionForce: s.friction,
      groundForce: s.groundForce,
    });
  }
}

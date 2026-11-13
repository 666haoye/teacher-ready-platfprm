import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import { createTubeState, freeFallTime, stepTube } from './physics.js';

const TUBE_RADIUS = 0.42;
const TUBE_HEIGHT_UNITS = 3.1;      // 玻璃管在世界坐标中的高度
const COIN_RADIUS = 0.11;
const ARROW_SCALE = 0.16;           // 速度(m/s) → 箭头长度

const COLOR = {
  glass: 0xcfe3f2,
  glassEdge: 0x8fb3cc,
  cap: 0x64748b,
  base: 0x94a3b8,
  coin: 0xd9a441,
  coinEdge: 0x8a6a1f,
  feather: 0xe8e3d9,
  featherEdge: 0x9c9484,
  velocity: 0x7c3aed,
  ground: 0xe9eef4,
  ruler: 0x64748b,
};

const AXIS_Y_DOWN = { x: 0, y: -1, z: 0 };

export default class FreeFallTubeModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.strobeInterval = 0.08;
    this.view = { velocityVectors: true, strobe: true, trail: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.ground = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.6, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: COLOR.base, roughness: 0.9 }),
    );
    this.ground.position.y = -0.06;

    // —— 玻璃管：侧壁 + 顶盖阀门 + 底座 ——
    this.tubeWall = new THREE.Mesh(
      new THREE.CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, 1, 40, 1, true),
      new THREE.MeshStandardMaterial({
        color: COLOR.glass,
        transparent: true,
        opacity: 0.28,
        roughness: 0.05,
        metalness: 0.1,
        side: THREE.DoubleSide,
      }),
    );
    this.tubeEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.tubeWall.geometry, 20),
      new THREE.LineBasicMaterial({ color: COLOR.glassEdge, transparent: true, opacity: 0.9 }),
    );
    this.valve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.3, 16),
      new THREE.MeshStandardMaterial({ color: COLOR.cap, roughness: 0.5, metalness: 0.4 }),
    );
    this.valve.position.y = 0.2;

    // —— 硬币与羽毛 ——
    this.coin = new THREE.Mesh(
      new THREE.CylinderGeometry(COIN_RADIUS, COIN_RADIUS, 0.035, 28),
      new THREE.MeshStandardMaterial({ color: COLOR.coin, roughness: 0.35, metalness: 0.75 }),
    );
    this.coin.rotation.x = Math.PI / 2.4;

    this.feather = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: COLOR.featherEdge, roughness: 0.8 }),
    );
    const vane = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 14, 10),
      new THREE.MeshStandardMaterial({ color: COLOR.feather, roughness: 0.95 }),
    );
    vane.scale.set(0.35, 1, 1.5);
    vane.position.y = 0.09;
    this.feather.add(shaft, vane);

    this.arrowCoin = new VectorArrow(COLOR.velocity);
    this.arrowFeather = new VectorArrow(COLOR.velocity);
    this.coin.add(this.arrowCoin.object);
    this.feather.add(this.arrowFeather.object);

    this.strobeCoin = new StrobePool({ color: COLOR.coin, count: 120, radius: 0.06 });
    this.strobeFeather = new StrobePool({ color: COLOR.featherEdge, count: 200, radius: 0.05 });
    this.trailCoin = new TrailLine({ color: COLOR.coin, maxPoints: 900, opacity: 0.7 });
    this.trailFeather = new TrailLine({ color: COLOR.featherEdge, maxPoints: 2400, opacity: 0.8 });

    // —— 管侧刻度尺（0.5 m 一格） ——
    const rulerPoints = [];
    for (let i = 0; i <= 8; i++) {
      const y = (i / 8) * TUBE_HEIGHT_UNITS;
      const half = i % 2 === 0 ? 0.16 : 0.09;
      rulerPoints.push(TUBE_RADIUS + 0.06, y, 0, TUBE_RADIUS + 0.06 + half, y, 0);
    }
    this.ruler = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rulerPoints, 3)),
      new THREE.LineBasicMaterial({ color: COLOR.ruler, transparent: true, opacity: 0.8 }),
    );

    this.root.add(
      this.ground,
      this.tubeWall,
      this.tubeEdges,
      this.valve,
      this.coin,
      this.feather,
      this.strobeCoin.group,
      this.strobeFeather.group,
      this.trailCoin.object,
      this.trailFeather.object,
      this.ruler,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { height, gravity, strobeInterval } = this.parameters;
    this.strobeInterval = strobeInterval;
    this.state = createTubeState({ height, gravity });
    this.time = 0;

    // 管高随参数自适应：管顶恒在 y = TUBE_HEIGHT_UNITS/2，底部落在底座上
    this.scale = TUBE_HEIGHT_UNITS / Math.max(height, 0.2);
    this.tubeWall.scale.y = this.scale;
    this.tubeEdges.scale.y = this.scale;
    this.tubeWall.position.y = (TUBE_HEIGHT_UNITS / 2) * this.scale;
    this.tubeEdges.position.y = this.tubeWall.position.y;
    this.valve.position.y = TUBE_HEIGHT_UNITS * this.scale + 0.12;
    this.ruler.scale.y = this.scale;
    this.ruler.position.y = 0;

    this.strobeCoin.reset();
    this.strobeFeather.reset();
    this.trailCoin.reset();
    this.trailFeather.reset();
    this.lastCoinStrobe = 0;
    this.lastFeatherStrobe = 0;
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepTube(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.bothLanded) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const toUnits = (meters) => meters * this.scale;

    // 硬币偏左、羽毛偏右，避免相互遮挡
    this.coin.position.set(-0.14, toUnits(state.coinY) + COIN_RADIUS * 0.4, 0);
    this.feather.position.set(0.16, toUnits(state.featherY), 0);

    if (this.view.velocityVectors) {
      this.arrowCoin.set({ x: 0, y: 0, z: 0 }, AXIS_Y_DOWN, state.coinV * ARROW_SCALE);
      this.arrowFeather.set({ x: 0, y: 0, z: 0 }, AXIS_Y_DOWN, state.featherV * ARROW_SCALE);
    } else {
      this.arrowCoin.hide();
      this.arrowFeather.hide();
    }

    if (!state.coinLanded && state.t - this.lastCoinStrobe >= this.strobeInterval - 1e-9) {
      this.strobeCoin.push(this.coin.position);
      this.lastCoinStrobe = state.t;
    }
    if (!state.featherLanded && state.t - this.lastFeatherStrobe >= this.strobeInterval - 1e-9) {
      this.strobeFeather.push(this.feather.position);
      this.lastFeatherStrobe = state.t;
    }
    if (!state.coinLanded) this.trailCoin.push(this.coin.position);
    if (!state.featherLanded) this.trailFeather.push(this.feather.position);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.strobeCoin.group.visible = this.view.strobe;
    this.strobeFeather.group.visible = this.view.strobe;
    this.trailCoin.object.visible = this.view.trail;
    this.trailFeather.object.visible = this.view.trail;
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const { height, gravity, air } = this.parameters;
    return Object.freeze({
      t: this.time,
      coinY: state.coinY,
      featherY: state.featherY,
      coinV: state.coinV,
      featherV: state.featherV,
      vacuumTime: freeFallTime(height, gravity),
      landingGap: state.bothLanded ? Math.abs(state.featherTime - state.coinTime) : 0,
      airMode: air ? 1 : 0,
    });
  }
}

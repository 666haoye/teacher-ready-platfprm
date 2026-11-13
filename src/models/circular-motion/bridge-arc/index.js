import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { TrailLine, VectorArrow, swapGeometry } from '../../../utils/render.js';
import { createBridgeState, criticalSpeed, stepBridge, surfaceAt } from './physics.js';

const DECK_WIDTH = 5.2;      // 桥面宽（z 方向）
const DECK_THICK = 0.55;     // 桥体厚度
const CAR_LENGTH = 4.0;
const CAR_WIDTH = 1.78;
const WHEEL_RADIUS = 0.32;
const FORCE_UNIT = 1.7;      // 一个「mg」对应的箭头长度
const VELOCITY_UNIT = 1.9;   // 参考速度（10 m/s）对应的箭头长度
const VELOCITY_REF = 10;

const COLOR = {
  deckSide: 0xb2bcc7,
  road: 0x4b5563,
  centerline: 0xf8fafc,
  car: 0xdfe6ee,
  cabin: 0x334155,
  wheel: 0x1f2937,
  gravity: 0xe0433c,
  normal: 0x2563eb,
  centripetal: 0xf59e0b,
  velocity: 0x15803d,
  trail: 0xd94f45,
};

export default class BridgeArcModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.wheelSpin = 0;
    this.view = { forceVectors: true, velocityVector: true, trail: true, centerline: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.deckMaterials = [
      new THREE.MeshStandardMaterial({ color: COLOR.deckSide, roughness: 0.92, metalness: 0.02 }),
      new THREE.MeshStandardMaterial({ color: COLOR.road, roughness: 0.85, metalness: 0.02 }),
    ];
    this.deck = new THREE.Mesh(new THREE.BufferGeometry(), this.deckMaterials);

    this.centerline = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: COLOR.centerline, dashSize: 0.55, gapSize: 0.45, transparent: true, opacity: 0.85 }),
    );

    // —— 汽车：车厢 + 车顶 + 四个轮子（轮轴沿 z，滚动用子网格自身旋转）——
    this.car = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: COLOR.car, roughness: 0.4, metalness: 0.25 });
    const cabinMaterial = new THREE.MeshStandardMaterial({ color: COLOR.cabin, roughness: 0.25, metalness: 0.4 });
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: COLOR.wheel, roughness: 0.9 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(CAR_LENGTH, 0.62, CAR_WIDTH), bodyMaterial);
    body.position.y = 0.72;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.54, CAR_WIDTH - 0.2), cabinMaterial);
    cabin.position.set(-0.25, 1.3, 0);

    this.wheels = [];
    for (const [x, z] of [[1.3, 1], [1.3, -1], [-1.3, 1], [-1.3, -1]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, WHEEL_RADIUS, (CAR_WIDTH / 2 - 0.06) * z);
      pivot.rotation.x = Math.PI / 2;   // 圆柱轴由 y 转到 z
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.16, 20), wheelMaterial);
      pivot.add(wheel);
      this.wheels.push(wheel);
      this.car.add(pivot);
    }
    this.car.add(body, cabin);

    this.arrows = {
      gravity: new VectorArrow(COLOR.gravity),
      normal: new VectorArrow(COLOR.normal),
      centripetal: new VectorArrow(COLOR.centripetal),
      velocity: new VectorArrow(COLOR.velocity),
    };
    this.trail = new TrailLine({ color: COLOR.trail, maxPoints: 900, opacity: 0.75 });

    this.root.add(
      this.deck,
      this.centerline,
      this.car,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
      this.trail.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createBridgeState(this.parameters);
    this.wheelSpin = 0;
    this.trail.reset();
    this.#buildDeck();
    this.#sync();
    this.#applyView();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    const state = this.state;

    stepBridge(state, this.parameters, dt);
    this.time = state.t;

    const surface = surfaceAt(state.geometry, state.x, this.parameters.concave);
    this.wheelSpin += (state.speed / WHEEL_RADIUS) * dt;
    for (const wheel of this.wheels) wheel.rotation.y = -this.wheelSpin;
    this.car.rotation.z = state.phase === 'airborne' ? 0 : Math.atan(surface.slope);

    if (this.view.trail && state.phase === 'airborne') {
      this.trail.push({ x: state.x, y: state.y + 0.05, z: 0 });
    }

    this.#sync();

    if (state.phase === 'landed' || state.x > state.geometry.halfLength + state.geometry.approach) {
      this.status = 'ended';
    }
  }

  /** 桥面：把剖面曲线挤出成有厚度的桥体（侧面 = 混凝土，顶面 = 沥青） */
  #buildDeck() {
    const { geometry } = this.state;
    const { concave } = this.parameters;
    const x0 = -(geometry.halfLength + geometry.approach + 1.6);
    const x1 = -x0;
    const samples = 200;

    const top = [];
    for (let i = 0; i <= samples; i++) {
      const x = x0 + ((x1 - x0) * i) / samples;
      top.push([x, surfaceAt(geometry, x, concave).y]);
    }

    // 底边：凸形桥按「填土到地面」处理（平底，看起来是一座土丘），
    // 凹形桥则沿路面等厚下沉 —— 若两种都用平底，凹形会与路面自交，三角化失败。
    const bottom = top.map(([x, y]) => [x, Math.min(y, 0) - DECK_THICK]);

    const shape = new THREE.Shape();
    shape.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i++) shape.lineTo(top[i][0], top[i][1]);
    for (let i = bottom.length - 1; i >= 0; i--) shape.lineTo(bottom[i][0], bottom[i][1]);
    shape.closePath();

    const deckGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: DECK_WIDTH,
      bevelEnabled: false,
      steps: 1,
    });
    deckGeometry.translate(0, 0, -DECK_WIDTH / 2);
    swapGeometry(this.resources, this.deck, deckGeometry);

    const line = [];
    for (let i = 0; i <= samples; i++) {
      const x = x0 + ((x1 - x0) * i) / samples;
      line.push(new THREE.Vector3(x, surfaceAt(geometry, x, concave).y + 0.03, 0));
    }
    swapGeometry(this.resources, this.centerline, new THREE.BufferGeometry().setFromPoints(line));
    this.centerline.computeLineDistances();
  }

  #sync() {
    const s = this.state;
    const { mass, gravity, speed } = this.parameters;
    const surface = surfaceAt(s.geometry, s.x, this.parameters.concave);

    this.car.position.set(s.x, s.y + 0.01, 0);
    if (s.phase !== 'airborne') this.car.rotation.z = Math.atan(surface.slope);

    // 力矢量画在车顶上方、并朝观察者一侧前移：既不被车身遮住，也不会埋进桥体
    const origin = { x: s.x, y: s.y + 2.05, z: 1.9 };
    const weight = Math.max(mass * gravity, 1e-6);
    const scale = FORCE_UNIT / Math.max(weight, s.normal, mass * speed ** 2 * s.kappa);
    const root = Math.hypot(1, surface.slope);
    const normalDir = { x: -surface.slope / root, y: 1 / root, z: 0 };
    const inwardSign = this.parameters.concave ? 1 : (Math.sign(surface.curvature) || -1);

    if (this.view.forceVectors) {
      this.arrows.gravity.set(origin, { x: 0, y: -1, z: 0 }, weight * scale);

      if (s.phase === 'airborne' || s.normal <= 1e-6) {
        this.arrows.normal.hide();
        this.arrows.centripetal.hide();
      } else {
        this.arrows.normal.set(origin, normalDir, Math.min(s.normal * scale, FORCE_UNIT * 2.8));
        // 向心力指向曲率中心：凸形桥在车下方、凹形桥在车上方
        const centripetal = mass * speed ** 2 * s.kappa;
        const dir = {
          x: inwardSign * normalDir.x,
          y: inwardSign * normalDir.y,
          z: 0,
        };
        this.arrows.centripetal.set(origin, dir, Math.min(centripetal * scale, FORCE_UNIT * 2.8));
      }
    } else {
      for (const arrow of Object.values(this.arrows)) arrow.hide();
    }

    if (this.view.velocityVector) {
      const tangent = { x: 1 / root, y: surface.slope / root, z: 0 };
      const vx = s.phase === 'airborne' ? s.vx : s.speed * tangent.x;
      const vy = s.phase === 'airborne' ? s.vy : s.speed * tangent.y;
      const magnitude = Math.hypot(vx, vy);
      this.arrows.velocity.set(
        { x: s.x - 1.4, y: s.y + 1.1, z: -1.5 },
        { x: vx, y: vy, z: 0 },
        Math.min((magnitude / VELOCITY_REF) * VELOCITY_UNIT, VELOCITY_UNIT * 1.6),
      );
    } else {
      this.arrows.velocity.hide();
    }
  }

  #applyView() {
    this.centerline.visible = this.view.centerline;
    this.trail.object.visible = this.view.trail;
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
      t: s.t,
      speed: s.speed,
      x: s.x,
      y: s.y,
      normal: s.normal,
      ratio: s.ratio,
      kappa: s.kappa,
      critical: criticalSpeed(this.parameters),
      flight: s.flightTime,
    });
  }
}

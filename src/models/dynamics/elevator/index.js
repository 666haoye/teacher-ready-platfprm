import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { VectorArrow } from '../../../utils/render.js';
import { apparentWeight, createElevatorState, stepElevator } from './physics.js';

const TRAVEL_UNITS = 5.4;        // 行程在世界坐标中的长度
const CAR = { w: 1.25, h: 1.0, d: 1.25 };

const COLOR = {
  shaft: 0xdbe3ea,
  shaftEdge: 0x94a3b8,
  floor: 0xb6c2ce,
  car: 0x3b82f6,
  carRoof: 0x1d4ed8,
  plate: 0x475569,
  person: 0xf59e0b,
  head: 0xfde68a,
  gravity: 0xe0433c,
  normal: 0x3b82f6,
  accel: 0x7c3aed,
  bar: 0x0f766e,
  barRef: 0xdb3a5c,
};

const AXIS_Y = { x: 0, y: 1, z: 0 };
const AXIS_Y_DOWN = { x: 0, y: -1, z: 0 };

export default class ElevatorModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.time = 0;
    this.state = null;
    this.scale = 1;
    this.view = { forceVectors: true, scaleBar: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    // —— 井道：两根立柱 + 各层楼板 ——
    this.columns = new THREE.Group();
    for (const side of [-1, 1]) {
      const column = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 1, 0.12),
        new THREE.MeshStandardMaterial({ color: COLOR.shaft, roughness: 0.85 }),
      );
      column.position.set(side * (CAR.w / 2 + 0.35), 0.5, side * (CAR.d / 2 + 0.35));
      this.columns.add(column);
    }
    this.floors = new THREE.Group();
    const floorGeometry = new THREE.BoxGeometry(CAR.w + 1.4, 0.07, CAR.d + 1.4);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: COLOR.floor, roughness: 0.9 });
    for (let i = 0; i < 5; i++) this.floors.add(new THREE.Mesh(floorGeometry, floorMaterial));

    // —— 轿厢 ——
    this.car = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(CAR.w, CAR.h, CAR.d),
      new THREE.MeshStandardMaterial({ color: COLOR.car, roughness: 0.5, transparent: true, opacity: 0.92 }),
    );
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(CAR.w * 1.04, 0.08, CAR.d * 1.04),
      new THREE.MeshStandardMaterial({ color: COLOR.carRoof, roughness: 0.5 }),
    );
    roof.position.y = CAR.h / 2 + 0.04;
    // 轿厢地板 = 体重计托板
    this.plate = new THREE.Mesh(
      new THREE.BoxGeometry(CAR.w * 0.7, 0.06, CAR.d * 0.7),
      new THREE.MeshStandardMaterial({ color: COLOR.plate, roughness: 0.6 }),
    );
    this.plate.position.y = -CAR.h / 2 + 0.03;
    this.car.add(shell, roof, this.plate);

    // —— 人（完全失重时脱离托板飘浮） ——
    this.person = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.16, 0.42, 6, 14),
      new THREE.MeshStandardMaterial({ color: COLOR.person, roughness: 0.6 }),
    );
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 18, 14),
      new THREE.MeshStandardMaterial({ color: COLOR.head, roughness: 0.55 }),
    );
    head.position.y = 0.42;
    this.person.add(body, head);

    // —— 视重指示条（高度 ∝ N/mg，1.0 处为常重力参考线） ——
    this.bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1, 0.16),
      new THREE.MeshStandardMaterial({ color: COLOR.bar, roughness: 0.5 }),
    );
    this.barRef = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.16, 0, 0),
        new THREE.Vector3(0.32, 0, 0),
      ]),
      new THREE.LineDashedMaterial({ color: COLOR.barRef, dashSize: 0.07, gapSize: 0.05 }),
    );
    this.barRef.computeLineDistances();

    // —— 受力箭头 ——
    this.arrows = {
      gravity: new VectorArrow(COLOR.gravity),
      normal: new VectorArrow(COLOR.normal),
      accel: new VectorArrow(COLOR.accel),
    };

    this.root.add(
      this.columns,
      this.floors,
      this.car,
      this.person,
      this.bar,
      this.barRef,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    const { travelHeight, gravity, mass } = this.parameters;
    this.state = createElevatorState();
    this.time = 0;

    this.scale = THREE.MathUtils.clamp(TRAVEL_UNITS / Math.max(travelHeight, 0.5), 0.4, 1.6);
    this.root.scale.setScalar(this.scale);

    // 楼层标记：每 2 m 一格（至少 4 格）
    const step = Math.max(travelHeight / 4, 0.5);
    this.floors.children.forEach((floor, i) => {
      floor.position.y = i * step;
      floor.visible = i * step <= travelHeight + 1e-6;
    });
    // 立柱拉到井道全高
    for (const column of this.columns.children) {
      column.scale.y = travelHeight + 0.6;
      column.position.y = (travelHeight + 0.6) / 2;
    }

    this.personFloat = 0;
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepElevator(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.ended) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const { mass, gravity } = this.parameters;
    const carY = state.position;

    this.car.position.y = carY;

    // 视重与飘浮量：N/mg < 1 时人逐渐脱离托板
    const normal = apparentWeight({ mass, elevatorAccel: state.accel, gravity });
    const ratio = normal / (mass * gravity);
    const targetFloat = THREE.MathUtils.clamp(1 - ratio, 0, 1) * 0.3;
    this.personFloat += (targetFloat - this.personFloat) * 0.25;
    this.person.position.set(0, carY - CAR.h / 2 + 0.09 + this.personFloat, 0);
    this.person.rotation.z = Math.sin(this.time * 1.7) * 0.06 * this.personFloat;

    // 视重指示条：基准在轿厢底板，向上生长
    const barHeight = THREE.MathUtils.clamp(ratio, 0, 1.6);
    this.bar.scale.y = Math.max(barHeight, 0.001);
    this.bar.position.set(CAR.w / 2 + 0.42, carY - CAR.h / 2 + barHeight / 2, 0);
    this.barRef.position.set(CAR.w / 2 + 0.42, carY - CAR.h / 2 + 1, 0);

    if (!this.view.forceVectors) {
      for (const arrow of Object.values(this.arrows)) arrow.hide();
      return;
    }
    this.bar.visible = this.view.scaleBar;
    this.barRef.visible = this.view.scaleBar;

    // 人身上的力：重力与支持力（画在轿厢中心前方，避免遮挡）
    const origin = { x: 0, y: carY - CAR.h / 2 + 0.55, z: CAR.d / 2 + 0.55 };
    const forceScale = 1.1 / Math.max(mass * gravity, normal, Math.abs(state.accel) * mass, 1);
    this.arrows.gravity.set(origin, AXIS_Y_DOWN, mass * gravity * forceScale);
    this.arrows.normal.set(origin, AXIS_Y, normal * forceScale);
    // 电梯加速度箭头（画在轿厢一侧）
    if (Math.abs(state.accel) > 0.01) {
      this.arrows.accel.set(
        { x: -CAR.w / 2 - 0.5, y: carY, z: 0 },
        state.accel > 0 ? AXIS_Y : AXIS_Y_DOWN,
        Math.abs(state.accel) * forceScale * mass,
      );
    } else {
      this.arrows.accel.hide();
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const { mass, gravity } = this.parameters;
    const normal = apparentWeight({ mass, elevatorAccel: state.accel, gravity });
    return Object.freeze({
      t: this.time,
      elevatorY: state.position,
      velocity: state.velocity,
      acceleration: state.accel,
      scaleReading: normal,
      weightRatio: normal / (mass * gravity),
      overweight: normal - mass * gravity,
      referenceWeight: mass * gravity,
    });
  }
}

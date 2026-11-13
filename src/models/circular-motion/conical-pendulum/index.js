import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, VectorArrow, swapGeometry } from '../../../utils/render.js';
import { createConicalState, stepConical } from './physics.js';

const PIVOT_Y = 1.45;        // 悬点离地高度（世界单位 = 米）
const BOB_RADIUS = 0.075;
const STRING_RADIUS = 0.012;
const ARROW_UNIT = 0.45;     // 一个「mg」对应的箭头长度
const UP = new THREE.Vector3(0, 1, 0);

const COLOR = {
  string: 0x6b7c88,
  bob: 0x4338ca,
  support: 0xb9c4cd,
  cone: 0x4338ca,
  orbit: 0x8b98a6,
  tension: 0x3b82f6,
  gravity: 0xe0433c,
  centripetal: 0x14b8a6,
  strobe: 0x8e6fb8,
};

export default class ConicalPendulumModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.lastStrobe = 0;
    this.strobeInterval = 0.12;
    this.view = { forceVectors: true, coneSurface: true, orbit: true, strobe: true };
  }

  async init(options) {
    await super.init(options);

    for (const config of this.definition.viewOptions ?? []) {
      this.view[config.key] = config.default;
    }

    this.root.position.y = PIVOT_Y;

    // —— 悬点：天花板托板 + 铰链球 ——
    this.support = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.05, 0.42),
      new THREE.MeshStandardMaterial({ color: COLOR.support, roughness: 0.85 }),
    );
    this.support.position.y = 0.045;
    this.pivot = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x7d8b97, roughness: 0.45, metalness: 0.45 }),
    );

    // —— 摆线：单位高圆柱，靠 scale.y 拉到 L，再用四元数转到悬点→小球方向 ——
    this.string = new THREE.Mesh(
      new THREE.CylinderGeometry(STRING_RADIUS, STRING_RADIUS, 1, 8),
      new THREE.MeshStandardMaterial({ color: COLOR.string, roughness: 0.6, metalness: 0.2 }),
    );
    this.bob = new THREE.Mesh(
      new THREE.SphereGeometry(BOB_RADIUS, 28, 20),
      new THREE.MeshStandardMaterial({ color: COLOR.bob, roughness: 0.35, metalness: 0.2 }),
    );

    // —— 圆锥面：开口圆锥，半透明，正好被摆线扫过 ——
    this.cone = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 64, 1, true),
      new THREE.MeshStandardMaterial({
        color: COLOR.cone,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
        roughness: 0.9,
      }),
    );

    this.orbit = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLOR.orbit, transparent: true, opacity: 0.6 }),
    );
    this.axis = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: COLOR.orbit, dashSize: 0.06, gapSize: 0.05, transparent: true, opacity: 0.7 }),
    );
    this.radiusGuide = new GuideLine(COLOR.orbit, 0.5);

    this.arrows = {
      gravity: new VectorArrow(COLOR.gravity),
      tension: new VectorArrow(COLOR.tension),
      centripetal: new VectorArrow(COLOR.centripetal),
    };

    this.strobe = new StrobePool({ color: COLOR.strobe, count: 240, radius: 0.032 });

    this.root.add(
      this.support,
      this.pivot,
      this.cone,
      this.string,
      this.bob,
      this.orbit,
      this.axis,
      this.radiusGuide.object,
      ...Object.values(this.arrows).map((arrow) => arrow.object),
      this.strobe.group,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createConicalState(this.parameters);
    this.lastStrobe = 0;
    this.strobe.reset();
    this.#buildGeometry();
    this.#sync();
    this.#applyView();
    this.#pushStrobe();
  }

  update(dt) {
    if (this.disposed) return;
    this.time += dt;
    stepConical(this.state, dt);
    this.#sync();
    this.#pushStrobe();
  }

  /** 圆锥面、轨迹圆、轴线、半径线随摆长与摆角重建 */
  #buildGeometry() {
    const { radius, height } = this.state;

    const cone = new THREE.ConeGeometry(Math.max(radius, 0.02), Math.max(height, 0.02), 64, 1, true);
    swapGeometry(this.resources, this.cone, cone);
    this.cone.position.y = -height / 2;   // 顶点落在悬点

    const steps = 96;
    const orbitPoints = [];
    for (let i = 0; i < steps; i++) {
      const phi = (2 * Math.PI * i) / steps;
      orbitPoints.push(new THREE.Vector3(radius * Math.cos(phi), -height, radius * Math.sin(phi)));
    }
    swapGeometry(this.resources, this.orbit, new THREE.BufferGeometry().setFromPoints(orbitPoints));

    swapGeometry(
      this.resources,
      this.axis,
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -height * 1.08, 0),
      ]),
    );
    this.axis.computeLineDistances();
  }

  #sync() {
    const s = this.state;
    const { length, mass, gravity } = this.parameters;

    const bob = new THREE.Vector3(s.x, -s.height, s.z);
    this.bob.position.copy(bob);

    this.string.position.copy(bob).multiplyScalar(0.5);
    this.string.quaternion.setFromUnitVectors(UP, bob.clone().normalize());
    this.string.scale.y = length;

    this.radiusGuide.set(0, -s.height, 0, s.x, -s.height, s.z);

    const weight = Math.max(mass * gravity, 1e-6);
    const scale = ARROW_UNIT / Math.max(weight, s.tension, s.centripetal);
    const cap = (value) => Math.min(value, ARROW_UNIT * 2.6);

    // 拉力与摆线共线，若从球心直接画会被摆线挡住；整体沿 +z 前移 0.1 m，
    // 三个矢量就落在同一张「平行于屏幕」的受力图上
    const origin = { x: bob.x, y: bob.y, z: bob.z + 0.1 };

    if (this.view.forceVectors) {
      // 三个矢量从同一点画出：重力竖直向下、拉力沿绳指向悬点、两者的合力水平指向圆心
      this.arrows.gravity.set(origin, { x: 0, y: -1, z: 0 }, weight * scale);
      this.arrows.tension.set(origin, { x: -s.x, y: s.height, z: -s.z }, cap(s.tension * scale));
      const radial = Math.hypot(s.x, s.z);
      if (radial > 1e-6) {
        this.arrows.centripetal.set(origin, { x: -s.x / radial, y: 0, z: -s.z / radial }, cap(s.centripetal * scale));
      } else {
        this.arrows.centripetal.hide();
      }
    } else {
      for (const arrow of Object.values(this.arrows)) arrow.hide();
    }
  }

  #pushStrobe() {
    if (!this.view.strobe) return;
    if (this.time - this.lastStrobe < this.strobeInterval - 1e-9) return;
    this.strobe.push({ x: this.bob.position.x, y: this.bob.position.y, z: this.bob.position.z });
    this.lastStrobe = this.time;
  }

  #applyView() {
    this.cone.visible = this.view.coneSurface;
    this.orbit.visible = this.view.orbit;
    this.axis.visible = this.view.orbit;
    this.radiusGuide.object.visible = this.view.orbit;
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
      angle: this.parameters.angle,
      radius: s.radius,
      height: s.height,
      omega: s.omega,
      period: s.period,
      speed: s.speed,
      tension: s.tension,
      centripetal: s.centripetal,
      bobX: s.x,
      bobZ: s.z,
    });
  }
}

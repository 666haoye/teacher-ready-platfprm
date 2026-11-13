import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, VectorArrow } from '../../../utils/render.js';
import {
  CONTACT_GAP,
  MAX_GAP,
  ballAcceleration,
  ballSpeed,
  coulombForce,
  createPointChargeState,
  fieldGrid,
  midpointField,
  midpointFieldDirection,
  signedCharges,
  stepPointCharge,
  systemEnergy,
} from './physics.js';

/** 1 m 对应多少场景单位 */
const SCENE_SCALE = 2;
const BALL_Y = 0.9;
const GRID = { cols: 15, rows: 9, spanX: 1.95, spanY: 1.15 };
const ARROW_WIDTH = 0.085;

const COLOR = {
  positive: 0xdb3a5c,
  negative: 0x2563eb,
  field: 0x0f766e,
  force: 0xea580c,
  probe: 0x7c3aed,
  ruler: 0xcbd5e1,
  hint: 0x94a3b8,
};

const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_X_NEG = { x: -1, y: 0, z: 0 };

export default class PointChargeFieldModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.state = null;
    this.view = { fieldGrid: true, forceVectors: true, midpoint: true };
    this.#dummy = new THREE.Object3D();
  }

  #dummy;

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    // 两个带电小球（半径随电量调整，在 reset 里重建）
    this.ballPositive = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.positive, roughness: 0.35, metalness: 0.1 }),
    );
    this.ballNegative = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 18),
      new THREE.MeshStandardMaterial({ color: COLOR.negative, roughness: 0.35, metalness: 0.1 }),
    );

    // 场强箭头阵列（单次实例化，逐帧写矩阵）
    const coneGeometry = new THREE.ConeGeometry(1, 1, 6);
    coneGeometry.translate(0, 0.5, 0);
    this.fieldArrows = new THREE.InstancedMesh(
      coneGeometry,
      new THREE.MeshBasicMaterial({ vertexColors: false }),
      GRID.cols * GRID.rows,
    );
    this.fieldArrows.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(GRID.cols * GRID.rows * 3),
      3,
    );
    this.fieldArrows.frustumCulled = false;

    // 连线 + 中点标记
    this.axisLine = new GuideLine(COLOR.hint, 0.55);
    this.midMarker = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.022, 8, 24),
      new THREE.MeshBasicMaterial({ color: COLOR.probe }),
    );
    this.midArrow = new VectorArrow(COLOR.probe);

    // 底部标尺（跨度固定，与最大可视间距一致）
    this.ruler = new GuideLine(COLOR.ruler, 0.7);
    const tickPositions = [];
    const span = MAX_GAP * SCENE_SCALE;
    for (let i = 0; i <= 8; i++) {
      const x = -span / 2 + (span * i) / 8;
      tickPositions.push(x, -1.15, 0, x, -1.32, 0);
    }
    this.rulerTicks = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(tickPositions), 3)),
      new THREE.LineBasicMaterial({ color: COLOR.ruler }),
    );
    this.ruler.set(-span / 2, -1.15, 0, span / 2, -1.15, 0);

    this.forceOnPositive = new VectorArrow(COLOR.force);
    this.forceOnNegative = new VectorArrow(COLOR.force);

    this.root.add(
      this.ballPositive,
      this.ballNegative,
      this.fieldArrows,
      this.axisLine.object,
      this.midMarker,
      this.midArrow.object,
      this.ruler.object,
      this.rulerTicks,
      this.forceOnPositive.object,
      this.forceOnNegative.object,
    );
    this.resources.track(this.root);

    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.state = createPointChargeState(this.parameters);

    const { q1, q2 } = this.parameters;
    const radius1 = 0.19 + 0.09 * Math.cbrt(q1);
    const radius2 = 0.19 + 0.09 * Math.cbrt(q2);
    this.ballPositive.scale.setScalar(radius1);
    this.ballNegative.scale.setScalar(radius2);

    // 电性决定哪一球显示为负电荷色
    const opposite = this.parameters.mode === 'opposite';
    this.ballPositive.material.color.setHex(COLOR.positive);
    this.ballNegative.material.color.setHex(opposite ? COLOR.negative : COLOR.positive);

    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended') return;
    this.time += dt;
    stepPointCharge(this.state, this.parameters, dt);
    this.#sync();
    if (this.state.finished) this.status = 'ended';
  }

  #sync() {
    const state = this.state;
    const halfGap = (state.r / 2) * SCENE_SCALE;
    const positiveX = -halfGap;
    const negativeX = halfGap;

    this.ballPositive.position.set(positiveX, BALL_Y, 0);
    this.ballNegative.position.set(negativeX, BALL_Y, 0);

    this.axisLine.set(positiveX, BALL_Y, 0, negativeX, BALL_Y, 0);

    // —— 场强箭头阵列 ——
    this.fieldArrows.visible = this.view.fieldGrid;
    if (this.view.fieldGrid) {
      const points = fieldGrid({ ...this.parameters, separation: state.r }, GRID);
      const maxMagnitude = Math.max(...points.map((p) => p.magnitude), 1e-9);
      const minMagnitude = Math.max(1e-6, maxMagnitude * 1e-4);
      const logMin = Math.log10(minMagnitude);
      const logSpan = Math.max(1e-6, Math.log10(maxMagnitude) - logMin);
      const color = new THREE.Color();

      points.forEach((point, index) => {
        const magnitude = Math.max(point.magnitude, 1e-12);
        const norm = Math.hypot(point.ex, point.ey) || 1;
        const length = 0.15 + 0.34 * THREE.MathUtils.clamp((Math.log10(magnitude) - logMin) / logSpan, 0, 1);
        this.#dummy.position.set(point.x * SCENE_SCALE, BALL_Y + point.y * SCENE_SCALE, -0.55);
        this.#dummy.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(point.ex / norm, point.ey / norm, 0),
        );
        this.#dummy.scale.set(ARROW_WIDTH, length, ARROW_WIDTH);
        this.#dummy.updateMatrix();
        this.fieldArrows.setMatrixAt(index, this.#dummy.matrix);
        // 弱场偏青、强场偏橙，与图例一致
        const t = THREE.MathUtils.clamp((Math.log10(magnitude) - logMin) / logSpan, 0, 1);
        color.setHSL(0.46 - 0.38 * t, 0.62, 0.52);
        this.fieldArrows.setColorAt(index, color);
      });
      this.fieldArrows.instanceMatrix.needsUpdate = true;
      this.fieldArrows.instanceColor.needsUpdate = true;
    }

    // —— 相互作用力箭头 ——
    const force = coulombForce({ ...this.parameters, separation: state.r });
    const forceLength = THREE.MathUtils.clamp(force * 6, 0.2, 1.9);
    const attraction = this.parameters.mode === 'opposite';
    if (this.view.forceVectors && state.r > CONTACT_GAP) {
      this.forceOnPositive.set(
        { x: positiveX, y: BALL_Y, z: 0 },
        attraction ? AXIS_X : AXIS_X_NEG,
        forceLength,
      );
      this.forceOnNegative.set(
        { x: negativeX, y: BALL_Y, z: 0 },
        attraction ? AXIS_X_NEG : AXIS_X,
        forceLength,
      );
    } else {
      this.forceOnPositive.hide();
      this.forceOnNegative.hide();
    }

    // —— 中点场强 ——
    this.midMarker.visible = this.view.midpoint;
    this.midMarker.position.set(0, BALL_Y, 0);
    const midField = midpointField({ ...this.parameters, separation: state.r });
    const direction = midpointFieldDirection({ ...this.parameters, separation: state.r });
    if (this.view.midpoint && direction !== 0) {
      const length = THREE.MathUtils.clamp(Math.log10(midField + 1) * 0.34, 0.2, 1.6);
      this.midArrow.set({ x: 0, y: BALL_Y, z: 0 }, direction > 0 ? AXIS_X : AXIS_X_NEG, length);
    } else {
      this.midArrow.hide();
    }
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    if (this.state) this.#sync();
  }

  getState() {
    if (!this.state) return super.getState();
    const state = this.state;
    const parameters = this.parameters;
    const { q1, q2 } = signedCharges(parameters);
    return Object.freeze({
      t: this.time,
      separation: state.r,
      ratio: state.r / parameters.separation,
      force: coulombForce({ ...parameters, separation: state.r }),
      acceleration: ballAcceleration(state, parameters),
      speed: ballSpeed(state),
      midpointField: midpointField({ ...parameters, separation: state.r }),
      chargeProduct: q1 * q2 * 1e12,
      energy: systemEnergy(state),
      relativeSpeed: Math.abs(state.vr),
      closed: state.finished ? 1 : 0,
    });
  }
}

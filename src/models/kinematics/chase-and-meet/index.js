import * as THREE from 'three';
import { BaseModel } from '../../../core/BaseModel.js';
import { GuideLine, StrobePool, TrailLine, VectorArrow } from '../../../utils/render.js';
import { findMeeting, stateAt } from './physics.js';

const COLOR = {
  track: 0xb6c2d0,
  carA: 0x1e9e50,
  carB: 0xf07a24,
  wheel: 0x334155,
  gap: 0x2563eb,
  meet: 0x7c3aed,
  velocityA: 0x15803d,
  velocityB: 0xc2410c,
  trailA: 0x1e9e50,
  trailB: 0xf07a24,
};
const PLAYBACK_DURATION = 14;
const TRACK_ORIGIN = -7.5;

function buildCar(color) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.42, 0.62),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4 }),
  );
  body.position.y = 0.1;
  const wheels = [-0.28, 0.28].map((x) => {
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.7, 12),
      new THREE.MeshStandardMaterial({ color: COLOR.wheel, roughness: 0.7 }),
    );
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, -0.12, 0);
    return wheel;
  });
  group.add(body, ...wheels);
  return group;
}

export default class ChaseAndMeetModel extends BaseModel {
  constructor(context, definition) {
    super(context, definition);
    this.meeting = null;
    this.strobeInterval = 0.2;
    this.lastStrobe = 0;
    this.view = { velocityVectors: true, trail: true, strobe: true, guides: true };
  }

  async init(options) {
    await super.init(options);
    for (const config of this.definition.viewOptions ?? []) this.view[config.key] = config.default;

    this.trackA = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.1, 1.1),
      new THREE.MeshStandardMaterial({ color: COLOR.track, roughness: 0.9 }),
    );
    this.trackB = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.1, 1.1),
      new THREE.MeshStandardMaterial({ color: COLOR.track, roughness: 0.9 }),
    );
    this.trackA.position.set(0, -0.28, -1);
    this.trackB.position.set(0, -0.28, 1);
    this.carA = buildCar(COLOR.carA);
    this.carB = buildCar(COLOR.carB);

    this.gapLine = new GuideLine(COLOR.gap, 0.85);
    this.reference = new GuideLine(0x94a3b8, 0.4);
    this.meetMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.06, 8, 22),
      new THREE.MeshBasicMaterial({ color: COLOR.meet }),
    );
    this.meetMark.rotation.x = Math.PI / 2;

    this.arrowA = new VectorArrow(COLOR.velocityA);
    this.arrowB = new VectorArrow(COLOR.velocityB);
    this.trailA = new TrailLine({ color: COLOR.trailA, maxPoints: 700, opacity: 0.55 });
    this.trailB = new TrailLine({ color: COLOR.trailB, maxPoints: 700, opacity: 0.55 });
    this.strobeA = new StrobePool({ color: COLOR.trailA, count: 120, radius: 0.06 });
    this.strobeB = new StrobePool({ color: COLOR.trailB, count: 120, radius: 0.06 });

    this.root.add(
      this.trackA, this.trackB, this.carA, this.carB,
      this.gapLine.object, this.reference.object, this.meetMark,
      this.arrowA.object, this.arrowB.object,
      this.trailA.object, this.trailB.object, this.strobeA.group, this.strobeB.group,
    );

    this.viewBounds = new THREE.Box3(
      new THREE.Vector3(-10, -6, -4),
      new THREE.Vector3(10, 6, 4),
    );
    this.resources.track(this.root);
    this.reset(Object.fromEntries(this.definition.parameters.map((p) => [p.key, p.default])));
  }

  reset(parameters = {}) {
    super.reset(parameters);
    this.strobeInterval = Math.max(0.01, this.parameters.strobeInterval);
    this.lastStrobe = 0;
    this.meeting = findMeeting(this.parameters);
    // 点数超出对象池容量时，等距抽取原频闪序列。
    const stride = Math.ceil(PLAYBACK_DURATION / (this.strobeInterval * this.strobeA.items.length));
    this.strobeInterval *= stride;
    this.lastTrailSample = 0;
    const endState = stateAt(PLAYBACK_DURATION, this.parameters, this.meeting);
    this.positionScale = Math.min(0.15, 15 / Math.max(1, endState.xA, endState.xB));
    this.reference.set(-8, -0.55, 0, 8, -0.55, 0);

    const meetInWindow = this.meeting.time >= 0 && this.meeting.time <= PLAYBACK_DURATION;
    const meetX = TRACK_ORIGIN + (meetInWindow ? this.meeting.position * this.positionScale : 0);
    this.meetMark.position.set(meetX, -0.14, 0);

    this.trailA.reset();
    this.trailB.reset();
    this.strobeA.reset();
    this.strobeB.reset();
    this.#sync();
  }

  update(dt) {
    if (this.disposed || this.status === 'ended' || !(dt > 0)) return;
    this.time = Math.min(PLAYBACK_DURATION, this.time + dt);
    if (this.time >= PLAYBACK_DURATION - 1e-9) this.time = PLAYBACK_DURATION;
    this.#sync();
    if (this.time === PLAYBACK_DURATION) this.status = 'ended';
  }

  #sync() {
    const s = stateAt(this.time, this.parameters, this.meeting);
    const ax = TRACK_ORIGIN + s.xA * this.positionScale;
    const bx = TRACK_ORIGIN + s.xB * this.positionScale;
    this.carA.position.set(ax, 0, -1);
    this.carB.position.set(bx, 0, 1);
    this.gapLine.set(ax, 0.45, 0, bx, 0.45, 0);

    const tangent = { x: 1, y: 0, z: 0 };
    this.arrowA.set(this.carA.position, tangent, 0.4 + Math.min(1.6, s.vA / 12));
    this.arrowB.set(this.carB.position, tangent, 0.4 + Math.min(1.6, s.vB / 12));

    if (this.time === 0 || this.time === PLAYBACK_DURATION ||
      this.time - this.lastTrailSample >= PLAYBACK_DURATION / 650 - 1e-9) {
      this.trailA.push({ x: ax, y: 0.35, z: -1 });
      this.trailB.push({ x: bx, y: 0.35, z: 1 });
      this.lastTrailSample = this.time;
    }
    const strobeTime = Math.floor((this.time + 1e-9) / this.strobeInterval) * this.strobeInterval;
    if (strobeTime > this.lastStrobe) {
      const sampled = stateAt(strobeTime, this.parameters, this.meeting);
      this.strobeA.push({ x: TRACK_ORIGIN + sampled.xA * this.positionScale, y: 0.35, z: -1 });
      this.strobeB.push({ x: TRACK_ORIGIN + sampled.xB * this.positionScale, y: 0.35, z: 1 });
      this.lastStrobe = strobeTime;
    }
    this.#applyView(s);
  }

  setViewOptions(options = {}) {
    this.view = { ...this.view, ...options };
    this.#applyView(stateAt(this.time, this.parameters, this.meeting));
  }

  #applyView(state) {
    this.trailA.object.visible = this.view.trail;
    this.trailB.object.visible = this.view.trail;
    this.strobeA.group.visible = this.view.strobe;
    this.strobeB.group.visible = this.view.strobe;
    this.gapLine.object.visible = this.view.guides;
    this.reference.object.visible = this.view.guides;
    this.meetMark.visible = this.view.guides && state.meetTime >= 0 && state.meetTime <= PLAYBACK_DURATION;
    this.arrowA.object.visible = this.view.velocityVectors && state.vA > 1e-6;
    this.arrowB.object.visible = this.view.velocityVectors && state.vB > 1e-6;
  }

  getState() {
    const s = stateAt(this.time, this.parameters, this.meeting);
    return Object.freeze({
      t: this.time,
      xA: s.xA,
      xB: s.xB,
      vA: s.vA,
      vB: s.vB,
      gap: s.gap,
      meetTime: s.meetTime,
      meetPosition: s.meetPosition,
      stopTime: s.stopTime,
      relativeSpeed: s.relativeSpeed,
      stopped: s.stopped,
      met: s.met,
      meetBeyondPlayback: s.meetTime > PLAYBACK_DURATION ? 1 : 0,
    });
  }
}

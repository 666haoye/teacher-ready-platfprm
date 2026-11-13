/**
 * 电梯中的超重与失重（人教版必修第一册 · 4.5 牛顿运动定律的应用）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 电梯加速度 a（向上为正）。人受重力 mg 与体重计支持力 N：
 *   N − mg = m·a   ⇒   N = m(g + a)   （视重）
 *   a > 0（加速上升 / 减速下降）→ 超重，N > mg
 *   a < 0（减速上升 / 加速下降）→ 失重，N < mg
 *   a = −g（钢索松弛自由落体）   → 完全失重，N = 0
 *
 * 运动剖面为解析给定：加速 → 匀速 → 减速 → 停止。
 */

export const DEFAULT_GRAVITY = 9.8;
const ACCEL_TIME = 1.2;      // 加速段时长（s）

/** 视重（体重计示数）N = m(g + a) */
export function apparentWeight({ mass, elevatorAccel, gravity = DEFAULT_GRAVITY }) {
  return mass * (gravity + elevatorAccel);
}

/** 超重量（N − mg）：>0 超重，<0 失重 */
export function overweight({ mass, elevatorAccel, gravity = DEFAULT_GRAVITY }) {
  return mass * elevatorAccel;
}

/** 时刻 t 的电梯运动状态 */
export function motionProfile(mode, t, { accel, travelHeight, gravity = DEFAULT_GRAVITY }) {
  const height = Math.max(travelHeight, 0.5);

  if (mode === 'freefall') {
    const fallen = 0.5 * gravity * t * t;
    const position = Math.max(height - fallen, 0);
    const landed = position <= 0;
    return {
      accel: landed ? 0 : -gravity,
      velocity: landed ? 0 : -gravity * t,
      position,
      phase: landed ? 'landed' : 'freefall',
      ended: landed,
    };
  }

  const sign = mode === 'up' ? 1 : -1;
  const cruise = accel * ACCEL_TIME;
  const accelDistance = 0.5 * accel * ACCEL_TIME * ACCEL_TIME;
  const cruiseTime = Math.max((height - 2 * accelDistance) / cruise, 0.3);
  const total = 2 * ACCEL_TIME + cruiseTime;

  if (t >= total) {
    return { accel: 0, velocity: 0, position: sign > 0 ? height : 0, phase: 'stopped', ended: true };
  }

  let a;
  let v;
  let s;   // 从起点算起的位移（向上为正）
  if (t < ACCEL_TIME) {
    a = sign * accel;
    v = a * t;
    s = 0.5 * a * t * t;
  } else if (t < ACCEL_TIME + cruiseTime) {
    a = 0;
    v = sign * cruise;
    s = accelDistance + sign * cruise * (t - ACCEL_TIME);
  } else {
    const td = t - ACCEL_TIME - cruiseTime;
    a = -sign * accel;
    v = sign * cruise - sign * accel * td;
    s = accelDistance + sign * cruise * cruiseTime + sign * (cruise * td - 0.5 * accel * td * td);
  }
  const position = sign > 0 ? s : height - s;
  const phase = t < ACCEL_TIME ? 'accel' : t < ACCEL_TIME + cruiseTime ? 'cruise' : 'decel';
  return { accel: a, velocity: v, position, phase, ended: false };
}

export function createElevatorState() {
  return { t: 0, accel: 0, velocity: 0, position: 0, phase: 'accel', ended: false };
}

/** 推进 dt 秒（剖面为解析式，直接取值） */
export function stepElevator(state, params, dt) {
  if (state.ended) return state;
  state.t += dt;
  const profile = motionProfile(params.motion, state.t, params);
  state.accel = profile.accel;
  state.velocity = profile.velocity;
  state.position = profile.position;
  state.phase = profile.phase;
  state.ended = profile.ended;
  return state;
}

/** 完全失重条件：a = −g */
export function isWeightless(state, gravity = DEFAULT_GRAVITY) {
  return Math.abs(state.accel + gravity) < 1e-9;
}

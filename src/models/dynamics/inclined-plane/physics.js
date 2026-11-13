/**
 * 斜面上重力的分解与滑动条件（纯函数，不依赖 Three.js 与 DOM）。
 *
 * 几何约定：斜面顶点在 (0, length·sinθ)，沿斜面下滑 s 米到底端；
 * 滑行区间 [SLIDE_START, SLIDE_END]，两端留出木块半长的余量。
 *
 * 物理要点（人教版必修一 3.4 / 4.5）：
 *   · 重力沿斜面分力 G₁ = mg·sinθ，垂直斜面分力 G₂ = mg·cosθ
 *   · 支持力 N = mg·cosθ
 *   · 静止条件 tanθ ≤ μs（最大静摩擦力足以平衡下滑分力）
 *   · 滑动后 a = g(sinθ − μk·cosθ)
 */

export const INCLINE_LENGTH = 6;
export const SLIDE_START = 0.5;
export const SLIDE_END = 5.4;

/** 临界倾角（度）：tanθc = μs */
export function criticalAngle(staticFriction) {
  return (Math.atan(staticFriction) * 180) / Math.PI;
}

export function createInclineState({ mass, angle, gravity }) {
  const theta = (angle * Math.PI) / 180;
  const weight = mass * gravity;
  return {
    theta,
    s: SLIDE_START,
    v: 0,
    a: 0,
    phase: 'rest',          // rest | sliding | stopped | bottom
    weight,                 // 重力 G = mg
    normal: weight * Math.cos(theta),   // 支持力 N = mg·cosθ
    slope: weight * Math.sin(theta),    // 下滑分力 G₁ = mg·sinθ
    friction: 0,
    displacement: 0,
  };
}

/** 推进 dt 秒；返回新状态（原地修改）。 */
export function stepIncline(state, parameters, dt) {
  if (state.phase === 'bottom') return state;

  if (state.phase === 'rest' || state.phase === 'stopped') {
    const holds = Math.tan(state.theta) <= parameters.staticFriction + 1e-9;
    if (holds) {
      state.friction = state.slope;   // 静摩擦力与下滑分力平衡
      state.a = 0;
      state.v = 0;
      return state;
    }
    state.phase = 'sliding';
  }

  const { theta } = state;
  state.a = parameters.gravity * (Math.sin(theta) - parameters.kineticFriction * Math.cos(theta));

  let v = state.v + state.a * dt;
  if (v <= 0) {
    state.v = 0;
    state.phase = 'stopped';
    state.friction = state.slope;
    return state;
  }

  state.v = v;
  state.s += v * dt;
  state.friction = parameters.kineticFriction * state.normal;

  if (state.s >= SLIDE_END) {
    state.s = SLIDE_END;
    state.phase = 'bottom';
  }
  state.displacement = state.s - SLIDE_START;
  return state;
}

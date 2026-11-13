/**
 * 摩擦力：静摩擦 → 滑动摩擦的转变（人教版必修第一册 · 3.2 摩擦力）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 用弹簧测力计水平拉木块，拉力随时间线性增大 F(t) = min(k·t, F_max)：
 *   · 静摩擦阶段：f = F（随拉力同步增大），木块不动
 *   · F > μs·N 的瞬间突变为滑动摩擦，f 从 μs·N 突降到 μk·N
 *   · 滑动阶段：a = (F − μk·N) / m
 */

export const DEFAULT_GRAVITY = 9.8;

/** 最大静摩擦力 f_max = μs·m·g */
export function maxStaticFriction({ mass, staticFriction, gravity = DEFAULT_GRAVITY }) {
  return mass * staticFriction * gravity;
}

/** 滑动摩擦力 f = μk·m·g */
export function kineticFriction({ mass, kineticFriction, gravity = DEFAULT_GRAVITY }) {
  return mass * kineticFriction * gravity;
}

/** 静摩擦能保持不动的最大拉力（N） */
export function breakawayForce(params) {
  return maxStaticFriction(params);
}

export function createFrictionState() {
  return {
    t: 0,
    x: 0,
    v: 0,
    applied: 0,
    friction: 0,
    sliding: false,
    transitionX: 0,
    stuckFor: 0,
    finished: false,
  };
}

/** 推进 dt 秒（原地修改并返回 state） */
export function stepFriction(state, params, dt) {
  if (state.finished) return state;
  const { mass, staticFriction, kineticFriction, gravity = DEFAULT_GRAVITY, pullRate, pullMax, boardLength } = params;
  const normal = mass * gravity;
  state.t += dt;

  const applied = Math.min(pullRate * state.t, pullMax);
  state.applied = applied;

  if (!state.sliding) {
    if (applied <= staticFriction * normal + 1e-9) {
      state.friction = applied;      // 静摩擦力与拉力平衡
      state.v = 0;
      if (applied >= pullMax - 1e-9) {
        state.stuckFor += dt;
        if (state.stuckFor > 2) state.finished = true;   // 拉力到上限仍拉不动
      }
      return state;
    }
    // 越过最大静摩擦：突变为滑动
    state.sliding = true;
    state.transitionX = state.x;
    state.friction = kineticFriction * normal;
  }

  state.friction = kineticFriction * normal;
  const accel = (applied - state.friction) / mass;
  state.v += accel * dt;
  state.x += state.v * dt;
  if (state.x >= boardLength) {
    state.x = boardLength;
    state.finished = true;
  }
  return state;
}

/** 木块开始滑动的时刻（s）；拉不动则返回 Infinity */
export function slipTime(params) {
  const force = breakawayForce(params);
  if (force > params.pullMax) return Infinity;
  return force / params.pullRate;
}

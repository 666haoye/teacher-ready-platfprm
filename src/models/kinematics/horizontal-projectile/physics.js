/**
 * 平抛运动物理内核（纯函数，不依赖 Three.js 与 DOM，可直接单测）。
 *
 * 坐标约定：抛出点为原点正上方 height 处，x 轴水平向右，y 轴竖直向上。
 * 模型内部统一使用「向上为正」，仅在渲染时与 Three.js 的 Y 轴对齐。
 */

/** 落地时间：t = √(2h/g)，与水平初速度无关。 */
export function flightTime(height, gravity) {
  return Math.sqrt((2 * height) / gravity);
}

/** 水平射程：x = v₀·t。 */
export function rangeOf(speed, height, gravity) {
  return speed * flightTime(height, gravity);
}

/** 创建一个质点状态（t=0） */
export function createProjectile({ speed, height, gravity }) {
  return {
    v0: speed,
    height,
    g: gravity,
    t: 0,
    x: 0,
    y: height,
    vy: 0,
    landed: false,
    landX: 0,
  };
}

/**
 * 推进 dt 秒。落地时刻取解析解而非逐帧判定，
 * 消除离散步长误差，保证不同初速度的小球显示完全相同的落地时间。
 */
export function stepProjectile(state, dt) {
  if (state.landed) return state;

  const tLand = flightTime(state.height, state.g);
  state.t += dt;

  if (state.t >= tLand) {
    state.t = tLand;
    state.landed = true;
  }

  state.x = state.v0 * state.t;
  state.y = state.height - 0.5 * state.g * state.t * state.t;
  state.vy = -state.g * state.t;

  if (state.landed) {
    state.y = 0;
    state.landX = state.x;
  }
  return state;
}

/** 合速度大小：V = √(v₀² + (gt)²) */
export function speedOf(state) {
  return Math.hypot(state.v0, state.vy);
}

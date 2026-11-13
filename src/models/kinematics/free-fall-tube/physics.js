/**
 * 自由落体 / 牛顿管物理内核（人教版必修第一册 · 2.2 自由落体）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 真空：硬币与羽毛加速度同为 g，同时落地。
 * 有空气：按终极速度模型计入空气阻力 a = g·(1 − v²/v_t²)，
 * 羽毛终极速度极小（默认 1.2 m/s）因而缓缓飘落，硬币几乎不受影响。
 */

export const DEFAULT_GRAVITY = 9.8;
export const COIN_TERMINAL = 55;   // 硬币在 3 m 内近似不受空气影响

/** 真空自由落体时间 t = √(2h/g) */
export function freeFallTime(height, gravity = DEFAULT_GRAVITY) {
  return Math.sqrt((2 * Math.max(height, 0)) / gravity);
}

/** 终极速度模型下的瞬时加速度 */
export function dragAcceleration(speed, terminal, gravity = DEFAULT_GRAVITY) {
  const ratio = (speed * speed) / (terminal * terminal);
  return gravity * (1 - Math.min(ratio, 1));
}

export function createTubeState({ height, gravity }) {
  return {
    t: 0,
    coinY: Math.max(height, 0),
    coinV: 0,
    featherY: Math.max(height, 0),
    featherV: 0,
    coinLanded: false,
    featherLanded: false,
    coinTime: 0,
    featherTime: 0,
    bothLanded: false,
  };
}

/** 推进 dt 秒（半隐式积分：先更新速度再更新位置） */
export function stepTube(state, params, dt) {
  if (state.bothLanded) return state;
  const { height, gravity = DEFAULT_GRAVITY, featherTerminal = 1.2, air = false } = params;
  const h = Math.max(height, 0);
  state.t += dt;

  for (const key of ['coin', 'feather']) {
    const landedKey = `${key}Landed`;
    const timeKey = `${key}Time`;
    if (state[landedKey]) continue;
    const terminal = key === 'coin' ? COIN_TERMINAL : Math.max(featherTerminal, 0.05);
    const accel = air ? dragAcceleration(state[`${key}V`], terminal, gravity) : gravity;
    let v = state[`${key}V`] + accel * dt;
    let y = state[`${key}Y`] - v * dt;
    if (y <= 0) {
      y = 0;
      state[landedKey] = true;
      state[timeKey] = state.t;
    }
    state[`${key}V`] = v;
    state[`${key}Y`] = y;
  }

  state.bothLanded = state.coinLanded && state.featherLanded;
  return state;
}

/** 当前空气模式下两物体的落地时间差（s） */
export function landingGap(state) {
  return Math.abs(state.featherTime - state.coinTime);
}

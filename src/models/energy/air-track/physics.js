/**
 * 气垫导轨验证机械能守恒（纯函数内核，不依赖 Three.js 与 DOM）。
 *
 * 教材定位：人教版必修二第八章第 6 节「实验：验证机械能守恒定律」。
 *
 * 一、装置与受力
 *   导轨一端垫高成倾角 θ，滑块在气垫上几乎无摩擦地下滑，只有重力做功：
 *       a = g·sinθ            （沿导轨方向，恒定）
 *       v = a·t,  s = ½a·t²   （能量守恒的直接推论：匀加速）
 *
 * 二、能量记账（以导轨低端为重力势能零点）
 *       Eₖ = ½mv²
 *       Eₚ = mg·h,  h = (s₀ − s)·sinθ
 *       E  = Eₖ + Eₚ = mg·s₀·sinθ = 常量
 *   滑块下滑 s 的过程：mgh 减少 → ½mv² 增加，两者严格互补。
 *
 * 三、数值积分
 *   用速度 Verlet：x += v·dt + ½a·dt²，v += a·dt。
 *   对**恒定加速度**这个特例，Verlet 是精确的（位移与速度都无局部截断误差），
 *   因此总机械能守恒到浮点精度（相对误差 1e-15 量级），
 *   远优于题目要求的 1e-4 —— 课堂上说「能量守恒」不会被数值误差打脸。
 *
 * 单位：米 / 秒 / 千克。
 */

/** 导轨长度（m） */
export const TRACK_LENGTH = 2.4;
/** 两个光电门的位置（占滑行距离的比例，从释放点算起） */
export const GATE_POSITIONS = [0.45, 0.85];

/** 由参数得到恒定加速度与几何量 */
export function trackGeometry({ angle, gravity }) {
  const theta = (angle * Math.PI) / 180;
  return {
    theta,
    acceleration: gravity * Math.sin(theta),
    sinTheta: Math.sin(theta),
    cosTheta: Math.cos(theta),
  };
}

/** 建立初始状态：滑块从距低端 start 的位置由静止释放 */
export function createTrackState(params) {
  const geometry = trackGeometry(params);
  const start = Math.min(params.start, TRACK_LENGTH);
  const height = start * geometry.sinTheta;
  return {
    t: 0,
    s: 0,                       // 已下滑距离
    v: 0,
    a: geometry.acceleration,
    start,
    height,                     // 初始高度（相对低端）
    h: height,                  // 当前高度
    phase: 'sliding',           // sliding | arrived
    energy0: params.mass * params.gravity * height,
    gates: GATE_POSITIONS.map((ratio) => ({
      s: start * ratio,
      time: Math.sqrt((2 * start * ratio) / Math.max(geometry.acceleration, 1e-9)),
      speed: Math.sqrt(2 * geometry.acceleration * start * ratio),
    })),
  };
}

/** 当前动能 / 势能 / 总机械能（Eₚ 以低端为零点） */
export function energyOf(state, { mass, gravity }) {
  const ek = 0.5 * mass * state.v * state.v;
  const ep = mass * gravity * state.h;
  return { ek, ep, total: ek + ep };
}

/** 机械能相对偏差 |E − E₀| / E₀ */
export function energyDrift(state, params) {
  const { total } = energyOf(state, params);
  if (state.energy0 < 1e-12) return 0;
  return Math.abs(total - state.energy0) / state.energy0;
}

/** 推进一步：速度 Verlet（恒定加速度下精确） */
export function stepTrack(state, params, dt) {
  if (state.phase === 'arrived') return state;
  const { acceleration } = trackGeometry(params);

  state.s += state.v * dt + 0.5 * acceleration * dt * dt;
  state.v += acceleration * dt;
  state.t += dt;
  state.a = acceleration;

  if (state.s >= state.start) {
    // 到达低端：位置钳位，速度取该点的解析值，避免最后一步冲过头
    state.s = state.start;
    state.v = Math.sqrt(2 * acceleration * state.start);
    state.phase = 'arrived';
  }

  state.h = Math.max(state.start - state.s, 0) * Math.sin(trackGeometry(params).theta);
  return state;
}

/** 光电门测速：滑块经过第 index 个光电门时的速度（解析值） */
export function gateSpeed(state, index) {
  return state.gates[index]?.speed ?? 0;
}

/**
 * 火箭反冲（变质量系统）物理内核 —— 纯函数，不依赖 Three.js 与 DOM。
 *
 * 教材定位：人教版选择性必修一第一章第 5 节「反冲现象 火箭」。
 *
 * 一、推力从哪来
 *   火箭在 Δt 内把 Δm 的燃气以相对自身 u 的速度向后喷出，
 *   动量定理给出推力（反冲力）：
 *       F = u·(dm/dt) = u·μ
 *   注意推力与「喷得多快」和「喷得多猛」都成正比，与飞行速度无关。
 *
 * 二、变质量动力学
 *       m(t) = m₀ − μ·t            （燃烧期间，0 ≤ t ≤ t_b = m_fuel/μ）
 *       a(t) = F/m(t) − g
 *   把 a 积分得到齐奥尔科夫斯基公式（燃烧期间）：
 *       v(t) = u·ln(m₀/m(t)) − g·t
 *   燃烧结束后质量不再变化，只受重力：v = v_b − g(t − t_b)。
 *
 * 三、能否起飞
 *       F > m₀·g  ⇔  u·μ > m₀·g
 *   不满足时火箭压在发射台上不动（支持力补足差额），尾焰照喷 —— 这是
 *   学生最容易忽略的一点：喷气不等于一定升空。
 *
 * 单位：kg / m / s。
 */

const EPS = 1e-9;

/** 由参数得到推力、燃时等派生量 */
export function rocketPerformance({ totalMass, fuelMass, exhaustSpeed, burnRate, gravity }) {
  // 燃料不允许吃光壳体：留 5% 干重，避免 ln(m₀/m) 发散
  const dryMass = Math.max(totalMass - fuelMass, totalMass * 0.05);
  const burnTime = fuelMass / burnRate;
  const thrust = exhaustSpeed * burnRate;
  const initialWeight = totalMass * gravity;
  return {
    dryMass,
    burnTime,
    thrust,
    initialWeight,
    liftOff: thrust > initialWeight,
    massFlow: burnRate,
    // 排气动量流率 = 推力，用于讲「反冲」
    momentumRate: thrust,
    // 理想速度增量（忽略重力）：Δv = u·ln(m₀/m干)
    idealDeltaV: exhaustSpeed * Math.log(totalMass / dryMass),
  };
}

/** 燃烧期间的质量 */
export function massAt(performance, time, totalMass, burnRate) {
  return Math.max(totalMass - burnRate * Math.min(Math.max(time, 0), performance.burnTime), performance.dryMass);
}

/** 解析速度：燃烧期间用齐奥尔科夫斯基公式，之后是竖直上抛 */
export function speedAt(performance, time, params) {
  const { exhaustSpeed: u, gravity: g, totalMass: m0 } = params;
  if (time <= performance.burnTime) {
    const m = massAt(performance, time, m0, params.burnRate);
    return u * Math.log(m0 / m) - g * time;
  }
  const burnSpeed = u * Math.log(m0 / performance.dryMass) - g * performance.burnTime;
  return burnSpeed - g * (time - performance.burnTime);
}

export function createRocketState(params) {
  const performance = rocketPerformance(params);
  return {
    t: 0,
    v: 0,
    y: 0,
    mass: params.totalMass,
    thrust: performance.thrust,
    weight: performance.initialWeight,
    acceleration: performance.liftOff ? performance.thrust / params.totalMass - params.gravity : 0,
    fuelLeft: params.fuelMass,
    phase: performance.liftOff ? 'burn' : 'held',   // held | burn | coast | landed
    performance,
  };
}

/**
 * 推进一步（dt 建议 1/120）。
 * 速度用解析式直接给出（不累积误差），高度用梯形法对速度积分。
 */
export function stepRocket(state, params, dt) {
  const performance = state.performance;

  if (!performance.liftOff) {
    state.t += dt;
    state.phase = 'held';
    state.v = 0;
    state.y = 0;
    state.mass = params.totalMass;
    state.acceleration = 0;
    state.weight = params.totalMass * params.gravity;
    state.fuelLeft = Math.max(params.fuelMass - params.burnRate * state.t, 0);
    return state;
  }

  const nextTime = state.t + dt;
  const nextSpeed = speedAt(performance, nextTime, params);
  state.y = Math.max(state.y + 0.5 * (state.v + nextSpeed) * dt, 0);
  state.v = nextSpeed;
  state.t = nextTime;

  const burning = nextTime <= performance.burnTime;
  state.mass = massAt(performance, nextTime, params.totalMass, params.burnRate);
  state.fuelLeft = Math.max(state.mass - performance.dryMass, 0);
  state.thrust = burning ? performance.thrust : 0;
  state.weight = state.mass * params.gravity;
  state.acceleration = burning
    ? performance.thrust / state.mass - params.gravity
    : -params.gravity;
  state.phase = burning ? 'burn' : (state.v > 0 || state.y > 0 ? 'coast' : 'landed');

  // 落回发射台
  if (!burning && state.y <= 0 && state.v < 0) {
    state.y = 0;
    state.v = 0;
    state.phase = 'landed';
  }
  return state;
}

/** 估算最高点高度（用于取景与断言）：燃烧段末速度 → 剩余爬升 */
export function estimateApex(params) {
  const performance = rocketPerformance(params);
  if (!performance.liftOff) return 0;
  // 燃烧段高度用细分梯形积分
  const steps = 2000;
  const dt = performance.burnTime / steps;
  let y = 0;
  let v = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) * dt;
    const nextV = speedAt(performance, t, params);
    y += 0.5 * (v + nextV) * dt;
    v = nextV;
  }
  return y + (v > 0 ? (v * v) / (2 * params.gravity) : 0);
}

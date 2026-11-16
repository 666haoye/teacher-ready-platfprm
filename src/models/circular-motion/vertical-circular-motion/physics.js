/**
 * 竖直圆周运动的临界条件（必修二 6.4，物理内核为纯函数）
 *
 * 取圆心为原点、Y 轴竖直向上，φ 从最低点起算：
 *   位置 (x, y) = (R·sinφ, −R·cosφ)，切向单位矢量 (cosφ, sinφ)
 *   机械能守恒：½mv² + mgR(1−cosφ) = ½mv₀²
 *     ⇒ v²(φ) = v₀² − 2gR(1−cosφ)
 *   指向圆心为正方向：N − mg·cosφ = mv²/R ... 注意在最低点 cosφ=1 时
 *   重力沿圆心方向分量为 −mg（向下），故统一式
 *     N = m(v²/R + g·cosφ)
 *   校验：φ=0 → N=m(v₀²/R+g)；φ=π → N=m(v_top²/R−g)。
 *
 * 临界条件：
 *   绳 / 内轨（只能拉）：最高点 N≥0 ⇒ v_top²≥gR ⇒ v₀ ≥ √(5gR)
 *   杆 / 圆管（可拉可推）：临界速度 2√(gR)，恰等于临界时渐近最高点
 * 绳模型若 v₀ 不足，会在 N=0 处脱离轨道并沿切线做斜抛：
 *   由 N=0 解得 cosφ_d = (2 − v₀²/(gR))/3。
 *
 * 约束段推进有符号的角速度，允许能量不足时反向摆回。脱离位置由解析判据确定。
 */
const TWO_PI = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
export const FLIGHT_DURATION = 2.2;

/** 通过最高点所需的最低初速度 */
export function criticalSpeedOf({ radius, gravity, constraint }) {
  const R = Math.max(1e-6, radius);
  const g = Math.max(1e-6, gravity);
  return constraint === 'rod' ? 2 * Math.sqrt(g * R) : Math.sqrt(5 * g * R);
}

/** 任意转角处的速率平方（能量守恒），负值表示到不了该位置 */
export function speedSquaredAt(phi, { initialSpeed, radius, gravity }) {
  const R = Math.max(1e-6, radius);
  const g = Math.max(1e-6, gravity);
  return initialSpeed ** 2 - 2 * g * R * (1 - Math.cos(phi));
}

/** 轨道作用力 N = m(v²/R + g·cosφ)，绳模型 N<0 表示已脱离 */
export function normalForceAt(phi, parameters) {
  const v2 = Math.max(0, speedSquaredAt(phi, parameters));
  const R = Math.max(1e-6, parameters.radius);
  return Math.max(1e-6, parameters.mass) * (v2 / R + Math.max(1e-6, parameters.gravity) * Math.cos(phi));
}

/** 最高点速率（由能量外推，达不到则为 0） */
export function topSpeedOf(parameters) {
  return Math.sqrt(Math.max(0, speedSquaredAt(Math.PI, parameters)));
}

/**
 * 预判绳模型是否脱离、脱离点与出射速度（供渲染层预画斜抛轨迹）。
 * 只有 2gR < v₀² < 5gR 时会在上升段因 N=0 脱离。
 */
export function predictDetachment(parameters) {
  const { initialSpeed, radius, gravity, constraint } = parameters;
  if (constraint === 'rod') return { willDetach: false };
  const R = Math.max(1e-6, radius);
  const g = Math.max(1e-6, gravity);
  if (initialSpeed <= Math.sqrt(2 * g * R) || initialSpeed >= criticalSpeedOf(parameters)) {
    return { willDetach: false };
  }
  const ratio = (initialSpeed ** 2) / (g * R);
  const cosPhi = clamp((2 - ratio) / 3, -1, 1);
  const phi = Math.acos(cosPhi);
  const v = Math.sqrt(Math.max(0, speedSquaredAt(phi, parameters)));
  return {
    willDetach: true,
    phi,
    x: R * Math.sin(phi),
    y: -R * Math.cos(phi),
    vx: v * Math.cos(phi),
    vy: v * Math.sin(phi),
  };
}

export function createState(parameters) {
  const radius = Math.max(1e-6, parameters.radius);
  const v = Math.sqrt(Math.max(0, speedSquaredAt(0, parameters)));
  return {
    t: 0,
    phi: 0,
    v,
    omega: v / radius,
    x: 0,
    y: -radius,
    detached: false,
    detachTime: 0,
    tau: 0,
    vx: v,
    vy: 0,
    ended: false,
    detachment: predictDetachment(parameters),
  };
}

function constrainedStep(phi, omega, gravityOverRadius, dt) {
  const a1 = -gravityOverRadius * Math.sin(phi);
  const w2 = omega + a1 * dt / 2;
  const a2 = -gravityOverRadius * Math.sin(phi + omega * dt / 2);
  const w3 = omega + a2 * dt / 2;
  const a3 = -gravityOverRadius * Math.sin(phi + w2 * dt / 2);
  const w4 = omega + a3 * dt;
  const a4 = -gravityOverRadius * Math.sin(phi + w3 * dt);
  return {
    phi: phi + (omega + 2 * w2 + 2 * w3 + w4) * dt / 6,
    omega: omega + (a1 + 2 * a2 + 2 * a3 + a4) * dt / 6,
  };
}

export function ballisticStateAt(launch, gravity, tau) {
  return {
    x: launch.x + launch.vx * tau,
    y: launch.y + (launch.vy - 0.5 * gravity * tau) * tau,
    vx: launch.vx,
    vy: launch.vy - gravity * tau,
  };
}

function advanceBallistic(state, gravity, step) {
  state.tau = Math.min(FLIGHT_DURATION, state.tau + step);
  state.t = state.detachTime + state.tau;
  Object.assign(state, ballisticStateAt(state.detachment, gravity, state.tau));
  state.v = Math.hypot(state.vx, state.vy);
  state.ended = state.tau >= FLIGHT_DURATION || Math.abs(state.y) > 40;
  return state;
}

/** 推进约束运动，在解析给出的脱离位置切换到斜抛。 */
export function stepState(state, parameters, dt) {
  if (state.ended || !(dt > 0)) return state;
  const { radius, gravity, constraint, initialSpeed } = parameters;
  const R = Math.max(1e-6, radius);
  const g = Math.max(1e-6, gravity);
  const step = clamp(dt, 0, 0.05);
  if (state.detached) return advanceBallistic(state, g, step);

  const gravityOverRadius = g / R;
  const d = state.detachment;
  let next = constrainedStep(state.phi, state.omega, gravityOverRadius, step);
  if (d.willDetach && (next.phi >= d.phi || next.omega <= 0)) {
    let low = 0;
    let high = step;
    // 先找到上升段事件。一步内同时经过停点时也可定位脱离。
    for (let i = 0; i < 32; i++) {
      const mid = (low + high) / 2;
      next = constrainedStep(state.phi, state.omega, gravityOverRadius, mid);
      if (next.phi >= d.phi || next.omega <= 0) high = mid;
      else low = mid;
    }
    state.phi = d.phi;
    state.detached = true;
    state.detachTime = state.t + high;
    return advanceBallistic(state, g, step - high);
  }

  state.t += step;
  if (constraint === 'rod' && initialSpeed === criticalSpeedOf(parameters)) {
    // 临界杆球只能渐近最高点，此时用分离变量得到的解析式。
    const decay = Math.exp(-Math.sqrt(gravityOverRadius) * state.t);
    next.phi = Math.PI - 4 * Math.atan(decay);
    next.omega = (4 * Math.sqrt(gravityOverRadius) * decay) / (1 + decay ** 2);
  }
  state.phi = next.phi % TWO_PI;
  state.omega = next.omega;
  state.x = R * Math.sin(state.phi);
  state.y = -R * Math.cos(state.phi);
  state.vx = R * state.omega * Math.cos(state.phi);
  state.vy = R * state.omega * Math.sin(state.phi);
  state.v = R * Math.abs(state.omega);
  return state;
}

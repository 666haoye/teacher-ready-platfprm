/**
 * 单摆物理内核（纯函数，不依赖 Three.js 与 DOM，可直接单测）。
 *
 * 采用教材的「小角近似」解析解，不做数值积分：
 *   ω = √(g/L)，  θ(t) = θ₀·cos(ωt)，  θ̇(t) = −θ₀·ω·sin(ωt)
 *   v = L·θ̇（切向速度），  拉力 T = mg·cosθ + m·L·θ̇²
 *   周期 T₀ = 2π√(L/g)，与摆角无关（小角近似的核心结论）
 *
 * 几何约定：悬点在原点正上方，θ 为摆线与竖直方向的夹角（弧度），
 * 摆球相对悬点的位置为 (L·sinθ, −L·cosθ)，向右摆动为正。
 */

/** 角频率 ω = √(g/L) */
export function pendulumOmega(length, gravity) {
  return Math.sqrt(gravity / length);
}

/** 小角近似周期 T₀ = 2π√(L/g) */
export function pendulumPeriod(length, gravity) {
  return 2 * Math.PI * Math.sqrt(length / gravity);
}

/**
 * 大摆角周期的高阶修正（教材「科学漫步」里的展开式）：
 *   T ≈ T₀·(1 + θ₀²/16 + 11θ₀⁴/3072)
 * 用来量化「小角近似」到底偏了多少，θ₀ 必须用弧度。
 */
export function periodCorrection(length, gravity, theta0) {
  const t0 = pendulumPeriod(length, gravity);
  return t0 * (1 + (theta0 ** 2) / 16 + (11 * theta0 ** 4) / 3072);
}

export function createPendulum({ length, gravity, initialAngle, mass }) {
  const theta0 = (initialAngle * Math.PI) / 180;
  const state = {
    length,
    g: gravity,
    mass,
    theta0,
    omega: pendulumOmega(length, gravity),
    period: pendulumPeriod(length, gravity),
    t: 0,
    theta: theta0,
    thetaDot: 0,
    v: 0,
    tension: 0,
    x: 0,
    drop: 0,          // 相对最低点下降的高度 L(1−cosθ)
    energy: 0,
  };
  // 用解析解补齐 t=0 的速度、拉力、能量等派生量
  return stepPendulum(state, 0);
}

/**
 * 推进 dt 秒后按解析解重算全部量（不做积分累加，因此没有累积误差）。
 * 状态对象原地修改，与平抛内核保持同一风格。
 */
export function stepPendulum(state, dt) {
  state.t += dt;
  const { theta0, omega, t, length, g, mass } = state;

  const theta = theta0 * Math.cos(omega * t);
  const thetaDot = -theta0 * omega * Math.sin(omega * t);

  state.theta = theta;
  state.thetaDot = thetaDot;
  state.v = length * thetaDot;            // 切向速度
  state.tension = mass * g * Math.cos(theta) + mass * length * thetaDot * thetaDot;
  state.x = length * Math.sin(theta);     // 水平位移
  state.drop = length * (1 - Math.cos(theta));
  state.energy = pendulumEnergy(state);
  return state;
}

/** 机械能 E = ½m(Lθ̇)² + mgL(1−cosθ)，小角近似下应严格守恒 */
export function pendulumEnergy(state) {
  const { mass, length, g, thetaDot, theta } = state;
  return 0.5 * mass * (length * thetaDot) ** 2 + mass * g * length * (1 - Math.cos(theta));
}

/**
 * 小角近似下的能量 E = ½m(Lθ̇)² + ½mgLθ²。
 * 因为解析解 θ=θ₀cos(ωt) 正是这个二次势场的精确解，该式严格守恒；
 * 而用真实势能 mgL(1−cosθ) 计算时会留有 O(θ₀⁴) 的残差 —— 这正是
 * 「小角近似」的误差来源，课堂上可以借此说明近似的适用边界。
 */
export function smallAngleEnergy(state) {
  const { mass, length, g, thetaDot, theta } = state;
  return 0.5 * mass * (length * thetaDot) ** 2 + 0.5 * mass * g * length * theta * theta;
}

/** 最低点的最大速度（由机械能守恒得出）：v_max ≈ θ₀√(gL) */
export function maxSpeed(state) {
  return state.theta0 * Math.sqrt(state.g * state.length);
}

/** 最低点拉力：T = mg + mv²/L */
export function maxTension(state) {
  return state.mass * state.g + (state.mass * maxSpeed(state) ** 2) / state.length;
}

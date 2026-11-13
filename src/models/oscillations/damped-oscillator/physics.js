/**
 * 阻尼振动（人教版选择性必修第一册 · 2.6 阻尼振动）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 方程 m·x'' = −k·x − c·x'（欠阻尼情况）：
 *   x(t) = A₀·e^(−βt)·cos(ω_d·t)          （从最大位移处静止释放）
 *   β  = c/(2m)     衰减常数
 *   ω₀ = √(k/m)     固有角频率
 *   ω_d = √(ω₀² − β²)  阻尼振动角频率
 * 振幅包络 A(t) = A₀·e^(−βt)；机械能 E(t) = ½·k·A(t)² ∝ e^(−2βt)
 * 品质因数 Q = ω₀/(2β)，衡量衰减快慢。
 */

export function dampingParameters({ mass, springConstant, damping }) {
  const beta = damping / (2 * mass);
  const omega0 = Math.sqrt(springConstant / mass);
  const discriminant = omega0 * omega0 - beta * beta;
  return {
    beta,
    omega0,
    omegaD: discriminant > 0 ? Math.sqrt(discriminant) : 0,
    overdamped: discriminant <= 0,
  };
}

/**
 * 时刻 t 的振幅包络（m）。
 * 欠阻尼：x = A₀e^(−βt)[cos(ω_d t) + (β/ω_d)sin(ω_d t)]，
 * 其峰值为 A₀·(ω₀/ω_d)·e^(−βt)；过阻尼时按临界阻尼解给出单调包络。
 */
export function amplitudeAt(t, params) {
  const { beta, omega0, omegaD, overdamped } = dampingParameters(params);
  if (overdamped) return params.initialAmplitude * Math.exp(-beta * t) * (1 + beta * t);
  return params.initialAmplitude * (omega0 / omegaD) * Math.exp(-beta * t);
}

/**
 * 时刻 t 的位移（m）。
 * 由静止释放（x(0)=A₀, v(0)=0）的欠阻尼精确解：
 *   x = A₀·e^(−βt)·[cos(ω_d t) + (β/ω_d)·sin(ω_d t)]
 */
export function positionAt(t, params) {
  const { beta, omegaD, overdamped } = dampingParameters(params);
  if (overdamped) return params.initialAmplitude * Math.exp(-beta * t) * (1 + beta * t);
  return params.initialAmplitude * Math.exp(-beta * t)
    * (Math.cos(omegaD * t) + (beta / omegaD) * Math.sin(omegaD * t));
}

/** 时刻 t 的速度（m/s）：v = −A₀·(ω₀²/ω_d)·e^(−βt)·sin(ω_d t)，保证 v(0)=0 */
export function velocityAt(t, params) {
  const { beta, omega0, omegaD, overdamped } = dampingParameters(params);
  if (overdamped) return -params.initialAmplitude * beta * beta * t * Math.exp(-beta * t);
  return -params.initialAmplitude * ((omega0 * omega0) / omegaD) * Math.exp(-beta * t) * Math.sin(omegaD * t);
}

/** 时刻 t 的机械能（J） */
export function energyAt(t, params) {
  return 0.5 * params.springConstant * amplitudeAt(t, params) ** 2;
}

/** 阻尼振动周期（s） */
export function periodOf(params) {
  const { omegaD, overdamped } = dampingParameters(params);
  return overdamped ? Infinity : (2 * Math.PI) / omegaD;
}

/** 品质因数 Q = ω₀/(2β) */
export function qualityFactor(params) {
  const { beta, omega0 } = dampingParameters(params);
  return beta > 0 ? omega0 / (2 * beta) : Infinity;
}

/** 振幅衰减到 initialAmplitude/ratio 所需时间（s） */
export function decayTime(params, ratio = 20) {
  const { beta } = dampingParameters(params);
  return beta > 0 ? Math.log(ratio) / beta : Infinity;
}

export function createDampedState() {
  return { t: 0, x: 0, v: 0, amplitude: 0, energy: 0, finished: false };
}

/** 推进 dt 秒（解析解直接取值，无积分误差） */
export function stepDamped(state, params, dt) {
  if (state.finished) return state;
  state.t += dt;
  state.x = positionAt(state.t, params);
  state.v = velocityAt(state.t, params);
  state.amplitude = amplitudeAt(state.t, params);
  state.energy = energyAt(state.t, params);
  // 振幅衰减到初值的 2% 以下即认为演示结束
  if (params.initialAmplitude > 0 && state.amplitude < params.initialAmplitude * 0.02) {
    state.finished = true;
  }
  return state;
}

/**
 * 共振（人教版选择性必修第一册 · 2.8 共振）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 横梁（支撑点）水平简谐振动 x_b = X₀·cos(ωt)，各摆因此做受迫振动：
 *   θ'' = −(g/L)·sinθ − 2β·θ' + (ẍ_b/L)·cosθ
 * 摆的固有角频率 ω₀ = √(g/L)；驱动力频率 ω 接近 ω₀ 时振幅急剧增大（共振）。
 * 线性化稳态振幅 A(ω) = F / √((ω₀²−ω²)² + (2βω)²)，F = X₀·ω²/L。
 */

/** 各摆摆长相对驱摆摆长的比例（第 1、4 个与驱摆同长，即共振摆） */
export const PENDULUM_RATIOS = [1, 0.72, 1.35, 1, 1.7];
export const PENDULUM_COUNT = PENDULUM_RATIOS.length;

/** 单摆固有角频率 ω₀ = √(g/L) */
export function naturalFrequency({ length, gravity }) {
  return Math.sqrt(gravity / length);
}

/** 当前驱动力频率（rad/s）：驱摆固有频率 × (1 + detune/100) */
export function driveFrequency(params) {
  return naturalFrequency({ length: params.driverLength, gravity: params.gravity })
    * (1 + params.detune / 100);
}

/** 线性化稳态振幅（rad） */
export function steadyAmplitude({ length, gravity, driveFreq, damping, driveX0 }) {
  const omega0 = naturalFrequency({ length, gravity });
  const force = (driveX0 * driveFreq * driveFreq) / length;
  const denom = Math.sqrt((omega0 * omega0 - driveFreq * driveFreq) ** 2 + (2 * damping * driveFreq) ** 2);
  return denom > 0 ? force / denom : Infinity;
}

/** 共振摆（与驱摆同长）的固有频率（Hz） */
export function resonantFrequency(params) {
  return naturalFrequency({ length: params.driverLength, gravity: params.gravity }) / (2 * Math.PI);
}

export function createResonanceState(count = PENDULUM_COUNT) {
  return {
    t: 0,
    thetas: new Array(count).fill(0),
    omegas: new Array(count).fill(0),
    beamX: 0,
  };
}

/** 推进 dt 秒（半隐式积分，摆角限制在 ±1.4 rad 以内） */
export function stepResonance(state, params, dt) {
  const { lengths, gravity, damping, driveX0 } = params;
  const omega = driveFrequency(params);
  state.t += dt;

  const beamX = driveX0 * Math.cos(omega * state.t);
  const beamAccel = -driveX0 * omega * omega * Math.cos(omega * state.t);
  state.beamX = beamX;

  for (let i = 0; i < lengths.length; i++) {
    const omega0sq = gravity / lengths[i];
    const theta = state.thetas[i];
    const accel = -omega0sq * Math.sin(theta) - 2 * damping * state.omegas[i]
      + (beamAccel / lengths[i]) * Math.cos(theta);
    state.omegas[i] += accel * dt;
    state.thetas[i] = THREE_MATH_CLAMP(theta + state.omegas[i] * dt, -1.4, 1.4);
  }
  return state;
}

const THREE_MATH_CLAMP = (value, min, max) => Math.min(Math.max(value, min), max);

/** 各摆摆长（m） */
export function pendulumLengths(params) {
  return PENDULUM_RATIOS.map((ratio) => ratio * params.driverLength);
}

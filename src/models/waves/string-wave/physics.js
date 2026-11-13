/**
 * 绳波的形成与传播（人教版选择性必修第一册 · 3.1 波的形成）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 简谐横波 y(x,t) = A·sin(kx − ωt)：
 *   波速 v = √(T/μ)（张力 / 线密度）
 *   波长 λ = v/f，k = 2π/λ，ω = 2πf
 * 绳上每个质点只在平衡位置附近上下振动（横向速度 u = −Aω·cos(kx−ωt)），
 * 振动形式与能量沿绳传播，质点本身不随波迁移。
 */

/** 波速 v = √(T/μ) */
export function waveSpeed({ tension, linearDensity }) {
  return Math.sqrt(tension / linearDensity);
}

/** 波长 λ = v/f */
export function wavelengthOf({ tension, linearDensity, frequency }) {
  return waveSpeed({ tension, linearDensity }) / frequency;
}

/** 时刻 t 的位移场（m） */
export function displacementAt(x, t, params) {
  const v = waveSpeed(params);
  const k = (2 * Math.PI * params.frequency) / v;
  const omega = 2 * Math.PI * params.frequency;
  return params.amplitude * Math.sin(k * x - omega * t);
}

/** 质点的横向振动速度（m/s） */
export function particleVelocityAt(x, t, params) {
  const v = waveSpeed(params);
  const k = (2 * Math.PI * params.frequency) / v;
  const omega = 2 * Math.PI * params.frequency;
  return -params.amplitude * omega * Math.cos(k * x - omega * t);
}

/** 波峰位置（m，相对绳左端，随波向右迁移） */
export function crestPosition(t, params) {
  const lambda = wavelengthOf(params);
  const travelled = waveSpeed(params) * t;
  return ((travelled % lambda) + lambda) % lambda;
}

export function createStringState() {
  return { t: 0 };
}

/** 推进 dt 秒（波形为解析式，直接推进时间） */
export function stepString(state, _params, dt) {
  state.t += dt;
  return state;
}

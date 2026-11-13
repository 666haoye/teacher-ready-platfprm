/**
 * 气体实验定律（选择性必修第三册 2.2 / 2.3）
 *
 * 理想气体状态方程 pV = nRT（R = 8.314 J/(mol·K)）。
 * 三种等值过程：
 *   等温（玻意耳定律）  T 不变，pV = 常量，p ∝ 1/V
 *   等压（盖-吕萨克）   p 不变，V/T = 常量
 *   等容（查理定律）    V 不变，p/T = 常量
 *
 * 过程用进度 s∈[0,1] 线性推进变化量，另一量由状态方程求出，
 * 因此任何时刻三点 (p, V, T) 都严格满足 pV = nRT。
 */

export const GAS_CONSTANT = 8.314;

/** 过程枚举与中文名 */
export const PROCESSES = {
  isothermal: { label: '等温变化', keeps: 'T 不变', law: 'pV = 常量（玻意耳定律）' },
  isobaric: { label: '等压变化', keeps: 'p 不变', law: 'V/T = 常量（盖-吕萨克定律）' },
  isochoric: { label: '等容变化', keeps: 'V 不变', law: 'p/T = 常量（查理定律）' },
};

/** 过程总时长（秒） */
export const PROCESS_DURATION = 7;

/** 初态压强 p₀ = nRT₀/V₀（Pa），体积单位 L */
export function initialPressure({ amount, startTemperature, startVolume }) {
  return (amount * GAS_CONSTANT * startTemperature) / (startVolume / 1000);
}

/**
 * 某一进度下的状态。`ratio` 是「终态/初态」的比值（体积或温度，
 * 取决于过程类型），progress ∈ [0,1]。
 */
export function stateAt(progress, parameters) {
  const { process, amount, startTemperature, startVolume, ratio } = parameters;
  const s = Math.min(1, Math.max(0, progress));
  const factor = 1 + (ratio - 1) * s;

  let volume = startVolume;
  let temperature = startTemperature;

  if (process === 'isothermal') volume = startVolume * factor;
  else if (process === 'isobaric') {
    volume = startVolume * factor;
    temperature = startTemperature * factor;
  } else temperature = startTemperature * factor;

  const pressure = (amount * GAS_CONSTANT * temperature) / (volume / 1000);
  return { pressure, volume, temperature, factor, progress: s };
}

/** 气体对外做功 W = ∫p dV（J）。等温为对数，等压为 pΔV，等容为 0 */
export function gasWork(progress, parameters) {
  const { process, amount, startTemperature, startVolume } = parameters;
  const current = stateAt(progress, parameters);
  const v0 = startVolume / 1000;
  const v = current.volume / 1000;

  if (process === 'isothermal') {
    return amount * GAS_CONSTANT * startTemperature * Math.log(v / v0);
  }
  if (process === 'isobaric') {
    const p = initialPressure(parameters);
    return p * (v - v0);
  }
  return 0;
}

/** 内能变化 ΔU = (3/2)nRΔT（单原子理想气体，仅为教学参考） */
export function internalEnergy(progress, parameters) {
  const current = stateAt(progress, parameters);
  return 1.5 * parameters.amount * GAS_CONSTANT * (current.temperature - parameters.startTemperature);
}

/** p–V 图上的过程曲线采样（归一化到 0..1，供场景面板使用） */
export function pvCurve(parameters, samples = 64) {
  const points = [];
  let maxP = 0;
  let maxV = 0;
  for (let i = 0; i <= samples; i++) {
    const state = stateAt(i / samples, parameters);
    maxP = Math.max(maxP, state.pressure);
    maxV = Math.max(maxV, state.volume);
    points.push(state);
  }
  return points.map((state) => ({
    u: state.volume / maxV,
    v: state.pressure / maxP,
    pressure: state.pressure,
    volume: state.volume,
  }));
}

export function createGasState(parameters) {
  const initial = stateAt(0, parameters);
  return { t: 0, progress: 0, done: false, ...initial };
}

export function stepGas(state, parameters, dt) {
  state.t += dt;
  state.progress = Math.min(1, state.progress + dt / PROCESS_DURATION);
  Object.assign(state, stateAt(state.progress, parameters));
  state.done = state.progress >= 1;
  return state;
}

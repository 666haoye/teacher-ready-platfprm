/**
 * 热力学第一定律（选择性必修第三册 3.1 / 3.2）
 *
 * ΔU = W + Q
 * 其中 W 为外界对气体做的功（压缩为正、膨胀为负），
 * Q 为气体吸收的热量（吸热为正、放热为负）。
 *
 * 内能与温度的关系（单原子理想气体）：U = (3/2)nRT，
 * 因此 ΔT = ΔU / (1.5·n·R)。
 * 压强由状态方程给出 p = nRT/V；体积变化按「准静态、压强近似不变」
 * 折算 ΔV = −W/p₀，仅用于活塞位置的示意（见模型假设）。
 */

export const GAS_CONSTANT = 8.314;
/** 单原子理想气体的定容摩尔热容 C_V = (3/2)R */
export const CV = 1.5 * GAS_CONSTANT;

/** 过程总时长（秒） */
export const PROCESS_DURATION = 8;

/** 初态压强 p₀ = nRT₀/V₀（Pa），体积单位 L */
export function initialPressure({ amount, startTemperature, startVolume }) {
  return (amount * GAS_CONSTANT * startTemperature) / (startVolume / 1000);
}

/** 某一进度下的能量与状态量 */
export function stateAt(progress, parameters) {
  const s = Math.min(1, Math.max(0, progress));
  const heat = parameters.heat * s;
  const work = parameters.work * s;
  const deltaU = heat + work;

  const p0 = initialPressure(parameters);
  const volumeL = Math.max(0.25, parameters.startVolume - (work / p0) * 1000);
  const temperature = parameters.startTemperature + deltaU / (parameters.amount * CV);
  const pressure = (parameters.amount * GAS_CONSTANT * Math.max(temperature, 1)) / (volumeL / 1000);

  return {
    progress: s,
    heat,
    work,
    deltaU,
    internalEnergy: 1.5 * parameters.amount * GAS_CONSTANT * Math.max(temperature, 1),
    temperature,
    volume: volumeL,
    pressure,
  };
}

export function createFirstLawState(parameters) {
  return { t: 0, ...stateAt(0, parameters) };
}

export function stepFirstLaw(state, parameters, dt) {
  state.t += dt;
  state.progress = Math.min(1, state.progress + dt / PROCESS_DURATION);
  Object.assign(state, stateAt(state.progress, parameters));
  return state;
}

/** 三类能量条的归一化高度（以 |ΔU|、|W|、|Q| 的最大值为参考，便于对比） */
export function energyBars(state) {
  const scale = Math.max(Math.abs(state.work), Math.abs(state.heat), Math.abs(state.deltaU), 1e-6);
  return [
    { key: 'work', value: state.work, height: state.work / scale },
    { key: 'heat', value: state.heat, height: state.heat / scale },
    { key: 'deltaU', value: state.deltaU, height: state.deltaU / scale },
  ];
}

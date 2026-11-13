/**
 * 闭合电路的欧姆定律（必修三 12.2）
 *
 * 电源有电动势 ε 与内阻 r，外电路电阻 R 由小到大连续滑动：
 *   I = ε/(R+r)，U = ε − I·r = εR/(R+r)
 *   P_out = I²R = ε²R/(R+r)²，P_in = I²r，P_total = ε²/(R+r)
 * 输出功率在 R = r 时最大，P_max = ε²/(4r)；R→0 时即短路，I = ε/r。
 *
 * 纯函数内核，不依赖 DOM / Three.js。
 */

/** 外阻扫描的起点（Ω），接近短路 */
export const SWEEP_MIN = 0.1;
/** 外阻扫描总时长（秒） */
export const SWEEP_DURATION = 8;

/** 干路电流 I = ε/(R+r) */
export function currentAt({ emf, internalResistance, externalResistance }) {
  return emf / (Math.max(externalResistance, 0) + internalResistance);
}

/** 路端电压 U = ε − I·r */
export function terminalVoltageAt(parameters) {
  return parameters.emf - currentAt(parameters) * parameters.internalResistance;
}

/** 外电路输出功率 P = I²R */
export function outputPowerAt(parameters) {
  const i = currentAt(parameters);
  return i * i * Math.max(parameters.externalResistance, 0);
}

/** 内阻发热功率 P = I²r */
export function internalPowerAt(parameters) {
  const i = currentAt(parameters);
  return i * i * parameters.internalResistance;
}

/** 电源总功率 P = εI */
export function totalPowerAt(parameters) {
  return parameters.emf * currentAt(parameters);
}

/** 效率 η = U/ε = R/(R+r) */
export function efficiencyAt(parameters) {
  return parameters.externalResistance / (parameters.externalResistance + parameters.internalResistance);
}

/** 最大输出功率 ε²/(4r)，在 R = r 时取得 */
export function maxOutputPower({ emf, internalResistance }) {
  return (emf * emf) / (4 * internalResistance);
}

/** 短路电流 ε/r */
export function shortCircuitCurrent({ emf, internalResistance }) {
  return emf / internalResistance;
}

/** 外阻随时间线性滑动（单调递增，便于直接作为图表横轴） */
export function resistanceAt(t, { maxResistance }) {
  const progress = Math.min(1, Math.max(0, t / SWEEP_DURATION));
  return SWEEP_MIN + (maxResistance - SWEEP_MIN) * progress;
}

export function createCircuitState() {
  return { t: 0, progress: 0, externalResistance: SWEEP_MIN, done: false };
}

export function stepCircuit(state, parameters, dt) {
  state.t += dt;
  state.progress = Math.min(1, state.progress + dt / SWEEP_DURATION);
  state.externalResistance = resistanceAt(state.t, parameters);
  state.done = state.progress >= 1;
  return state;
}

/**
 * U–R 与 P–R 曲线采样（供场景内的曲线面板绘制）。
 * 返回归一化到 [0,1] 的画布坐标，调用方按面板尺寸缩放。
 */
export function characteristicCurves({ emf, internalResistance, maxResistance }, samples = 80) {
  const voltage = [];
  const power = [];
  for (let i = 0; i <= samples; i++) {
    const r = SWEEP_MIN + ((maxResistance - SWEEP_MIN) * i) / samples;
    const parameters = { emf, internalResistance, externalResistance: r };
    voltage.push({
      r,
      u: terminalVoltageAt(parameters) / emf,
      i: currentAt(parameters) / shortCircuitCurrent({ emf, internalResistance }),
    });
    power.push({
      r,
      p: outputPowerAt(parameters) / maxOutputPower({ emf, internalResistance }),
    });
  }
  return { voltage, power };
}

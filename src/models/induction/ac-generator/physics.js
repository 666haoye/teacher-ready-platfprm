/**
 * 交变电流的产生（选择性必修二 3.1 / 3.2）
 *
 * 矩形线圈在匀强磁场中绕垂直于磁场的轴匀速转动：
 *   磁通量 Φ = BS·cos(ωt)（从中性面开始计时，t=0 时 Φ 最大、e=0）
 *   电动势 e = −N·dΦ/dt = NBSω·sin(ωt)
 *   峰值 E_m = NBSω，有效值 E = E_m/√2，周期 T = 2π/ω = 1/f
 *
 * 纯函数内核，不依赖 DOM / Three.js。
 */

/** 峰值电动势 E_m = NBSω（V） */
export function peakEmf({ turns, field, area, frequency }) {
  return turns * field * area * 2 * Math.PI * frequency;
}

/** 有效值 E = E_m/√2（V） */
export function rmsEmf(parameters) {
  return peakEmf(parameters) / Math.SQRT2;
}

/** 角速度 ω = 2πf（rad/s） */
export function angularSpeed({ frequency }) {
  return 2 * Math.PI * frequency;
}

/** 瞬时电动势 e(t) = E_m sin(ωt)（V） */
export function emfAt(t, parameters) {
  return peakEmf(parameters) * Math.sin(angularSpeed(parameters) * t);
}

/** 磁通量 Φ(t) = BS·cos(ωt)（Wb） */
export function fluxAt(t, { field, area, frequency }) {
  return field * area * Math.cos(2 * Math.PI * frequency * t);
}

/** 线圈法线与磁场方向的夹角（度） */
export function angleDegAt(t, { frequency }) {
  return (((2 * Math.PI * frequency * t * 180) / Math.PI) % 360 + 360) % 360;
}

/** 瞬时电流 i(t) = e/R（A） */
export function currentAt(t, parameters) {
  return emfAt(t, parameters) / parameters.resistance;
}

/** 瞬时功率 p(t) = e²/R（W） */
export function powerAt(t, parameters) {
  const emf = emfAt(t, parameters);
  return (emf * emf) / parameters.resistance;
}

/** 一个周期内的波形采样（供场景内 e–t 面板绘制），返回归一化到 [-1,1] 的值 */
export function waveformSamples(parameters, count = 96) {
  const period = 1 / parameters.frequency;
  const points = [];
  for (let i = 0; i <= count; i++) {
    const t = (period * i) / count;
    points.push({ t: i / count, e: Math.sin((2 * Math.PI * i) / count), at: t });
  }
  return points;
}

export function createGeneratorState() {
  return { t: 0, emf: 0, flux: 0, angle: 0, current: 0 };
}

export function stepGenerator(state, parameters, dt) {
  state.t += dt;
  state.emf = emfAt(state.t, parameters);
  state.flux = fluxAt(state.t, parameters);
  state.angle = angleDegAt(state.t, parameters);
  state.current = currentAt(state.t, parameters);
  return state;
}

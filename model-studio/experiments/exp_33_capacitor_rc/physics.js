/**
 * 观察电容器的充、放电现象 — 纯物理内核（SI 单位与常用教学单位清晰转换）
 *
 * 参数约定：
 *   U0 : 电源电压 (V)
 *   Rk : 串联电阻 (kΩ) -> R = Rk * 1000 (Ω)
 *   Cu : 电容器电容 (μF) -> C = Cu * 1e-6 (F)
 *
 * 方向约定：
 *   充电电流为正（电源正极 -> 电容器正极板），放电电流为负（电容器正极板 -> 电阻放电）。
 */
import { clamp, trapezoidIntegral } from '../../shared/math.js';

export const DEFAULT_PARAMS = {
  U0: 6.0,   // V
  Rk: 2.0,   // kΩ
  Cu: 1000,  // μF
};

/** 时间常数 τ = R · C（单位：s） */
export function timeConstant({ Rk, Cu }) {
  const R = Math.max(1e-6, Number(Rk) * 1000);
  const C = Math.max(1e-12, Number(Cu) * 1e-6);
  return R * C;
}

/** 最大峰值电流 I0 = U0 / R（单位：mA） */
export function peakCurrentMa({ U0, Rk }) {
  return Number(U0) / Math.max(1e-6, Number(Rk));
}

/**
 * 解析计算经过局部时间 tLocal (s) 后的 RC 电路瞬时状态
 * @param {{U0: number, Rk: number, Cu: number}} params
 * @param {'charge'|'discharge'|'open'} mode
 * @param {number} uStart 本阶段初始电容电压 (V)
 * @param {number} tLocal 本阶段已流逝时间 (s)
 */
export function evaluateRC(params, mode, uStart, tLocal) {
  const U0 = clamp(Number(params.U0), 0.1, 24);
  const Rk = clamp(Number(params.Rk), 0.1, 20);
  const Cu = clamp(Number(params.Cu), 10, 10000);
  const tau = timeConstant({ Rk, Cu });
  const dt = Math.max(0, Number(tLocal) || 0);
  const u0 = clamp(Number(uStart) || 0, 0, U0);

  let uC = u0;
  let iMa = 0;

  if (mode === 'charge') {
    const expTerm = Math.exp(-dt / tau);
    uC = U0 - (U0 - u0) * expTerm;
    iMa = ((U0 - u0) / Rk) * expTerm;
  } else if (mode === 'discharge') {
    const expTerm = Math.exp(-dt / tau);
    uC = u0 * expTerm;
    iMa = -(u0 / Rk) * expTerm;
  }

  const C = Cu * 1e-6;
  const qMc = C * uC * 1000; // mC
  const energyMj = 0.5 * C * uC * uC * 1000; // mJ

  return {
    tau,
    uC,
    iMa,
    qMc,
    energyMj,
    chargeRatio: U0 > 0 ? clamp(uC / U0, 0, 1) : 0,
  };
}

/**
 * 生成理论参考曲线（用于 2D 定量面板叠加理论虚线）
 */
export function sampleTheoreticalCurve(params, mode, uStart, tMax, steps = 120) {
  const count = Math.max(2, steps);
  const iPoints = [];
  const uPoints = [];
  for (let k = 0; k <= count; k += 1) {
    const t = (tMax * k) / count;
    const st = evaluateRC(params, mode, uStart, t);
    iPoints.push({ x: t, y: st.iMa });
    uPoints.push({ x: t, y: st.uC });
  }
  return { iPoints, uPoints };
}

/**
 * 通过 i-t 曲线积分面积估算电荷量 Q (mC) 与电容 C (μF)
 * @param {{x: number, y: number}[]} iPoints x 为时间 s，y 为电流 mA
 * @param {number} deltaU 电压变化量 ΔuC (V)
 */
export function estimateFromArea(iPoints, deltaU) {
  const qMc = trapezoidIntegral(iPoints); // mA · s = mC
  const absDeltaU = Math.abs(Number(deltaU) || 0);
  const estimatedCu = absDeltaU > 0.05 ? (Math.abs(qMc) / absDeltaU) * 1000 : NaN;
  return { qMc, estimatedCu };
}

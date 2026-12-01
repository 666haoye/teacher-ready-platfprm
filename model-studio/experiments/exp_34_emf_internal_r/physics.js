/**
 * 测量电源的电动势和内阻 — 纯物理计算内核（无 DOM 依赖，绝不产生 NaN）
 *
 * 物理模型：
 *   闭合电路欧姆定律：E = U + I_total · r，其中路端电压 U = I_R · R
 *   1) 理想电表模式 ('ideal')：
 *        I = E / (R + r)
 *        U = E · R / (R + r) = E - I · r
 *        P_out = U · I = E² · R / (R + r)²
 *        断路 (switchClosed = false 或 R → ∞) 时：I = 0, U = E, P_out = 0
 *        当 R = r 时，输出功率取最大值：P_max = E² / (4r)
 *   2) 计入电压表分流系统误差模式 ('voltmeter_shunt')：
 *        电流表测外电阻支路电流 I_A = U / R，电压表内阻 Rv 并联在外电路两端分流 I_V = U / Rv
 *        等效电动势 E_eff = E · Rv / (Rv + r) < E
 *        等效内阻   r_eff = r · Rv / (Rv + r) < r
 *        测量直线满足：U = E_eff - I_A · r_eff
 */
import { clamp, linearRegression } from '../../shared/math.js';

export const DEFAULT_PARAMS = {
  E: 1.5,            // 电源电动势 (V)
  r: 0.8,            // 电源内阻 (Ω)
  R: 2.2,            // 滑动变阻器接入电阻 (Ω)
  Rv: 20.0,          // 电压表内阻（仅在 voltmeter_shunt 模式下启用，教学放大便于直观对比截距/斜率偏移）
  switchClosed: true,
  meterMode: 'ideal', // 'ideal' | 'voltmeter_shunt'
};

export const R_RANGE = { min: 0.2, max: 10.0 };
export const E_RANGE = { min: 1.2, max: 3.0 };
export const INTR_RANGE = { min: 0.2, max: 2.0 };

/**
 * 电源最大输出功率 P_max = E² / (4r)
 */
export function maxOutputPower(E, r) {
  const safeE = clamp(Number(E), 0.1, 24);
  const safeR = clamp(Number(r), 0.05, 20);
  return (safeE * safeE) / (4 * safeR);
}

/**
 * 计算当前电路各物理量（支持 R = Infinity 断路极限）
 */
export function evaluateCircuit(rawParams = {}) {
  const E = clamp(Number(rawParams.E ?? DEFAULT_PARAMS.E), E_RANGE.min, E_RANGE.max);
  const r = clamp(Number(rawParams.r ?? DEFAULT_PARAMS.r), INTR_RANGE.min, INTR_RANGE.max);
  const Rv = clamp(Number(rawParams.Rv ?? DEFAULT_PARAMS.Rv), 2, 1e6);
  const meterMode = rawParams.meterMode === 'voltmeter_shunt' ? 'voltmeter_shunt' : 'ideal';
  const rawR = rawParams.R ?? DEFAULT_PARAMS.R;
  const isInfiniteR = rawR === Infinity || Number(rawR) > 1e6;
  const switchClosed = Boolean(rawParams.switchClosed ?? DEFAULT_PARAMS.switchClosed) && !isInfiniteR;
  const R = isInfiniteR ? R_RANGE.max : clamp(Number(rawR), R_RANGE.min, R_RANGE.max);

  const isShunt = meterMode === 'voltmeter_shunt';
  const E_eff = isShunt ? (E * Rv) / (Rv + r) : E;
  const r_eff = isShunt ? (r * Rv) / (Rv + r) : r;
  const P_max = maxOutputPower(E, r);

  if (!switchClosed) {
    // 断路情形：外电路断开，电流表读数 I = 0
    const U = isShunt ? E_eff : E;
    const I_V = isShunt ? U / Rv : 0;
    return {
      E,
      r,
      R: isInfiniteR ? R_RANGE.max : R,
      Rv,
      switchClosed: false,
      isOpenCircuit: true,
      meterMode,
      I: 0,
      I_total: I_V,
      U,
      P_out: 0,
      P_total: E * I_V,
      P_internal: I_V * I_V * r,
      P_max,
      eta: 1,
      E_eff,
      r_eff,
      sliderRatio: 1,
    };
  }

  let I = 0;
  let I_total = 0;
  let U = 0;

  if (isShunt) {
    const Req = (R * Rv) / (R + Rv);
    I_total = E / (r + Req);
    U = I_total * Req;
    I = U / R; // 电流表测量通过变阻器 R 的电流
  } else {
    I = E / (R + r);
    I_total = I;
    U = I * R;
  }

  const P_out = U * I;
  const P_total = E * I_total;
  const P_internal = I_total * I_total * r;
  const eta = P_total > 1e-12 ? clamp(P_out / P_total, 0, 1) : 0;
  const sliderRatio = clamp((R - R_RANGE.min) / (R_RANGE.max - R_RANGE.min), 0, 1);

  return {
    E,
    r,
    R,
    Rv,
    switchClosed: true,
    isOpenCircuit: false,
    meterMode,
    I,
    I_total,
    U,
    P_out,
    P_total,
    P_internal,
    P_max,
    eta,
    E_eff,
    r_eff,
    sliderRatio,
  };
}

/**
 * 最小二乘法拟合 U-I 散点（U = intercept + slope · I = E_est - r_est · I）
 * 永不返回 NaN；样本不足或退化时 valid=false 且数值安全归零。
 * @param {{I: number, U: number}[]} samples
 */
export function fitUIPoints(samples = []) {
  const pts = (samples ?? [])
    .filter((s) => Number.isFinite(s?.I) && Number.isFinite(s?.U))
    .map((s) => ({ x: s.I, y: s.U }));

  const reg = linearRegression(pts);
  if (!reg.valid) {
    return {
      valid: false,
      n: reg.n,
      slope: 0,
      intercept: 0,
      r2: 0,
      E_est: 0,
      r_est: 0,
      I_short_est: 0,
    };
  }

  const E_est = reg.intercept;
  const r_est = -reg.slope;
  const I_short_est = r_est > 1e-6 ? E_est / r_est : 0;

  return {
    valid: true,
    n: reg.n,
    slope: reg.slope,
    intercept: reg.intercept,
    r2: reg.r2,
    E_est,
    r_est,
    I_short_est,
  };
}

/**
 * 生成理论 U-I 参考线端点（从 I=0 到最大显示电流）
 */
export function sampleTheoreticalUILine(params, useEffective = false) {
  const st = evaluateCircuit({ ...params, switchClosed: true });
  const E_line = useEffective ? st.E_eff : st.E;
  const r_line = useEffective ? st.r_eff : st.r;
  const iShort = E_line / Math.max(0.05, r_line);
  return [
    { x: 0, y: E_line },
    { x: iShort, y: 0 },
  ];
}

/**
 * 生成输出功率 P_out 随外电阻 R 变化曲线（用于突出 R = r 时 P 达最大值）
 */
export function samplePowerVsR(params, rMax = R_RANGE.max, steps = 90) {
  const count = Math.max(10, steps);
  const points = [];
  const rMin = 0.05;
  for (let k = 0; k <= count; k += 1) {
    const R = rMin + ((rMax - rMin) * k) / count;
    const st = evaluateCircuit({ ...params, R, switchClosed: true });
    points.push({ x: R, y: st.P_out });
  }
  return points;
}

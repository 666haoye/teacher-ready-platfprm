/**
 * 理想变压器与远距离输电（选择性必修二 3.3 / 3.4）
 *
 * 单位一律 SI：电压 U (V)、电流 I (A)、功率 P (W)、电阻 R (Ω)、
 * 频率 f (Hz)、磁通 Φ (Wb)、时间 t (s)。除瞬时电动势外，电压/电流均为有效值。
 *
 * 设原线圈匝数 N₁ = 100 固定，升压匝数比 k = n₂/n₁（降压变取倒数 1/k）。
 * 理想变压器无铜损铁损、无漏磁，原副边功率相等：U₂ = k·U₁，I₂ = I₁/k。
 * 发电机输出功率 P 恒定、功率因数取 1，输电线用集中电阻 R线 等效。
 *
 *   U₂     = k · U₁                        升压后输电电压
 *   I_line = P / U₂                       输电线电流
 *   ΔU     = I_line · R线                 线路电压降
 *   P_loss = I_line² · R线 = (P/U₂)²·R线  线路损耗功率
 *   U₃     = U₂ − ΔU                     用户端（降压变原边）电压
 *   P_user = U₃ · I_line = P − P_loss     用户得到的功率
 *   η      = P_user / P ∈ [0,1]          输电效率（夹在 [0,1]）
 *   U₄     = U₃ / k                      降压后负载电压
 *   I₁     = P / U₁ = k · I_line         原边电流
 *
 * 被动负载要求 U₃≥0，即 P·R线≤U₂²。超出此条件时，设定功率没有对应的稳态。
 * ★ 核心探究结论：在有效工况内，P_loss = (P/U₂)²·R线 ∝ 1/U₂²。
 *   输送功率 P 一定时把输电电压提高 10 倍（k 提高 10 倍），
 *   线路电流降为 1/10，线路损耗 P_loss 降为原来的 1/100，效率显著提高。
 *   这也是远距离输电必须采用高压的根本原因。
 *
 * 铁芯磁通（正弦交流变压器公式，常数 4.44 = 2π/√2）：
 *   Φ_m = U₁ / (4.44 · f · N₁)          磁通峰值；f 越大所需磁通越小
 * 为把真实周期 1/f（50 Hz 时 0.02 s）放慢到可观察，动画统一使用
 * VISUAL_PERIOD = 2.4 s；磁通滞后电动势 90°：
 *   Φ(t)  = −Φ_m · cos(2πt / VISUAL_PERIOD)
 *   e₁(t) = √2 · U₁ · sin(2πt / VISUAL_PERIOD)
 *   e₂(t) = k · e₁(t)
 *
 * 纯函数内核：不 import three、不碰 DOM，可在 Node 中直接单测。
 */

/** 原线圈匝数 N₁（固定） */
export const N1 = 100;
/** 可视化周期（s）：把 50 Hz 的一个周期放慢到约 2.4 s */
export const VISUAL_PERIOD = 2.4;
/** 每侧预建的线圈环数 */
export const COIL_RINGS = 10;
/** 磁通流线小球数 */
export const FLUX_DOTS = 24;
/** 电流光点小球数 */
export const CURRENT_DOTS = 16;
/** 输电塔数量 */
export const PYLON_COUNT = 3;

/** 除零与退化兜底：U₂、k、f 的下限 */
const EPS = 1e-6;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

/** 把任意输入规整为有限、非负的物理量（字段缺失时给出合理缺省值）。 */
function inputs(p = {}) {
  const u1 = Math.max(finite(p.sourceVoltage, 220), 0);
  const k = Math.max(finite(p.turnsRatio, 10), EPS);
  const P = Math.max(finite(p.power, 10000), 0);
  const R = Math.max(finite(p.lineResistance, 10), 0);
  const f = Math.max(finite(p.frequency, 50), EPS);
  return { u1, k, P, R, f };
}

/** 磁通峰值 Φ_m = U₁/(4.44·f·N₁)（Wb） */
export function peakFlux(p) {
  const { u1, f } = inputs(p);
  return u1 / (4.44 * f * N1);
}

/**
 * 完整稳态解。返回的键与界面观测量一一对应，另附若干供场景可视化用的中间量。
 * feasible=false 时，依赖线路稳态的观测以 0 占位。
 */
export function steadyState(p) {
  const { u1, k, P, R, f } = inputs(p);
  const secondaryVoltage = k * u1;
  const feasible = P === 0 || (secondaryVoltage > 0 && P * R <= secondaryVoltage ** 2);
  const lineCurrent = feasible && secondaryVoltage > 0 ? P / secondaryVoltage : 0;
  const voltageDrop = lineCurrent * R;                    // ΔU = I_line·R线
  const lineLoss = Math.min(P, lineCurrent * voltageDrop); // P_loss = (P/U₂)²·R线
  const userVoltage = feasible ? Math.max(0, secondaryVoltage - voltageDrop) : 0;
  const deliveredPower = userVoltage * lineCurrent;       // P_user = U₃·I_line
  const efficiency = P > 0 ? clamp(deliveredPower / P, 0, 1) : 0; // η ∈ [0,1]
  const loadVoltage = userVoltage / k;                    // U₄ = U₃/k
  const primaryCurrent = k * lineCurrent;

  return {
    // —— 界面观测量 ——
    feasible,
    primaryCurrent,
    lineCurrent,
    lineLoss,
    userVoltage,
    efficiency,
    loadVoltage,
    deliveredPower,
    // —— 场景可视化用中间量 ——
    secondaryVoltage,
    voltageDrop,
    peakFlux: u1 / (4.44 * f * N1),
    sourceVoltage: u1,
    turnsRatio: k,
    power: P,
    lineResistance: R,
    frequency: f,
  };
}

/**
 * 瞬时波形。t 为模拟时间（s），周期固定为 VISUAL_PERIOD。
 * 磁通滞后电动势 90°：Φ = −Φ_m·cos，e₁ = √2·U₁·sin，e₂ = k·e₁。
 */
export function waveform(t, p) {
  const { u1, k, f } = inputs(p);
  const phiM = u1 / (4.44 * f * N1);
  const phase = (2 * Math.PI * finite(t)) / VISUAL_PERIOD;
  const emfPrimary = Math.SQRT2 * u1 * Math.sin(phase);
  return {
    flux: -phiM * Math.cos(phase),
    emfPrimary,
    emfSecondary: k * emfPrimary,
  };
}

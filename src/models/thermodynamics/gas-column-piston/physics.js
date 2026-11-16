/**
 * 理想气体三类计算（液柱 / 活塞 / 变质量充气）—— 纯函数物理内核
 *
 * 公式（全部 SI）：
 *   状态方程          pV = nRT，R = 8.314 J/(mol·K)
 *   活塞受力平衡      p = p₀ + mg/S          （外界载荷把压强「锁定」）
 *   液柱受力平衡      p = p₀ + ρgh          （水银 ρ = 13600 kg/m³）
 *   恒容变质量充气    n(t) = n₀ + λt，p(t) = n(t)RT/V₀，V = V₀
 *   等压升温          V(t) = nR(T₀ + βt)/p，气柱高度 H = V/S
 *   净受力            F_net = (p − p_ext)·S（力学平衡时为 0）
 *   pV 乘积           pV = nRT
 *
 * 教学要点：先受力分析定 p，再用状态方程求 V；不能把 p 和 V 同时当自由未知量。
 * 坐标：y 竖直向上为气柱高度方向；观测量中压强以 kPa 输出，其余为 SI。
 */
const EPS = 1e-9;

export const GAS_CONSTANT = 8.314;
export const MERCURY_DENSITY = 13600;
export const GRAVITY = 9.8;
export const HEAT_RATE = 8;       // K/s，活塞 / 液柱模式的准静态升温速率
export const FILL_RATE = 0.02;    // mol/s，充气模式的质量流率
export const RIGID_VOLUME = 0.02; // m³，刚性容器体积

const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, finite(v, lo)));
const positive = (v, fb = EPS) => Math.max(fb, finite(v, fb));

export const MODES = ['piston', 'liquid', 'inflate'];

export function normalizedMode(mode) {
  return MODES.includes(mode) ? mode : 'piston';
}

/** 外界载荷压强 p_ext (Pa)。三种题型唯一的区别就在这里。 */
export function externalPressureOf(params) {
  const p0 = positive(params.atmPressure, 101) * 1000;
  const mode = normalizedMode(params.mode);
  if (mode === 'liquid') {
    return p0 + MERCURY_DENSITY * GRAVITY * clamp(params.liquidHeight, 0, 2);
  }
  if (mode === 'piston') {
    const mass = Math.max(0, finite(params.pistonMass, 0));
    return p0 + mass * GRAVITY / positive(params.pistonArea, 0.002);
  }
  return p0;
}

/** 当前温度 (K)：活塞 / 液柱等压升温，充气模式保持恒温。 */
export function temperatureAt(time, params) {
  const base = clamp(params.temperature, 1, 5000);
  const t = Math.max(0, finite(time, 0));
  return normalizedMode(params.mode) === 'inflate' ? base : Math.min(5000, base + HEAT_RATE * t);
}

/** 当前物质的量 (mol)：仅充气模式随时间增长。 */
export function molesAt(time, params) {
  const n0 = clamp(params.amount, 1e-4, 100);
  const t = Math.max(0, finite(time, 0));
  return normalizedMode(params.mode) === 'inflate' ? Math.min(100, n0 + FILL_RATE * t) : n0;
}

export function computeState(time, params) {
  const mode = normalizedMode(params.mode);
  const T = temperatureAt(time, params);
  const n = molesAt(time, params);
  const area = positive(params.pistonArea, 0.002);
  const pExt = externalPressureOf(params);

  let pressure; // Pa
  let volume;  // m³
  if (mode === 'inflate') {
    pressure = n * GAS_CONSTANT * T / RIGID_VOLUME;
    volume = RIGID_VOLUME;
  } else {
    pressure = pExt;
    volume = n * GAS_CONSTANT * T / Math.max(EPS, pressure);
  }

  const gasHeight = volume / area;
  const pressureDiff = pressure - pExt;
  return {
    temperature: T,
    pressure: pressure / 1000,
    volume,
    gasHeight,
    externalPressure: pExt / 1000,
    pressureDiff: pressureDiff / 1000,
    netForce: pressureDiff * area,
    moles: n,
    pvProduct: pressure * volume,
  };
}

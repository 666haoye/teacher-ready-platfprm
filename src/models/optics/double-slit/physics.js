/**
 * 双缝干涉（选择性必修第一册 4.3）
 *
 * 两条相干光在屏上叠加，光程差 δ = d·sinθ ≈ d·y/L：
 *   δ = kλ        → 亮纹（加强）
 *   δ = (k+½)λ    → 暗纹（减弱）
 * 相邻亮纹间距 Δx = Lλ/d，屏上光强分布
 *   I(y) = I₀·cos²(π·d·y/(λ·L))
 *
 * 长度统一用米计算，对外用 mm / nm 展示。
 */

/** 探针在屏上扫描的总时长（秒） */
export const PROBE_DURATION = 8;

/** 条纹间距 Δx = Lλ/d（m） */
export function fringeSpacing({ wavelength, slitSeparation, screenDistance }) {
  return (screenDistance * wavelength * 1e-9) / (slitSeparation * 1e-3);
}

/** 光程差 δ = d·y/L（m） */
export function pathDifference(y, parameters) {
  return (parameters.slitSeparation * 1e-3 * y) / parameters.screenDistance;
}

/** 归一化光强 I/I₀ = cos²(π·δ/λ) ∈ [0,1] */
export function intensityAt(y, parameters) {
  const delta = pathDifference(y, parameters);
  const phase = Math.PI * (delta / (parameters.wavelength * 1e-9));
  const c = Math.cos(phase);
  return c * c;
}

/** 该点属于第几级条纹；亮纹返回整数，暗纹返回 k+0.5 */
export function orderAt(y, parameters) {
  return pathDifference(y, parameters) / (parameters.wavelength * 1e-9);
}

/** 屏上某宽度内可见的亮纹条数 */
export function brightCount(parameters, width) {
  const spacing = fringeSpacing(parameters);
  return Math.floor(width / spacing) + 1;
}

/**
 * 屏上的干涉条纹采样：沿屏高方向返回一串 { u, intensity }，
 * u ∈ [0,1] 对应屏上位置，供渲染层生成条纹颜色。
 */
export function fringeProfile(parameters, width, samples = 240) {
  const points = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const y = (u - 0.5) * width;
    points.push({ u, y, intensity: intensityAt(y, parameters) });
  }
  return points;
}

/**
 * 可见光波长 → RGB（0..1）。用常用的分段近似，
 * 让 400 nm 紫、550 nm 绿、700 nm 红的条纹颜色符合直觉。
 */
export function wavelengthToRgb(nanometers) {
  const wl = Math.min(780, Math.max(380, nanometers));
  let r = 0;
  let g = 0;
  let b = 0;
  if (wl < 440) {
    r = -(wl - 440) / 60;
    b = 1;
  } else if (wl < 490) {
    g = (wl - 440) / 50;
    b = 1;
  } else if (wl < 510) {
    g = 1;
    b = -(wl - 510) / 20;
  } else if (wl < 580) {
    r = (wl - 510) / 70;
    g = 1;
  } else if (wl < 645) {
    r = 1;
    g = -(wl - 645) / 65;
  } else {
    r = 1;
  }
  // 边缘亮度衰减，避免 380 nm 与 780 nm 出现突兀的纯色
  let factor = 1;
  if (wl < 420) factor = 0.3 + (0.7 * (wl - 380)) / 40;
  else if (wl > 700) factor = 0.3 + (0.7 * (780 - wl)) / 80;
  return { r: r * factor, g: g * factor, b: b * factor };
}

export function createDoubleSlitState() {
  return { t: 0, probeY: 0 };
}

/** 探针从屏的一端匀速扫到另一端，便于把 I–y 曲线直接画成图表 */
export function stepDoubleSlit(state, parameters, dt) {
  const width = parameters.screenWidth / 1000;
  state.t += dt;
  const progress = Math.min(1, state.t / PROBE_DURATION);
  state.probeY = (progress - 0.5) * width;
  return state;
}

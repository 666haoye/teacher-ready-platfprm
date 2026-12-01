/**
 * 共享数学与物理数据处理工具（无 DOM 依赖，Node 单测与浏览器共用）
 */

export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function roundTo(value, digits = 3) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function formatNumber(value, digits = 2, fallback = '—') {
  if (!Number.isFinite(value)) return fallback;
  const normalized = Math.abs(value) < 10 ** -(digits + 2) ? 0 : value;
  return normalized.toFixed(digits);
}

export function formatSci(value, digits = 2, fallback = '—') {
  if (!Number.isFinite(value)) return fallback;
  if (value === 0) return (0).toFixed(digits);
  const exp = Math.floor(Math.log10(Math.abs(value)));
  if (exp >= -2 && exp <= 3) return formatNumber(value, digits, fallback);
  const mantissa = value / (10 ** exp);
  return `${mantissa.toFixed(digits)}×10^${exp}`;
}

export function linspace(start, end, count) {
  if (!Number.isInteger(count) || count < 1) return [];
  if (count === 1) return [start];
  const step = (end - start) / (count - 1);
  return Array.from({ length: count }, (_, i) => start + i * step);
}

/**
 * 最小二乘线性拟合 y = slope * x + intercept，返回斜率、截距与决定系数 R²
 * @param {{x: number, y: number}[]} points
 */
export function linearRegression(points) {
  const valid = (points ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const n = valid.length;
  if (n < 2) {
    return { valid: false, n, slope: 0, intercept: 0, r2: 0 };
  }
  let sumX = 0;
  let sumY = 0;
  for (const p of valid) {
    sumX += p.x;
    sumY += p.y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of valid) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx === 0) {
    return { valid: false, n, slope: 0, intercept: meanY, r2: 0 };
  }
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  let ssRes = 0;
  for (const p of valid) {
    const err = p.y - (slope * p.x + intercept);
    ssRes += err * err;
  }
  const r2 = syy === 0 ? 1 : clamp(1 - ssRes / syy, 0, 1);
  return { valid: true, n, slope, intercept, r2 };
}

/**
 * 梯形法数值积分 ∫ y(x) dx（适用于 i-t 面积算电荷量 Q、P-V 图算功 W 等）
 * @param {{x: number, y: number}[]} points 按 x 升序排列
 */
export function trapezoidIntegral(points) {
  const valid = (points ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (valid.length < 2) return 0;
  let area = 0;
  for (let i = 1; i < valid.length; i += 1) {
    area += 0.5 * (valid[i - 1].y + valid[i].y) * (valid[i].x - valid[i - 1].x);
  }
  return area;
}

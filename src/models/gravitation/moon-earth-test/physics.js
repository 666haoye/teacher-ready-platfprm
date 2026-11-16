/**
 * 月地检验与平方反比律（物理内核：纯函数，不依赖 three / DOM）
 *
 * 月心距 r = k·R（k≈60）
平方反比预测：a_pred = g₀/k² = GM/r²
由月球周期观测：a_obs = 4π²r/T²，v = 2πr/T
两者在 k=60、T=27.3 d 时几乎相等，即「月地检验」
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：distanceRatio, surfaceGravity, moonPeriodDays, earthRadius */
export function parameterKeys() {
  return ['distanceRatio', 'surfaceGravity', 'moonPeriodDays', 'earthRadius'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { distanceRatio, surfaceGravity, moonPeriodDays, earthRadius } = p;
  const k = 10 + (distanceRatio - 10) * Math.min(1, tc / 8);
  const R = Math.max(earthRadius, 1e-6), g0 = surfaceGravity;
  const r = k * R;
  const T = moonPeriodDays * 86400;
  const GM = g0 * R * R;
  const pred = g0 / (k * k);
  const obs = 4 * Math.PI * Math.PI * r / Math.max(T * T, 1e-6);
  const kep = GM / (r * r);
  return {
    ratioNow: k, distance: r,
    predictedAccel: pred, observedAccel: obs, keplerAccel: kep,
    discrepancy: (obs - pred) / Math.max(pred, 1e-12),
    moonSpeed: 2 * Math.PI * r / Math.max(T, 1e-6),
    periodSeconds: T, inverseSquareFactor: 1 / (k * k),
    surfaceGravity: g0,
  };
}

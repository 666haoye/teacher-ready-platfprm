/**
 * 用单摆测重力加速度（物理内核：纯函数，不依赖 three / DOM）
 *
 * T=2π√(L/g)；g=4π²L/T²；T²=(4π²/g)·L，斜率 4π²/g
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：length, cycles, timingError, gravity */
export function parameterKeys() {
  return ['length', 'cycles', 'timingError', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { length, cycles, timingError, gravity } = p;
  const L = Math.max(length, 1e-6), g = gravity, N = Math.max(cycles, 1);
  const T = 2 * Math.PI * Math.sqrt(L / g);
  const total = N * T + timingError, Tm = total / N;
  const gM = 4 * Math.PI * Math.PI * L / (Tm * Tm);
  return { period: T, measuredG: gM, trueG: g, relativeError: (gM - g) / g,
    slope: 4 * Math.PI * Math.PI / g, frequency: 1 / T,
    angleNow: 5 * Math.sin(2 * Math.PI * tc / T), lengthNow: L,
    cyclesCount: N, totalTime: total, measuredPeriod: Tm };
}

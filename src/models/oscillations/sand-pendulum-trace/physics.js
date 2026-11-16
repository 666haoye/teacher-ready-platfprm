/**
 * 沙摆与墨汁摆动图样（物理内核：纯函数，不依赖 three / DOM）
 *
 * T=2π√(L/g)；x=Acosωt；纸带走距 y=v纸·t；纸上波长 λ=v纸·T
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：length, amplitude, paperSpeed, gravity */
export function parameterKeys() {
  return ['length', 'amplitude', 'paperSpeed', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { length, amplitude, paperSpeed, gravity } = p;
  const L = Math.max(length, 1e-6), w = Math.sqrt(gravity / L);
  const T = 2 * Math.PI / Math.max(w, 1e-6);
  const x = amplitude * Math.cos(w * tc), v = -amplitude * w * Math.sin(w * tc);
  const y = paperSpeed * tc;
  return { x, traceY: y, period: T, omega: w, phase: (w * tc) % (2 * Math.PI),
    wavelengthOnPaper: paperSpeed * T, maxSpeed: amplitude * w,
    traceLength: y, frequency: 1 / T, displacement: x, velocity: v };
}

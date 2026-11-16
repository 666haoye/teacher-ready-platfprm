/**
 * 竖直弹簧振子（物理内核：纯函数，不依赖 three / DOM）
 *
 * ω=√(k/m)、T=2π√(m/k)；平衡伸长 Δl₀=mg/k；x=Acosωt，F回=−kx
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：stiffness, mass, amplitude, gravity */
export function parameterKeys() {
  return ['stiffness', 'mass', 'amplitude', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { stiffness, mass, amplitude, gravity } = p;
  const k = Math.max(stiffness, 1e-6), m = Math.max(mass, 1e-6);
  const w = Math.sqrt(k / m), T = 2 * Math.PI / Math.max(w, 1e-6);
  const x = amplitude * Math.cos(w * tc), v = -amplitude * w * Math.sin(w * tc);
  const eq = m * gravity / k, ext = Math.max(0, eq + x), Fs = k * ext;
  return { x, velocity: v, acceleration: -k * x / m, springForce: Fs,
    tension: Fs, period: T, omega: w, kinetic: 0.5 * m * v * v,
    potential: 0.5 * k * ext * ext, equilibriumExt: eq };
}

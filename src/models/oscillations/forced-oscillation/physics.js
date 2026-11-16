/**
 * 受迫振动与稳态振幅（物理内核：纯函数，不依赖 three / DOM）
 *
 * ω₀=√(k/m)；A(ω)=F/√((ω₀²−ω²)²+(2βω)²)；tanφ=2βω/(ω₀²−ω²)；ω_r=√(ω₀²−2β²)
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：driveFrequency, damping, driveAmplitude, mass, stiffness */
export function parameterKeys() {
  return ['driveFrequency', 'damping', 'driveAmplitude', 'mass', 'stiffness'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { driveFrequency, damping, driveAmplitude, mass, stiffness } = p;
  const m = Math.max(mass, 1e-6), k = Math.max(stiffness, 1e-6);
  const w0 = Math.sqrt(k / m), beta = damping, w = 2 * Math.PI * driveFrequency;
  const den = Math.sqrt(Math.pow(w0 * w0 - w * w, 2) + Math.pow(2 * beta * w, 2));
  const A = driveAmplitude / Math.max(den, 1e-6);
  const phase = Math.atan2(2 * beta * w, w0 * w0 - w * w);
  const wr = Math.sqrt(Math.max(0, w0 * w0 - 2 * beta * beta));
  return { amplitude: A, phaseLag: phase, naturalFrequency: w0,
    resonantFrequency: wr, driveOmega: w,
    displacement: A * Math.sin(w * tc - phase),
    velocity: A * w * Math.cos(w * tc - phase), energy: 0.5 * k * A * A,
    magnification: A * w0 * w0 / Math.max(driveAmplitude, 1e-6),
    peakAmplitude: driveAmplitude / Math.max(2 * beta * wr, 1e-6) };
}

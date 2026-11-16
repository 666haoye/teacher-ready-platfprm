/**
 * 共振的应用与防止（物理内核：纯函数，不依赖 three / DOM）
 *
 * Q=ω₀/(2β)；A(ω)=F/√((ω₀²−ω²)²+(2βω)²)；带宽 Δω≈2β；失谐 δ=|ω−ω₀|/ω₀
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：naturalFrequency, damping, driveFrequency, driveAmplitude */
export function parameterKeys() {
  return ['naturalFrequency', 'damping', 'driveFrequency', 'driveAmplitude'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { naturalFrequency, damping, driveFrequency, driveAmplitude } = p;
  const w0 = 2 * Math.PI * naturalFrequency, w = 2 * Math.PI * driveFrequency;
  const b = Math.max(damping, 1e-6);
  const den = Math.sqrt(Math.pow(w0 * w0 - w * w, 2) + Math.pow(2 * b * w, 2));
  const A = driveAmplitude / Math.max(den, 1e-6);
  const wr = Math.sqrt(Math.max(0, w0 * w0 - 2 * b * b));
  const Apeak = driveAmplitude / Math.max(2 * b * wr, 1e-6);
  const det = Math.abs(w - w0) / Math.max(w0, 1e-6);
  return { amplitude: A, qualityFactor: w0 / (2 * b), detuning: det,
    peakAmplitude: Apeak, reductionRatio: A / Math.max(Apeak, 1e-6),
    response: A * w0 * w0 / Math.max(driveAmplitude, 1e-6),
    bandwidth: 2 * b, energy: 0.5 * A * A * w0 * w0,
    safeFlag: det > 0.2 ? 1 : 0, dampingRatio: b / Math.max(w0, 1e-6) };
}

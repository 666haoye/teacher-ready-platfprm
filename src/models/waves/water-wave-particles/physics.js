/**
 * 水波与水面纸屑（物理内核：纯函数，不依赖 three / DOM）
 *
 * y=A sin(kx−ωt)；v相=ω/k=λf；u质点=−Aω cos(kx−ωt)；k=2π/λ
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：amplitude, wavelength, frequency, probeX */
export function parameterKeys() {
  return ['amplitude', 'wavelength', 'frequency', 'probeX'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { amplitude, wavelength, frequency, probeX } = p;
  const lam = Math.max(wavelength, 1e-6), f = Math.max(frequency, 1e-6);
  const k = 2 * Math.PI / lam, w = 2 * Math.PI * f, A = amplitude;
  const y = A * Math.sin(k * probeX - w * tc);
  const u = -A * w * Math.cos(k * probeX - w * tc);
  const vp = w / k;
  return { probeY: y, probeVelocity: u, phaseSpeed: vp,
    particleSpeed: Math.abs(u), wavelength: lam, period: 1 / f,
    crestX: ((vp * tc) % lam + lam) % lam, displacement: y,
    kineticProxy: 0.5 * u * u, waveNumber: k, angularFreq: w };
}

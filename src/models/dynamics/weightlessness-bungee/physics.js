/**
 * 蹦极、火箭发射与完全失重（物理内核：纯函数，不依赖 three / DOM）
 *
 * 自由下落（t ≤ t₀）：t₀ = √(2L/g)，v₀ = √(2gL)，a = g，视重 N = 0
绳伸长后：ω = √(k/m)，Δ₀ = mg/k，τ = t − t₀
  Δ(τ) = Δ₀(1 − cosωτ) + (v₀/ω)sinωτ
  v(τ) = Δ₀ω·sinωτ + v₀cosωτ
  a(τ) = Δ₀ω²cosωτ − v₀ω·sinωτ
视重 N = kΔ；最低点由 ½kΔ² = mg(L+Δ) 得 Δ_max = Δ₀ + √(Δ₀²+2Δ₀L)
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：mass, ropeLength, stiffness, gravity, height */
export function parameterKeys() {
  return ['mass', 'ropeLength', 'stiffness', 'gravity', 'height'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { mass, ropeLength, stiffness, gravity, height } = p;
  const m = Math.max(mass, 1e-6), k = Math.max(stiffness, 1e-6);
  const g = gravity, L = Math.max(ropeLength, 0.1);
  const t0 = Math.sqrt(2 * L / Math.max(g, 1e-6));
  const v0 = Math.sqrt(2 * g * L);
  const omega = Math.sqrt(k / m);
  const d0 = m * g / k;
  let drop, v, a, stretch, phase;
  if (tc <= t0) {
    drop = 0.5 * g * tc * tc;
    v = g * tc; a = g; stretch = 0; phase = 0;
  } else {
    const tau = tc - t0;
    const d = d0 * (1 - Math.cos(omega * tau)) + (v0 / Math.max(omega, 1e-6)) * Math.sin(omega * tau);
    drop = L + Math.max(0, d);
    v = d0 * omega * Math.sin(omega * tau) + v0 * Math.cos(omega * tau);
    a = d0 * omega * omega * Math.cos(omega * tau) - v0 * omega * Math.sin(omega * tau);
    stretch = Math.max(0, d);
    phase = 1;
  }
  const F = k * stretch;
  const dmax = d0 + Math.sqrt(d0 * d0 + 2 * d0 * L);
  return {
    drop, velocity: v, acceleration: a,
    ropeForce: F, apparentWeight: F,
    weightRatio: F / Math.max(m * g, 1e-6),
    stretch, phase, maxDrop: L + dmax,
    minHeight: Math.max(0, height - L - dmax),
    freeFallTime: t0,
  };
}

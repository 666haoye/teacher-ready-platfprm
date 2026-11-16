/**
 * 火箭炸裂与质心运动（物理内核：纯函数，不依赖 three / DOM）
 *
 * m₁v₁+m₂v₂=M v₀；约化质量 μ=m₁m₂/M；相对速度 u=√(2E/μ)；v₁=v_c−(m₂/M)u
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：totalMass, massRatio, initialSpeed, explosionEnergy */
export function parameterKeys() {
  return ['totalMass', 'massRatio', 'initialSpeed', 'explosionEnergy'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { totalMass, massRatio, initialSpeed, explosionEnergy } = p;
  const M = Math.max(totalMass, 1e-6), r = clamp(massRatio, 0.01, 0.99);
  const m1 = M * r, m2 = M * (1 - r), mu = m1 * m2 / M;
  const u = Math.sqrt(2 * explosionEnergy / Math.max(mu, 1e-6));
  const v1 = initialSpeed - (m2 / M) * u, v2 = initialSpeed + (m1 / M) * u;
  const p0 = M * initialSpeed, p1 = m1 * v1 + m2 * v2;
  const ek0 = 0.5 * M * initialSpeed * initialSpeed;
  const ek1 = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  return { v1, v2, momentumBefore: p0, momentumAfter: p1,
    kineticBefore: ek0, kineticAfter: ek1, energyGain: ek1 - ek0,
    centerSpeed: p1 / M, relativeSpeed: u, separation: u * tc };
}

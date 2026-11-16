/**
 * 皮带与齿轮传动的角速度关系（物理内核：纯函数，不依赖 three / DOM）
 *
 * 边缘线速度相等：v = ω₁r₁ = ω₂r₂ → ω₂/ω₁ = r₁/r₂
齿轮啮合转向相反：ω₂ = −ω₁·r₁/r₂；皮带开口传动同向
周期 T = 2π/ω，边缘向心加速度 a = ω²r = v²/r
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：radiusA, radiusB, omegaA, mode */
export function parameterKeys() {
  return ['radiusA', 'radiusB', 'omegaA', 'mode'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { radiusA, radiusB, omegaA, mode } = p;
  const rA = Math.max(radiusA, 1e-6), rB = Math.max(radiusB, 1e-6);
  const gears = mode >= 0.5;
  const ratio = rA / rB;
  const omegaB = gears ? -omegaA * ratio : omegaA * ratio;
  const v = omegaA * rA;
  const signB = gears ? -1 : 1;
  return {
    omegaA, omegaB, ratio: Math.abs(ratio), linearSpeed: v,
    periodA: 2 * Math.PI / Math.max(omegaA, 1e-6),
    periodB: 2 * Math.PI / Math.max(Math.abs(omegaB), 1e-6),
    centripetalA: omegaA * omegaA * rA,
    centripetalB: omegaB * omegaB * rB,
    directionSign: signB,
    beltSpan: Math.PI * (rA + rB) + 3.0,
    radiusRatio: ratio,
  };
}

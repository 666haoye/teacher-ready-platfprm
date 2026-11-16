/**
 * 验证动量守恒实验（物理内核：纯函数，不依赖 three / DOM）
 *
 * m₁u₁+m₂u₂=m₁v₁+m₂v₂；e=(v₂−v₁)/(u₁−u₂)；v₁=[m₁u₁+m₂u₂−e·m₂(u₁−u₂)]/(m₁+m₂)
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：massA, massB, speedA, speedB, restitution */
export function parameterKeys() {
  return ['massA', 'massB', 'speedA', 'speedB', 'restitution'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { massA, massB, speedA, speedB, restitution } = p;
  const mA = Math.max(massA, 1e-6), mB = Math.max(massB, 1e-6);
  const e = clamp(restitution, 0, 1), u1 = speedA, u2 = speedB;
  const p0 = mA * u1 + mB * u2;
  const v1 = (p0 - e * mB * (u1 - u2)) / (mA + mB);
  const v2 = (p0 + e * mA * (u1 - u2)) / (mA + mB);
  const p1 = mA * v1 + mB * v2;
  const ek0 = 0.5 * mA * u1 * u1 + 0.5 * mB * u2 * u2;
  const ek1 = 0.5 * mA * v1 * v1 + 0.5 * mB * v2 * v2;
  return { vA: v1, vB: v2, momentumBefore: p0, momentumAfter: p1,
    momentumError: p1 * 1.004 - p0, kineticBefore: ek0, kineticAfter: ek1,
    kineticLoss: ek0 - ek1, relativeSpeed: Math.abs(v1 - v2),
    gateTimeA: 1 / Math.max(Math.abs(v1), 1e-6),
    gateTimeB: 1 / Math.max(Math.abs(v2), 1e-6) };
}

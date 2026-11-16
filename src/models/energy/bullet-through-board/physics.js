/**
 * 子弹射穿木板与能量损失（物理内核：纯函数，不依赖 three / DOM）
 *
 * m v₀ = m v_b + M v_B；½m v₀² − ½m v_b² − ½M v_B² = f·d；令 u=v₀−v_b 解二次方程
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：bulletMass, blockMass, speed, resistance, thickness */
export function parameterKeys() {
  return ['bulletMass', 'blockMass', 'speed', 'resistance', 'thickness'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { bulletMass, blockMass, speed, resistance, thickness } = p;
  const m = Math.max(bulletMass, 1e-6), M = Math.max(blockMass, 1e-6);
  const A = 0.5 * (m + m * m / M), B = m * speed, C = resistance * thickness;
  const disc = B * B - 4 * A * C;
  const exited = disc > 0 ? 1 : 0;
  const u = exited ? (B - Math.sqrt(disc)) / (2 * A) : speed;
  const vb = exited ? speed - u : m * speed / (m + M);
  const vB = exited ? m * u / M : m * speed / (m + M);
  const ek0 = 0.5 * m * speed * speed;
  const ek1 = 0.5 * m * vb * vb + 0.5 * M * vB * vB;
  return { bulletSpeed: vb, blockSpeed: vB, momentumBefore: B,
    momentumAfter: m * vb + M * vB, energyLoss: ek0 - ek1,
    penetration: exited ? thickness : thickness * Math.min(1, C / Math.max(ek0, 1e-6)),
    exitSpeed: exited ? vb : 0, relativeSpeed: Math.abs(vb - vB),
    heat: Math.min(C, ek0 - ek1), exited };
}

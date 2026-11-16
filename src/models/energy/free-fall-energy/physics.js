/**
 * 自由落体验证机械能守恒（物理内核：纯函数，不依赖 three / DOM）
 *
 * y=½gt²，v=gt；Ek=½mv²，Ep=mg(h−y)；Ek+Ep=mgh；v²=2gy
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：height, mass, gravity, drag */
export function parameterKeys() {
  return ['height', 'mass', 'gravity', 'drag'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { height, mass, gravity, drag } = p;
  const g = gravity, m = Math.max(mass, 1e-6), h = height;
  const tFall = Math.sqrt(2 * h / Math.max(g, 1e-6));
  const te = Math.min(tc, tFall);
  const y = 0.5 * g * te * te, v = g * te * Math.exp(-drag * te);
  const Ek = 0.5 * m * v * v, Ep = m * g * Math.max(0, h - y);
  return { drop: y, velocity: v, kinetic: Ek, potential: Ep,
    totalEnergy: Ek + Ep, vSquared: v * v, twoG: 2 * g * y,
    fallTime: tFall, impactSpeed: Math.sqrt(2 * g * h),
    energyError: (Ek + Ep - m * g * h) / Math.max(m * g * h, 1e-6) };
}

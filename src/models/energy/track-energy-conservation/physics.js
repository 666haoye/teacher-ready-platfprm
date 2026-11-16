/**
 * 任意形状轨道上的机械能守恒（物理内核：纯函数，不依赖 three / DOM）
 *
 * E=Ek+Ep=常量（μ=0）；v²=2g(h−y)−2μg·s；Ek=½mv²，Ep=mgy
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：height, friction, shape, mass */
export function parameterKeys() {
  return ['height', 'friction', 'shape', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { height, friction, shape, mass } = p;
  const G = 9.8, m = Math.max(mass, 1e-6), h = height;
  const u = Math.min(1, tc / 8) * 2, s = u * 6;
  let y;
  if (shape < 0.5) y = h * Math.max(0, 1 - u);
  else if (shape < 1.5) y = h * Math.max(0, 1 - Math.sin(Math.PI * u / 2));
  else y = Math.max(0, h * (1 - u) + 0.25 * h * Math.sin(3 * Math.PI * u));
  const loss = friction * m * G * s;
  const v2 = Math.max(0, 2 * G * (h - y) - 2 * friction * G * s);
  const Ek = 0.5 * m * v2, Ep = m * G * y;
  return { x: u * 5, y, speed: Math.sqrt(v2), pathLength: s, kinetic: Ek,
    potential: Ep, totalEnergy: Ek + Ep + loss, energyLoss: loss,
    maxHeight: h, mechanicalEnergy: Ek + Ep };
}

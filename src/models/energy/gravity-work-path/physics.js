/**
 * 重力做功与路径无关（物理内核：纯函数，不依赖 three / DOM）
 *
 * W_g=mgΔh（与路径无关）；W_f=−μmg·cosθ·L（与路程有关）；½mv²=W_g+W_f
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：height, pathLength, friction, mass */
export function parameterKeys() {
  return ['height', 'pathLength', 'friction', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { height, pathLength, friction, mass } = p;
  const G = 9.8, m = Math.max(mass, 1e-6), L = Math.max(pathLength, 1e-6);
  const sinTh = Math.min(0.999, height / L);
  const cosTh = Math.sqrt(Math.max(0, 1 - sinTh * sinTh));
  const Wg = m * G * height, Wf = -friction * m * G * cosTh * L;
  const Wn = Wg + Wf, v2 = Math.max(0, 2 * Wn / m);
  return { gravityWork: Wg, frictionWork: Wf, netWork: Wn, pathLength: L,
    heightDrop: height, finalSpeed: Math.sqrt(v2), kinetic: 0.5 * m * v2,
    potential: Wg, energyRatio: Wg / Math.max(Math.abs(Wn), 1e-6),
    travelTime: Math.sqrt(2 * L / Math.max(G * sinTh, 1e-6)) };
}

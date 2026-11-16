/**
 * 小车在重物牵引下的匀加速（物理内核：纯函数，不依赖 three / DOM）
 *
 * a=(m_h g−μMg)/(M+m_h)；T=M(a+μg)；v=at，x=½at²
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：cartMass, hangingMass, friction, gravity */
export function parameterKeys() {
  return ['cartMass', 'hangingMass', 'friction', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { cartMass, hangingMass, friction, gravity } = p;
  const M = Math.max(cartMass, 1e-6), mh = Math.max(hangingMass, 1e-6), g = gravity;
  const a = Math.max(0, (mh * g - friction * M * g) / (M + mh));
  const v = a * tc, x = 0.5 * a * tc * tc;
  return { acceleration: a, velocity: v, displacement: x,
    tension: M * (a + friction * g), netForce: M * a,
    hangingForce: mh * g, momentum: (M + mh) * v,
    kinetic: 0.5 * (M + mh) * v * v, ratio: mh / (M + mh), elapsed: tc };
}

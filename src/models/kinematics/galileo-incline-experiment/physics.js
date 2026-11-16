/**
 * 伽利略斜面实验与 x∝t²（物理内核：纯函数，不依赖 three / DOM）
 *
 * a=g(sinθ−μcosθ)；s=½at²；s/t²=a/2 恒定；t=√(2s/a)
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：angle, distanceMarks, gravity, friction */
export function parameterKeys() {
  return ['angle', 'distanceMarks', 'gravity', 'friction'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { angle, distanceMarks, gravity, friction } = p;
  const th = angle * Math.PI / 180, g = gravity;
  const a = Math.max(0, g * (Math.sin(th) - friction * Math.cos(th)));
  const s = 0.5 * a * tc * tc, t2 = Math.max(tc * tc, 1e-6);
  return { distance: s, elapsed: tc, ratioSOverT2: s / t2, acceleration: a,
    velocity: a * tc, sinTheta: Math.sin(th), finalSpeed: a * tc,
    predictedTime: Math.sqrt(2 * distanceMarks / Math.max(a, 1e-6)),
    measuredTime: Math.sqrt(2 * Math.max(s, 1e-6) / Math.max(a, 1e-6)),
    mark: distanceMarks };
}

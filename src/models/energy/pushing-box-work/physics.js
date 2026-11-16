/**
 * 推箱子做功与机械效率（物理内核：纯函数，不依赖 three / DOM）
 *
 * W_F=Fs·cosα；N=mg−F·sinα；W_f=−μNs；W_net=(Fcosα−μN)s=ΔEk；η=W_net/W_F
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：force, angle, friction, mass */
export function parameterKeys() {
  return ['force', 'angle', 'friction', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { force, angle, friction, mass } = p;
  const G = 9.8, a0 = angle * Math.PI / 180, m = Math.max(mass, 1e-6);
  const N = Math.max(0, m * G - force * Math.sin(a0));
  const f = friction * N;
  const a = Math.max(0, (force * Math.cos(a0) - f) / m);
  const x = 0.5 * a * tc * tc, v = a * tc;
  const WF = force * Math.cos(a0) * x, Wf = -f * x, Wn = WF + Wf;
  return { displacement: x, appliedWork: WF, frictionWork: Wf, netWork: Wn,
    kinetic: 0.5 * m * v * v, efficiency: Wn / Math.max(WF, 1e-6),
    normal: N, frictionForce: f, acceleration: a, velocity: v };
}

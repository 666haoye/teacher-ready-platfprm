/**
 * 绳拴沙袋在竖直面内转动（物理内核：纯函数，不依赖 three / DOM）
 *
 * 匀速率 v = ωL，φ = ωt（自最低点起算）
径向方程：T − mg·cosφ = mv²/L → T = m(v²/L + g·cosφ)
最低点 T_max = m(v²/L+g)；最高点 T_min = m(v²/L−g)
绳不松弛的临界：v ≥ √(gL)；T<0 时绳松弛
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：length, mass, angularSpeed, gravity */
export function parameterKeys() {
  return ['length', 'mass', 'angularSpeed', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { length, mass, angularSpeed, gravity } = p;
  const L = Math.max(length, 1e-6), m = Math.max(mass, 1e-6), w = angularSpeed;
  const phi = w * tc;
  const v = w * L;
  const cp = Math.cos(phi);
  const cent = m * v * v / L;
  const gr = m * gravity * cp;
  const tension = cent + gr;
  return {
    phiDeg: (phi * 180 / Math.PI) % 360, speed: v, tension,
    centripetal: cent, gravityRadial: gr,
    minTension: cent - m * gravity, maxTension: cent + m * gravity,
    criticalSpeed: Math.sqrt(gravity * L),
    slack: tension < 0 ? 1 : 0,
    period: 2 * Math.PI / Math.max(w, 1e-6), ropeLength: L,
  };
}

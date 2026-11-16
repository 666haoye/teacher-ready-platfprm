/**
 * 汽车水平路面转弯与侧滑（物理内核：纯函数，不依赖 three / DOM）
 *
 * 所需向心力 F_req = mv²/r，最大侧向静摩擦 f_max = μmg
不侧滑条件 mv²/r ≤ μmg → v_max = √(μgr)（与 m 无关）
侧向加速度 a_n = v²/r；外滑净加速度 = v²/r − μg
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：speed, radius, friction, mass, gravity */
export function parameterKeys() {
  return ['speed', 'radius', 'friction', 'mass', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { speed, radius, friction, mass, gravity } = p;
  const r = Math.max(radius, 1e-6), m = Math.max(mass, 1e-6);
  const v = speed, g = gravity;
  const req = m * v * v / r;
  const fmax = friction * m * g;
  const vc = Math.sqrt(friction * g * r);
  const slip = v > vc ? 1 : 0;
  const excess = Math.max(0, v * v / r - friction * g);
  const te = Math.min(tc, 3);
  const disp = 0.5 * excess * te * te;
  const phi = v * tc / r;
  return {
    requiredForce: req, maxFriction: fmax, criticalSpeed: vc,
    safeMargin: fmax - req, slip, lateralAccel: v * v / r,
    slipDistance: disp, turnAngleDeg: (phi * 180 / Math.PI) % 360,
    turnRadius: r, velocity: v,
    turnPeriod: 2 * Math.PI * r / Math.max(v, 1e-6),
  };
}

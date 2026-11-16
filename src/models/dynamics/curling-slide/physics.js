/**
 * 冰壶在冰面滑行与刹车距离（物理内核：纯函数，不依赖 three / DOM）
 *
 * 减速度 a = μg（方向与速度相反）
v(t) = v₀ − μgt，t停 = v₀/(μg)
x(t) = v₀t − ½μgt²（仅 t ≤ t停）
刹车距离 s停 = v₀²/(2μg) ∝ v₀²
摩擦力 f = μmg，摩擦生热 Q = f·x，停下时 Q = ½mv₀²
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：speed, friction, mass, gravity */
export function parameterKeys() {
  return ['speed', 'friction', 'mass', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { speed, friction, mass, gravity } = p;
  const a = Math.max(friction * gravity, 1e-6);
  const ts = speed / a;
  const te = Math.min(tc, ts);
  const v = Math.max(0, speed - a * te);
  const x = speed * te - 0.5 * a * te * te;
  const f = friction * mass * gravity;
  const sd = speed * speed / (2 * a);
  return {
    x, v, deceleration: a, frictionForce: f,
    stopTime: ts, stopDistance: sd,
    kinetic: 0.5 * mass * v * v, heat: f * x,
    remainingDistance: Math.max(0, sd - x),
    stopped: tc >= ts ? 1 : 0,
  };
}

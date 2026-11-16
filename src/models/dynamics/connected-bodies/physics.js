/**
 * 连接体与关联速度（必修一 4.5，物理内核为纯函数）
 *
 * ── 左侧：两滑块用轻绳连接，A 受水平恒力 F ──
 *   整体法：a = (F − μ(m_A+m_B)g)/(m_A+m_B)，F 不足以克服摩擦时静止。
 *   隔离法（对 B）：T − μm_B·g = m_B·a ⇒ T = m_B(a + μg)。
 *   μ=0 时即经典内力公式 T = m_B·F/(m_A+m_B)（「远端质量 × 整体加速度」）。
 *   绳不可伸长 ⇒ v_A = v_B = at，x = ½at²。
 *
 * ── 右侧：收绳小船（关联速度 / 速度射影定理）──
 *   沿绳方向的分速度必须相等：v船·cosθ = v绳 ⇒ v船 = v绳/cosθ，
 *   垂直绳方向的分速度 v⊥ = v绳·tanθ。θ→90° 时船速发散，是典型易错点。
 *
 * 单位 SI；g 固定 9.8 m/s²。全部为解析解，不做数值积分。
 */
const DEG = Math.PI / 180;
const G = 9.8;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 收绳角（度）→ 弧度，避开 cos=0 的奇点 */
export function angleRad(angle) {
  return clamp(angle, 1, 75) * DEG;
}

/** 整体加速度 a = (F − μMg)/M */
export function accelerationOf({ force, massA, massB, friction }) {
  const M = Math.max(1e-6, massA + massB);
  return Math.max(0, (force - friction * M * G) / M);
}

/** 绳张力 T = m_B(a + μg) */
export function tensionOf(parameters) {
  const a = accelerationOf(parameters);
  if (a === 0) return Math.max(0, parameters.force - parameters.massA * parameters.friction * G);
  return parameters.massB * (a + parameters.friction * G);
}

/** 船速 v船 = v绳/cosθ */
export function boatSpeedOf({ ropeSpeed, angle }) {
  const cos = Math.cos(angleRad(angle));
  return ropeSpeed / Math.max(cos, 1e-3);
}

/** 时刻 t 的完整状态（纯数据对象） */
export function stateAt(t, parameters) {
  const { force, massA, massB, ropeSpeed, angle, friction } = parameters;
  const a = accelerationOf(parameters);
  const tension = tensionOf(parameters);
  const v = a * Math.max(0, t);
  const x = 0.5 * a * Math.max(0, t) ** 2;
  const M = Math.max(1e-6, massA + massB);
  const cosAngle = Math.cos(angleRad(angle));
  const boatSpeed = boatSpeedOf(parameters);
  return {
    t: Math.max(0, t),
    a,
    tension,
    vA: v,
    vB: v,
    xA: x,
    boatSpeed,
    ropeSpeedNow: ropeSpeed,
    cosAngle,
    momentum: M * v,
    kinetic: 0.5 * M * v * v,
    internalRatio: force > 1e-6 ? tension / force : 0,
    perpendicular: ropeSpeed * Math.tan(angleRad(angle)),
  };
}

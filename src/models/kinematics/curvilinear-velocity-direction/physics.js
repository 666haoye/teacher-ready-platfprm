/**
 * 曲线运动的速度方向（物理内核：纯函数，不依赖 three / DOM）
 *
 * v⃗ 沿切线；a_n=v²/R；a_t=dv/dt；匀速圆周时 v⃗⊥a⃗_n
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：radius, speed, tangentialAccel, startAngle */
export function parameterKeys() {
  return ['radius', 'speed', 'tangentialAccel', 'startAngle'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { radius, speed, tangentialAccel, startAngle } = p;
  const R = Math.max(radius, 1e-6), v0 = speed, at = tangentialAccel;
  const v = Math.max(0.1, v0 + at * tc);
  const ang = startAngle * Math.PI / 180 + (v0 * tc + 0.5 * at * tc * tc) / R;
  const an = v * v / R;
  return { angleNow: ang * 180 / Math.PI, vx: -v * Math.sin(ang),
    vy: v * Math.cos(ang), speed: v, normalAccel: an,
    tangentialAccel: at, curvature: 1 / R,
    tangentAngle: (ang * 180 / Math.PI + 90) % 360,
    radialAccel: an, positionX: R * Math.cos(ang) };
}

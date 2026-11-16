/**
 * 跳水运动员的斜抛轨迹（物理内核：纯函数，不依赖 three / DOM）
 *
 * x=v₀cosθ·t；y=h+v₀sinθ·t−½gt²；t*=(v₀sinθ+√(v₀²sin²θ+2gh))/g
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：initialSpeed, launchAngle, platformHeight, gravity */
export function parameterKeys() {
  return ['initialSpeed', 'launchAngle', 'platformHeight', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { initialSpeed, launchAngle, platformHeight, gravity } = p;
  const th = launchAngle * Math.PI / 180, v0 = initialSpeed, g = gravity, h = platformHeight;
  const vx = v0 * Math.cos(th), vy0 = v0 * Math.sin(th);
  const tStar = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h)) / Math.max(g, 1e-6);
  const te = Math.min(tc, tStar), x = vx * te;
  const y = h + vy0 * te - 0.5 * g * te * te, vy = vy0 - g * te;
  return { x, y, vx, vy, speed: Math.hypot(vx, vy),
    maxHeight: h + vy0 * vy0 / (2 * g), flightTime: tStar,
    entrySpeed: Math.hypot(vx, vy0 - g * tStar),
    horizontalRange: vx * tStar, elapsed: te };
}

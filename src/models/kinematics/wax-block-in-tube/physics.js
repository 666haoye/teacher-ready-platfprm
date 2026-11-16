/**
 * 蜡块在玻璃管中的运动合成（物理内核：纯函数，不依赖 three / DOM）
 *
 * x=v_x t，y=v_y t；v合=√(v_x²+v_y²)；tanα=v_y/v_x；t穿=min(L/v_x, H/v_y)
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：tubeSpeed, riseSpeed, tubeLength, tubeHeight */
export function parameterKeys() {
  return ['tubeSpeed', 'riseSpeed', 'tubeLength', 'tubeHeight'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { tubeSpeed, riseSpeed, tubeLength, tubeHeight } = p;
  const vx = tubeSpeed, vy = riseSpeed;
  const tEnd = Math.min(tubeLength / Math.max(vx, 1e-6), tubeHeight / Math.max(vy, 1e-6));
  const te = Math.min(tc, tEnd), x = vx * te, y = vy * te;
  return { x, y, vx, vy, resultantSpeed: Math.hypot(vx, vy),
    directionAngle: Math.atan2(vy, vx) * 180 / Math.PI,
    diagonal: Math.hypot(x, y), transitTime: tEnd,
    ratio: vy / Math.max(vx, 1e-6), elapsed: te };
}

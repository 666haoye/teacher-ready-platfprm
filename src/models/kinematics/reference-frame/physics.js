/**
 * 质点与参考系（物理内核：纯函数，不依赖 three / DOM）
 *
 * x地=v物t+½at²；x车=x地−v系t；v相对=v物−v系；a地=a车（匀速参考系）
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：frameSpeed, objectSpeed, objectAccel, duration */
export function parameterKeys() {
  return ['frameSpeed', 'objectSpeed', 'objectAccel', 'duration'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { frameSpeed, objectSpeed, objectAccel, duration } = p;
  const te = Math.min(tc, Math.max(duration, 1e-6));
  const xg = objectSpeed * te + 0.5 * objectAccel * te * te;
  const xf = frameSpeed * te, rel = xg - xf;
  const vObj = objectSpeed + objectAccel * te;
  return { xGround: xg, xFrame: rel, relativeVelocity: vObj - frameSpeed,
    displacementGround: xg, displacementFrame: rel,
    accelGround: objectAccel, accelFrame: objectAccel,
    frameSpeed, isRest: Math.abs(vObj - frameSpeed) < 1e-6 ? 1 : 0,
    elapsed: te };
}

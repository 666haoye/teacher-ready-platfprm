/**
 * 台球的二维斜碰（物理内核：纯函数，不依赖 three / DOM）
 *
 * sinφ=b/(2R)；v₁n=v₀cosφ，v₁t=v₀sinφ；v₁n′=(1−e)v₁n/2，v₂n′=(1+e)v₁n/2
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：speed, impactParam, restitution, ballRadius */
export function parameterKeys() {
  return ['speed', 'impactParam', 'restitution', 'ballRadius'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { speed, impactParam, restitution, ballRadius } = p;
  const R = Math.max(ballRadius, 1e-6);
  const sinPhi = clamp(impactParam, 0, 0.99);
  const phi = Math.asin(sinPhi), e = clamp(restitution, 0, 1);
  const vn = speed * Math.cos(phi), vt = speed * Math.sin(phi);
  const v1n = (1 - e) * vn / 2, v2n = (1 + e) * vn / 2;
  const vA = Math.hypot(v1n, vt), vB = v2n;
  const thA = Math.atan2(vt, Math.max(v1n, 1e-6)) * 180 / Math.PI;
  const thB = -phi * 180 / Math.PI;
  return { speedA: vA, speedB: vB, angleA: thA, angleB: thB,
    momentumBefore: speed, momentumAfter: vA * Math.cos(thA * Math.PI / 180) + vB * Math.cos(phi),
    kineticLoss: 0.5 * (speed * speed - vA * vA - vB * vB),
    deflection: thA - thB, contactAngle: phi * 180 / Math.PI,
    elastic: e >= 0.999 ? 1 : 0 };
}

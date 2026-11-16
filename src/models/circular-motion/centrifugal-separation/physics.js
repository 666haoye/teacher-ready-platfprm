/**
 * 离心运动与静摩擦临界（物理内核：纯函数，不依赖 three / DOM）
 *
 * 所需向心力 F_req = mω²r，最大静摩擦 f_max = μmg
临界角速度 ω_c = √(μg/r)（与质量无关）
ω(t) = ω_max·min(1, t/8)，滑动开始时刻 t_c = 8ω_c/ω_max
滑动后径向净加速度 a_r = ω²r − μg，径向位移 s = ½a_r(t−t_c)²
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：radius, angularSpeed, friction, mass, gravity */
export function parameterKeys() {
  return ['radius', 'angularSpeed', 'friction', 'mass', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { radius, angularSpeed, friction, mass, gravity } = p;
  const r = Math.max(radius, 1e-6), m = Math.max(mass, 1e-6);
  const wMax = angularSpeed, g = gravity;
  const w = wMax * Math.min(1, tc / 8);
  const wc = Math.sqrt(friction * g / r);
  const req = m * w * w * r;
  const fmax = friction * m * g;
  const slip = req > fmax ? 1 : 0;
  const tSlip = wMax > Math.max(wc, 1e-6) ? 8 * wc / wMax : -1;
  const dt = Math.max(0, tc - Math.max(tSlip, 0));
  const ar = Math.max(0, w * w * r - friction * g);
  const disp = slip ? 0.5 * ar * dt * dt : 0;
  return {
    omegaNow: w, requiredForce: req, maxFriction: fmax,
    margin: fmax - req, criticalOmega: wc, slip,
    radialAccel: ar, radialDisplacement: disp,
    tangentialSpeed: w * r, slipTime: tSlip,
    phiDeg: (w * tc * 180 / Math.PI) % 360,
  };
}

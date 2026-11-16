/**
 * 飞椅转盘的绳角与张力（物理内核：纯函数，不依赖 three / DOM）
 *
 * 几何：r = R₀ + L·sinθ，座椅高度差 = L(1−cosθ)
受力：T·cosθ = mg，T·sinθ = mω²r
联立：g·tanθ = ω²(R₀ + L·sinθ)（对 θ 单调，二分求根）
T = mg/cosθ，v = ωr，a_n = ω²r，周期 T₀ = 2π/ω
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：pivotRadius, ropeLength, angularSpeed, mass, gravity */
export function parameterKeys() {
  return ['pivotRadius', 'ropeLength', 'angularSpeed', 'mass', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { pivotRadius, ropeLength, angularSpeed, mass, gravity } = p;
  const R0 = Math.max(pivotRadius, 0), L = Math.max(ropeLength, 1e-6);
  const w = angularSpeed, g = gravity, m = Math.max(mass, 1e-6);
  const f = (th) => g * Math.tan(th) - w * w * (R0 + L * Math.sin(th));
  let lo = 0, hi = 85 * Math.PI / 180;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid; else hi = mid;
  }
  const theta = (lo + hi) / 2;
  const sn = Math.sin(theta), cs = Math.max(Math.cos(theta), 1e-6);
  const r = R0 + L * sn;
  const T = m * g / cs;
  const v = w * r;
  const cent = m * w * w * r;
  return {
    thetaDeg: theta * 180 / Math.PI, radius: r, tension: T,
    heightDrop: L * (1 - cs), centripetal: cent, linearSpeed: v,
    angularSpeed: w, period: 2 * Math.PI / Math.max(w, 1e-6),
    tanTheta: Math.tan(theta),
    verticalBalance: T * cs - m * g,
    horizontalBalance: T * sn - cent,
  };
}

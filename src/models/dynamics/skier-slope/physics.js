/**
 * 滑雪者沿山坡下滑与终端速度（物理内核：纯函数，不依赖 three / DOM）
 *
 * 重力分力 F_∥ = mg·sinθ，支持力 N = mg·cosθ，摩擦力 f = μN
下滑判据：tanθ > μ（无阻力时 a₀ = g(sinθ − μcosθ) > 0）
含二次阻力：m·dv/dt = m·a₀ − c·v²，终端速度 v∞ = √(m·a₀/c)
解析解 v(t) = v∞·tanh(a₀t/v∞)，x(t) = (v∞²/a₀)·ln cosh(a₀t/v∞)
瞬时加速度 a = a₀ − c·v²/m
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：angle, friction, mass, drag, gravity */
export function parameterKeys() {
  return ['angle', 'friction', 'mass', 'drag', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { angle, friction, mass, drag, gravity } = p;
  const th = clamp(angle, 1, 80) * Math.PI / 180;
  const sn = Math.sin(th), cs = Math.cos(th);
  const m = Math.max(mass, 1e-6), c = Math.max(drag, 1e-6);
  const a0 = gravity * (sn - friction * cs);
  const vInf = a0 > 0 ? Math.sqrt(m * a0 / c) : 0;
  const k = a0 / Math.max(vInf, 1e-6);
  let v = 0, x = 0;
  if (vInf > 0) {
    const z = k * tc;
    const lncosh = z + Math.log1p(Math.exp(-2 * z)) - Math.LN2;
    v = vInf * Math.tanh(z);
    x = (vInf * vInf / Math.max(a0, 1e-6)) * Math.max(0, lncosh);
  }
  const N = m * gravity * cs;
  const df = c * v * v;
  return {
    x, v, a: a0 - df / m, normal: N,
    frictionForce: friction * N, drivingForce: m * gravity * sn,
    dragForce: df, criticalTan: friction,
    terminalSpeed: vInf, tanTheta: Math.tan(th),
    energy: 0.5 * m * v * v,
  };
}

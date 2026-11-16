/**
 * 弹簧弹力与形变量（胡克定律）（物理内核：纯函数，不依赖 three / DOM）
 *
 * 胡克定律：F_s = k·Δl，静态平衡 Δl₀ = mg/k
以平衡位置为原点：m·x'' = −k·x，ω = √(k/m)，T = 2π/ω = 2π√(m/k)
位移 x = A·cos(ωt)，速度 v = −Aω·sin(ωt)，加速度 a = −ω²x
弹性势能 E_p = ½k(Δl₀+x)²，动能 E_k = ½mv²，合力 F_net = m·a
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：stiffness, amplitude, mass, gravity */
export function parameterKeys() {
  return ['stiffness', 'amplitude', 'mass', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { stiffness, amplitude, mass, gravity } = p;
  const k = Math.max(stiffness, 1e-6);
  const m = Math.max(mass, 1e-6);
  const omega = Math.sqrt(k / m);
  const period = 2 * Math.PI / Math.max(omega, 1e-6);
  const x = amplitude * Math.cos(omega * tc);
  const v = -amplitude * omega * Math.sin(omega * tc);
  const a = -omega * omega * x;
  const staticExt = m * gravity / k;
  const extension = Math.max(0, staticExt + x);
  const springForce = k * extension;
  return {
    x, omega, period, acceleration: a, springForce,
    restoringForce: -k * x, extension,
    potential: 0.5 * k * extension * extension,
    kinetic: 0.5 * m * v * v,
    netForce: m * a,
  };
}

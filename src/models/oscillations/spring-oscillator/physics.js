/**
 * 弹簧振子物理内核（纯函数，不依赖 Three.js 与 DOM）。
 *
 * 水平光滑导轨上的理想弹簧振子，解析解：
 *   ω = √(k/m)
 *   x(t) = A·cos(ωt − φ),  v(t) = −Aω·sin(ωt − φ),  a(t) = −ω²·x
 *   A = √(x₀² + (v₀/ω)²),  φ = atan2(v₀/ω, x₀)
 *   E = ½kx² + ½mv²（常量）
 *
 * 相位关系是本模型的教学重点：v 比 x 超前 90°（π/2），
 * 即 x 最大时 v = 0，x = 0 时 |v| 最大。
 */

/** 角频率 ω = √(k/m) */
export function oscillatorOmega(mass, stiffness) {
  return Math.sqrt(stiffness / mass);
}

/** 由初始条件求振幅 A 与初相 φ，保证 x(0)=x₀、v(0)=v₀ */
export function amplitudeAndPhase({ initialDisplacement, initialVelocity, mass, stiffness }) {
  const omega = oscillatorOmega(mass, stiffness);
  const amplitude = Math.hypot(initialDisplacement, initialVelocity / omega);
  const phase = Math.atan2(initialVelocity / omega, initialDisplacement);
  return { omega, amplitude, phase };
}

export function createOscillator(parameters) {
  const { omega, amplitude, phase } = amplitudeAndPhase(parameters);
  const state = {
    omega,
    amplitude,
    phase,
    mass: parameters.mass,
    stiffness: parameters.stiffness,
    t: 0,
    x: parameters.initialDisplacement,
    v: parameters.initialVelocity,
    a: 0,
    force: 0,
    kinetic: 0,
    potential: 0,
    energy: 0,
  };
  return stepOscillator(state, 0);
}

export function stepOscillator(state, dt) {
  state.t += dt;
  const { amplitude, omega, phase, mass, stiffness } = state;
  const angle = omega * state.t - phase;

  state.x = amplitude * Math.cos(angle);
  state.v = -amplitude * omega * Math.sin(angle);
  state.a = -omega * omega * state.x;
  state.force = -stiffness * state.x;          // 回复力 F = −kx
  state.kinetic = 0.5 * mass * state.v * state.v;
  state.potential = 0.5 * stiffness * state.x * state.x;
  state.energy = state.kinetic + state.potential;
  return state;
}

/** 位移与速度的相位差，恒为 90°（用于界面提示） */
export function phaseDifferenceDeg() {
  return 90;
}

export function periodOf(state) {
  return (2 * Math.PI) / state.omega;
}

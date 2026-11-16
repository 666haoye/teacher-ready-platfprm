/**
 * 变质量流体冲击与称米机 —— 纯函数物理内核（不依赖 Three.js / DOM）
 *
 * 公式（全部 SI）：
 *   质量流率          λ = ρ·S·v₀                       (kg/s)
 *   动量定理          F = Δp/Δt = λ·v（粒子速度在冲击方向归零）
 *   水流冲击竖直墙    F = ρ·S·v₀²，压强 p = F/S = ρ·v₀²
 *   自由下落          v = √(2gh)，飞行时间 t_fall = √(2h/g)
 *   空中流体质量      m_air = λ·t_fall
 *   关键恒等式        m_air·g = λ·√(2h/g)·g = λ·√(2gh) = λv = F
 *   台秤读数          N = M·g + λv = (M + m_air)·g
 *   经典结论          M = 2·m_air 时 N = 3·m_air·g（「台秤 3mg」只在此时成立）
 *   流体动能功率      P = ½·λ·v²
 *   已堆积质量        M(t) = λ·max(0, t − t_fall)
 *
 * 坐标约定：x 沿喷射方向，y 竖直向上；三种模式共用同一套 λ 与 F=λv 框架，
 * 区别只在「速度变化沿哪个方向」以及「是否累积已落下的质量」。
 */
const EPS = 1e-9;
const WALL_DISTANCE = 1.2; // 喷嘴到墙的距离 (m)，用于墙面模式的滞空时间
const LIMIT = 1e12;

const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, finite(v, lo)));
const positive = (v, fb = EPS) => Math.max(fb, finite(v, fb));
const bound = (v) => clamp(v, -LIMIT, LIMIT);

export const MODES = ['wall', 'scale', 'chain'];

export function normalizedMode(mode) {
  return MODES.includes(mode) ? mode : 'wall';
}

/** 质量流率 λ = ρSv₀ (kg/s) */
export function flowRateOf(params) {
  return positive(params.density, 1) * positive(params.area, 1e-5) * positive(params.speed, 0.1);
}

/** 冲击瞬间的速度：墙面取喷射速度，称米机/链条取自由落体末速度 (m/s) */
export function impactSpeedOf(params, mode) {
  if (mode === 'wall') return positive(params.speed, 0.1);
  const g = positive(params.gravity, 1);
  const h = clamp(params.fallHeight, 0, 20);
  return Math.sqrt(Math.max(0, 2 * g * h));
}

/** 从喷嘴到冲击面的飞行时间 (s) */
export function flightTimeOf(params, mode, impactSpeed) {
  if (mode === 'wall') return WALL_DISTANCE / Math.max(EPS, impactSpeed);
  return impactSpeed / positive(params.gravity, 1);
}

/** 某个时刻的完整观测量（不含 t，t 由场景层补上） */
export function computeState(time, params) {
  const t = Math.max(0, finite(time, 0));
  const mode = normalizedMode(params.mode);
  const lambda = bound(flowRateOf(params));
  const v = bound(impactSpeedOf(params, mode));
  const area = positive(params.area, 1e-5);
  const g = positive(params.gravity, 1);
  const tFall = Math.max(EPS, flightTimeOf(params, mode, v));
  const airMass = bound(lambda * tFall);
  const force = bound(lambda * v);
  const piledMass = mode === 'wall' ? 0 : bound(lambda * Math.max(0, t - tFall));
  const scaleReading = mode === 'wall' ? 0 : bound(piledMass * g + force);
  const airWeight = Math.max(EPS, airMass * g);

  return {
    flowRate: lambda,
    impactSpeed: v,
    impactForce: force,
    impactPressure: bound(force / area),
    scaleReading,
    piledMass,
    airMass,
    momentumFlux: force,
    kineticPower: bound(0.5 * lambda * v * v),
    readingRatio: clamp(scaleReading / airWeight, 0, 1e6),
  };
}

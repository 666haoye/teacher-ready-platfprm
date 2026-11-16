/**
 * 近代物理六项 —— 纯函数物理内核
 *
 * 公式（能量用 eV、波长用 nm，其余 SI）：
 *   光子能量          E = hν = hc/λ ≈ 1240/λ (eV)
 *   光电效应          E_k = hν − W₀（≤0 时无光电子），遏止电压 U_c = E_k/e
 *   氢原子能级        E_n = −13.6/n² (eV)
 *   巴耳末系跃迁      ΔE = 13.6(1/4 − 1/n²)，谱线 λ = 1240/ΔE (nm)
 *   半衰期衰变        N(t) = N₀(1/2)^(t/T)，|dN/dt| = (ln2/T)·N
 *   波粒二象性        光子动量 p = h/λ；德布罗意波长 λ_dB = h/p
 *   质能方程          ΔE = Δm·c²（1 u ≈ 931.5 MeV）
 *
 * 六个展台物理上互相独立，观测量同时给出全部六项结果，便于横向对照。
 * photonMomentum 以 10⁻²⁷ kg·m/s 为单位输出，避免界面出现 1e-27 量级的裸数。
 */
export const HC = 1240;            // eV·nm
export const RYDBERG = 13.6;       // eV
export const PLANCK = 6.626e-34;   // J·s
export const LIGHT_SPEED = 3e8;    // m/s
export const ATOMIC_MASS_ENERGY = 931.5; // MeV/u

const EPS = 1e-9;
const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, finite(v, lo)));
const positive = (v, fb = EPS) => Math.max(fb, finite(v, fb));

export const TOPICS = [
  'energy-level', 'photoelectric', 'decay', 'nuclear', 'wave-particle', 'mass-energy',
];

export function normalizedTopic(topic) {
  return TOPICS.includes(topic) ? topic : 'energy-level';
}

/** 氢原子第 n 能级 (eV) */
export function levelEnergyOf(n) {
  const k = clamp(Math.round(n), 2, 6);
  return -RYDBERG / (k * k);
}

/** n → 2 跃迁能量 (eV) 与谱线波长 (nm)；n=2 时无跃迁，波长返回 0 */
export function transitionOf(n) {
  const k = clamp(Math.round(n), 2, 6);
  const energy = Math.max(0, RYDBERG * (0.25 - 1 / (k * k)));
  return { energy, wavelength: energy > 1e-6 ? HC / energy : 0 };
}

/** 剩余核数与衰变率 */
export function decayAt(time, params) {
  const t = Math.max(0, finite(time, 0));
  const T = positive(params.halfLife, 0.5);
  const n0 = clamp(params.nucleiCount, 1, 1000);
  const remaining = n0 * Math.pow(0.5, t / T);
  return { remaining, rate: Math.LN2 / T * remaining };
}

/** 电子的德布罗意波长 (nm)，由最大初动能估算，动能加 1 eV 兜底避免除零 */
export function deBroglieOf(kineticEV) {
  return 1.227 / Math.sqrt(Math.max(0.1, kineticEV));
}

export function computeState(time, params) {
  const t = Math.max(0, finite(time, 0));
  const lambda = clamp(params.wavelength, 100, 800);
  const photonEnergy = HC / lambda;
  const work = clamp(params.workFunction, 0.1, 10);
  const maxKinetic = Math.max(0, photonEnergy - work);
  const level = clamp(Math.round(params.transitionLevel), 2, 6);
  const transition = transitionOf(level);
  const decay = decayAt(t, params);
  const photonMomentum = (PLANCK / (lambda * 1e-9)) / 1e-27;

  return {
    photonEnergy,
    maxKinetic,
    stoppingVoltage: maxKinetic,
    levelEnergy: levelEnergyOf(level),
    transitionEnergy: transition.energy,
    spectralWavelength: transition.wavelength,
    remainingNuclei: decay.remaining,
    decayRate: decay.rate,
    photonMomentum,
  };
}

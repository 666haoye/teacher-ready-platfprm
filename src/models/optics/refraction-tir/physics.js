/**
 * 光的折射与全反射（选择性必修第一册 4.1 / 4.2）
 *
 * 折射定律（斯涅尔定律）：n₁ sin θ₁ = n₂ sin θ₂
 * 光从光密介质射向光疏介质（n₁ > n₂）时，折射角大于入射角；
 * 入射角增大到临界角 θ_c = arcsin(n₂/n₁) 时折射光沿界面掠射，
 * 继续增大则发生全反射，只剩反射光。
 *
 * 反射率用菲涅尔公式（自然光 = s、p 两个分量的平均）：
 *   R_s = [ (n₁cosθ₁ − n₂cosθ₂) / (n₁cosθ₁ + n₂cosθ₂) ]²
 *   R_p = [ (n₁cosθ₂ − n₂cosθ₁) / (n₁cosθ₂ + n₂cosθ₁) ]²
 */

/** 动画：入射角从 0° 均匀扫到 89°，便于一次看完整个规律 */
export const SWEEP_MIN = 0;
export const SWEEP_MAX = 89;
/** 扫描总时长（秒） */
export const SWEEP_DURATION = 9;

export function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad) {
  return (rad * 180) / Math.PI;
}

/** 临界角（度）；不发生全反射时返回 null */
export function criticalAngle({ index1, index2 }) {
  if (index1 <= index2) return null;
  return toDegrees(Math.asin(index2 / index1));
}

/** 折射角（度）；发生全反射时返回 null */
export function refractionAngle(incidenceDeg, { index1, index2 }) {
  const sin2 = (index1 / index2) * Math.sin(toRadians(incidenceDeg));
  if (sin2 > 1) return null;
  return toDegrees(Math.asin(Math.min(1, sin2)));
}

/** 是否发生全反射 */
export function isTotalReflection(incidenceDeg, parameters) {
  return refractionAngle(incidenceDeg, parameters) === null;
}

/** 菲涅尔反射率（自然光），返回 { reflectance, transmittance } 都 ∈ [0,1] */
export function fresnel(incidenceDeg, parameters) {
  const { index1, index2 } = parameters;
  const theta1 = toRadians(incidenceDeg);
  const theta2Deg = refractionAngle(incidenceDeg, parameters);
  if (theta2Deg === null) return { reflectance: 1, transmittance: 0 };

  const theta2 = toRadians(theta2Deg);
  const cos1 = Math.cos(theta1);
  const cos2 = Math.cos(theta2);
  const rs = ((index1 * cos1 - index2 * cos2) / (index1 * cos1 + index2 * cos2)) ** 2;
  const rp = ((index1 * cos2 - index2 * cos1) / (index1 * cos2 + index2 * cos1)) ** 2;
  const reflectance = (rs + rp) / 2;
  return { reflectance, transmittance: 1 - reflectance, rs, rp };
}

/** 介质中的光速 v = c/n（m/s） */
export function lightSpeed(index) {
  return 2.998e8 / index;
}

/** 当前扫描到的入射角（度） */
export function incidenceAt(t) {
  const progress = Math.min(1, Math.max(0, t / SWEEP_DURATION));
  return SWEEP_MIN + (SWEEP_MAX - SWEEP_MIN) * progress;
}

export function createRefractionState() {
  return { t: 0, incidence: SWEEP_MIN };
}

export function stepRefraction(state, dt) {
  state.t += dt;
  state.incidence = incidenceAt(state.t);
  return state;
}

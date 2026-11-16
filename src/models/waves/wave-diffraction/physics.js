/**
 * 波的衍射与缝宽条件（物理内核：纯函数，不依赖 three / DOM）
 *
 * 明显衍射条件 d ≲ λ；I(θ)∝sinc²(πd·sinθ/λ)；第一极小 sinθ=λ/d；中央宽度≈2Lλ/d
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
/** 参数键（供配置审计扫描）：slitWidth, wavelength, screenDistance, angle */
export function parameterKeys() {
  return ['slitWidth', 'wavelength', 'screenDistance', 'angle'];
}

export function relativeIntensity(angle, slitWidth, wavelength) {
  const arg = Math.PI * slitWidth * Math.sin(angle) / wavelength;
  const sinc = Math.abs(arg) < 1e-6 ? 1 : Math.sin(arg) / arg;
  return sinc * sinc;
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(_time, p) {
  const { slitWidth, wavelength, screenDistance, angle } = p;
  const d = Math.max(slitWidth, 1e-6), lam = Math.max(wavelength, 1e-6);
  const th = angle * Math.PI / 180;
  const arg = Math.PI * d * Math.sin(th) / lam;
  const firstAngle = lam <= d ? Math.asin(lam / d) : -1;
  const firstMinimum = firstAngle >= 0 ? firstAngle * 180 / Math.PI : -1;
  const screenHalfWidth = lam < d ? screenDistance * Math.tan(firstAngle) : 0;
  return { intensity: relativeIntensity(th, d, lam), sincArgument: arg, firstMinimum,
    diffractionAngle: firstMinimum >= 0 ? firstMinimum : 90, ratioDLambda: d / lam,
    fringeWidth: screenHalfWidth,
    spread: screenHalfWidth,
    centralLobe: 2 * screenHalfWidth,
    clarity: d <= lam ? 1 : 0, waveNumber: 2 * Math.PI / lam };
}

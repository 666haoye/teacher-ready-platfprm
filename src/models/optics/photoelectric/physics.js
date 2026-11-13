/**
 * 光电效应（选择性必修第三册 4.2）
 *
 * 光子能量 E = hν = hc/λ，电子逸出需要克服逸出功 W₀：
 *   最大初动能 E_k = hν − W₀
 *   遏止电压     U_c = E_k / e
 *   截止频率     ν₀ = W₀/h，对应的截止波长 λ₀ = hc/W₀
 *
 * 关键结论：只有 ν > ν₀ 才有光电子逸出；光强只改变单位时间逸出的电子数
 * （即饱和光电流），不改变最大初动能，也不改变遏止电压。
 */

export const PLANCK = 6.626e-34; // J·s
export const LIGHT_SPEED = 2.998e8; // m/s
export const ELEMENTARY = 1.602e-19; // C

/** 常见阴极材料及其逸出功（eV） */
export const MATERIALS = {
  cesium: { label: '铯 Cs', workFunction: 2.14 },
  sodium: { label: '钠 Na', workFunction: 2.29 },
  zinc: { label: '锌 Zn', workFunction: 4.33 },
  platinum: { label: '铂 Pt', workFunction: 5.65 },
};

/** 动画：波长从 250 nm 扫到 750 nm，一次看完全谱段的行为 */
export const SWEEP_MIN_NM = 250;
export const SWEEP_MAX_NM = 750;
export const SWEEP_DURATION = 9;

/** 光子能量（eV） */
export function photonEnergyEv(wavelengthNm) {
  return (PLANCK * LIGHT_SPEED) / (wavelengthNm * 1e-9) / ELEMENTARY;
}

/** 频率（Hz） */
export function frequencyOf(wavelengthNm) {
  return LIGHT_SPEED / (wavelengthNm * 1e-9);
}

/** 截止波长 λ₀ = hc/W₀（nm） */
export function thresholdWavelength(workFunctionEv) {
  return (PLANCK * LIGHT_SPEED) / (workFunctionEv * ELEMENTARY) * 1e9;
}

/** 最大初动能（eV），可为负——负值表示不能逸出，但在 E_k–ν 图上仍落在直线延长线上 */
export function maxKineticEv(wavelengthNm, workFunctionEv) {
  return photonEnergyEv(wavelengthNm) - workFunctionEv;
}

/** 遏止电压（V），不能逸出时为 0 */
export function stoppingVoltage(wavelengthNm, workFunctionEv) {
  return Math.max(0, maxKineticEv(wavelengthNm, workFunctionEv));
}

/** 是否发生光电效应 */
export function emits(wavelengthNm, workFunctionEv) {
  return maxKineticEv(wavelengthNm, workFunctionEv) > 0;
}

/**
 * 光电流（相对值 μA）。ν > ν₀ 时正比于光强，否则为 0。
 * 用 relativeIntensity（1..10）表示光强档位。
 */
export function photocurrent(wavelengthNm, workFunctionEv, relativeIntensity) {
  return emits(wavelengthNm, workFunctionEv) ? relativeIntensity * 1.2 : 0;
}

/** 逸出电子的最大速率 v = √(2E_k/m)（m/s） */
export function maxElectronSpeed(wavelengthNm, workFunctionEv) {
  const kinetic = maxKineticEv(wavelengthNm, workFunctionEv);
  if (kinetic <= 0) return 0;
  return Math.sqrt((2 * kinetic * ELEMENTARY) / 9.109e-31);
}

/** 波长扫描位置（nm） */
export function wavelengthAt(t) {
  const progress = Math.min(1, Math.max(0, t / SWEEP_DURATION));
  return SWEEP_MIN_NM + (SWEEP_MAX_NM - SWEEP_MIN_NM) * progress;
}

/** 视角颜色：让入射光颜色随波长变化 */
export function lightColor(nanometers) {
  const wl = Math.min(780, Math.max(380, nanometers));
  let r = 0;
  let g = 0;
  let b = 0;
  if (wl < 440) {
    r = -(wl - 440) / 60;
    b = 1;
  } else if (wl < 490) {
    g = (wl - 440) / 50;
    b = 1;
  } else if (wl < 510) {
    g = 1;
    b = -(wl - 510) / 20;
  } else if (wl < 580) {
    r = (wl - 510) / 70;
    g = 1;
  } else if (wl < 645) {
    r = 1;
    g = -(wl - 645) / 65;
  } else {
    r = 1;
  }
  return { r, g, b };
}

/** E_k–ν 直线采样（eV 与 10¹⁴ Hz），供场景面板绘制 */
export function kineticLine(workFunctionEv, samples = 64) {
  const points = [];
  const minNm = 200;
  const maxNm = 800;
  for (let i = 0; i <= samples; i++) {
    const nm = minNm + ((maxNm - minNm) * i) / samples;
    points.push({ frequency: frequencyOf(nm) / 1e14, kinetic: maxKineticEv(nm, workFunctionEv), wavelength: nm });
  }
  return points;
}

export function createPhotoelectricState() {
  return { t: 0, wavelength: SWEEP_MIN_NM };
}

export function stepPhotoelectric(state, dt) {
  state.t += dt;
  state.wavelength = wavelengthAt(state.t);
  return state;
}

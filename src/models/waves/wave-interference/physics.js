/**
 * 波的干涉与加强减弱条件（物理内核：纯函数，不依赖 three / DOM）
 *
 * Δr=|r₁−r₂|；相位差 Δφ=2πΔr/λ；I=4I₀cos²(Δφ/2)；条纹间距 Δx=Lλ/d
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
/** 参数键（供配置审计扫描）：wavelength, sourceSeparation, probeX, screenDistance */
export function parameterKeys() {
  return ['wavelength', 'sourceSeparation', 'probeX', 'screenDistance'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(_time, p) {
  const { wavelength, sourceSeparation, probeX, screenDistance } = p;
  const lam = Math.max(wavelength, 1e-6), d = Math.max(sourceSeparation, 1e-6);
  const r1 = Math.hypot(probeX - d / 2, screenDistance);
  const r2 = Math.hypot(probeX + d / 2, screenDistance);
  const dr = Math.abs(r1 - r2), phase = 2 * Math.PI * dr / lam;
  const c = Math.cos(phase / 2), I = 4 * c * c;
  const order = dr / lam;
  const constructive = Number(Math.abs(order - Math.round(order)) < 1e-6);
  const destructive = Number(Math.abs(order - Math.floor(order) - 0.5) < 1e-6);
  return { pathDifference: dr, phaseDiff: phase, intensity: I,
    order, brightFlag: constructive,
    fringeSpacing: screenDistance * lam / d, amplitude: 2 * Math.abs(c),
    constructive, destructive, waveNumber: 2 * Math.PI / lam };
}

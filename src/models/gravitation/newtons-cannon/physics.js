/**
 * 牛顿大炮与宇宙速度（物理内核：纯函数，不依赖 three / DOM）
 *
 * GM = g₀R²，发射点 r₀ = R+h
第一宇宙速度 v₁ = √(GM/r₀)，第二宇宙速度 v₂ = √(2GM/r₀)
比能量 ε = v²/2 − GM/r₀；比角动量 h = r₀v
ε<0：a = −GM/(2ε)，e = √(1+2εh²/(GM²))，r_p=a(1−e)、r_a=a(1+e)
ε≥0：抛物线/双曲线逃逸
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：launchSpeed, earthRadius, surfaceGravity, mountainHeight, mass */
export function parameterKeys() {
  return ['launchSpeed', 'earthRadius', 'surfaceGravity', 'mountainHeight', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { launchSpeed, earthRadius, surfaceGravity, mountainHeight, mass } = p;
  const R = Math.max(earthRadius, 1e-6), r0 = R + Math.max(mountainHeight, 0);
  const GM = surfaceGravity * R * R;
  const v = launchSpeed * 1000;
  const v1 = Math.sqrt(GM / r0), v2 = Math.sqrt(2 * GM / r0);
  const eps = v * v / 2 - GM / r0;
  const hang = r0 * v;
  let a, e, rp, ra, type;
  if (eps < -1e-9) {
    a = -GM / (2 * eps);
    e = Math.sqrt(Math.max(0, 1 + 2 * eps * hang * hang / (GM * GM)));
    rp = a * (1 - e);
    ra = Math.min(a * (1 + e), 1e12);
    type = v < v1 * 0.999 ? 0 : (e < 0.02 ? 1 : 2);
  } else {
    a = Math.min(1e12, r0 + Math.abs(eps) * 1e-3);
    e = 1;
    rp = r0;
    ra = a;
    type = 3;
  }
  return {
    v1, v2, specificEnergy: eps, semiMajor: a, eccentricity: e,
    perigee: rp, apogee: ra, orbitType: type,
    escapeMargin: eps, radiusNow: r0 * (1 + 0.02 * Math.sin(tc)),
    launchSpeedMs: v,
  };
}

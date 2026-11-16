/**
 * 航天器中的完全失重（物理内核：纯函数，不依赖 three / DOM）
 *
 * GM = g₀R²，轨道半径 r = R + h
重力加速度 g(r) = GM/r²，轨道速度 v = √(GM/r)
向心加速度 a_n = v²/r = GM/r² = g(r)
周期 T = 2π√(r³/GM)；视重 N = m(g(r) − a_n) = 0
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：altitude, earthRadius, surfaceGravity, mass */
export function parameterKeys() {
  return ['altitude', 'earthRadius', 'surfaceGravity', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { altitude, earthRadius, surfaceGravity, mass } = p;
  const R = Math.max(earthRadius, 1e-6);
  const r = R + Math.max(altitude, 0);
  const GM = surfaceGravity * R * R;
  const g = GM / (r * r);
  const v = Math.sqrt(GM / r);
  const T = 2 * Math.PI * Math.sqrt(r * r * r / Math.max(GM, 1e-6));
  const m = Math.max(mass, 1e-6);
  const aN = v * v / r;
  return {
    orbitRadius: r, gravityAtOrbit: g, orbitalSpeed: v, period: T,
    centripetalAccel: aN, apparentWeight: m * (g - aN),
    surfaceWeight: m * surfaceGravity,
    weightRatio: (g - aN) / Math.max(surfaceGravity, 1e-6),
    gravityRatio: g / Math.max(surfaceGravity, 1e-6),
    angularSpeed: v / r,
    mechanicalEnergy: -GM / (2 * r),
  };
}

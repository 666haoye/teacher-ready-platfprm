/**
 * 人造卫星与同步卫星（物理内核：纯函数，不依赖 three / DOM）
 *
 * GM = g₀R²，开普勒第三定律 T² = 4π²r³/GM
轨道半径 r = (GMT²/4π²)^(1/3)，高度 h = r − R
轨道速度 v = √(GM/r)，角速度 ω = 2π/T
同步条件 T = 24 h → h ≈ 3.6×10⁷ m
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：periodHours, earthRadius, surfaceGravity, mass */
export function parameterKeys() {
  return ['periodHours', 'earthRadius', 'surfaceGravity', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { periodHours, earthRadius, surfaceGravity, mass } = p;
  const R = Math.max(earthRadius, 1e-6), GM = surfaceGravity * R * R;
  const T = periodHours * 3600;
  const r = Math.cbrt(GM * T * T / (4 * Math.PI * Math.PI));
  const Ts = 24 * 3600;
  const rs = Math.cbrt(GM * Ts * Ts / (4 * Math.PI * Math.PI));
  const v = Math.sqrt(GM / Math.max(r, 1e-6));
  const w = 2 * Math.PI / Math.max(T, 1e-6);
  const g = GM / (r * r);
  return {
    orbitalRadius: r, altitude: Math.max(0, r - R),
    orbitalSpeed: v, angularSpeed: w,
    centripetalAccel: v * v / Math.max(r, 1e-6),
    gravityAtOrbit: g, syncRadius: rs, syncAltitude: Math.max(0, rs - R),
    periodSeconds: T, isSync: Math.abs(periodHours - 24) < 0.26 ? 1 : 0,
    surfaceWeightRatio: g / Math.max(surfaceGravity, 1e-6),
  };
}

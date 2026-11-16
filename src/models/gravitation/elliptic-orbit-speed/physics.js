/**
 * 椭圆轨道上的速率变化（物理内核：纯函数，不依赖 three / DOM）
 *
 * 开普勒方程 M = E − e·sinE（牛顿迭代），ν 由 tan(ν/2)=√((1+e)/(1−e))·tan(E/2)
轨道半径 r(ν) = a(1−e²)/(1+e·cosν)
活力公式 v² = GM(2/r − 1/a)，比角动量 h = √(GM·a(1−e²))
v_t = h/r，v_r = (GM/h)·e·sinν，面积速度 dA/dt = h/2 恒定
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：semiMajor, eccentricity, gravitationalParameter, mass */
export function parameterKeys() {
  return ['semiMajor', 'eccentricity', 'gravitationalParameter', 'mass'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { semiMajor, eccentricity, gravitationalParameter, mass } = p;
  const a = Math.max(semiMajor, 1e-6) * 1e6;
  const e = clamp(eccentricity, 0, 0.95);
  const GM = Math.max(gravitationalParameter, 1e-6) * 1e14;
  const T = 2 * Math.PI * Math.sqrt(a * a * a / GM);
  const M = 2 * Math.PI * ((tc % T) / Math.max(T, 1e-6));
  let E = M;
  for (let i = 0; i < 14; i++) {
    const den = 1 - e * Math.cos(E);
    E = E - (E - e * Math.sin(E) - M) / (Math.abs(den) > 1e-9 ? den : 1e-9);
  }
  if (!Number.isFinite(E)) E = M;
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2),
                            Math.sqrt(Math.max(1 - e, 1e-9)) * Math.cos(E / 2));
  const r = a * (1 - e * e) / Math.max(1 + e * Math.cos(nu), 1e-9);
  const v = Math.sqrt(Math.max(0, GM * (2 / r - 1 / a)));
  const h = Math.sqrt(GM * a * Math.max(1 - e * e, 1e-9));
  const vt = h / r;
  const vr = (GM / Math.max(h, 1e-6)) * e * Math.sin(nu);
  const rp = a * (1 - e), ra = a * (1 + e);
  const vp = Math.sqrt(Math.max(0, GM * (2 / rp - 1 / a)));
  const va = Math.sqrt(Math.max(0, GM * (2 / ra - 1 / a)));
  return {
    trueAnomaly: nu * 180 / Math.PI, radius: r, speed: v,
    radialSpeed: vr, tangentialSpeed: vt,
    angularMomentum: h, arealVelocity: h / 2,
    periSpeed: vp, apoSpeed: va,
    specificEnergy: -GM / (2 * a), period: T, periRadius: rp,
  };
}

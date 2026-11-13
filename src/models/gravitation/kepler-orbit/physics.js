/**
 * 开普勒行星运动三定律（纯函数内核，不依赖 Three.js 与 DOM）。
 *
 * 教材定位：人教版必修二第七章第 1 节「行星的运动」。
 *
 * 一、轨道方程（极坐标，太阳在焦点）
 *       r(θ) = p / (1 + e·cosθ),   p = a(1 − e²)
 *   a 半长轴、e 偏心率、近日点 θ=0、远日点 θ=π。
 *       r近 = a(1 − e),  r远 = a(1 + e),  焦距 c = a·e
 *
 * 二、用偏近点角 E 做解析推进（比数值积分更稳，面积速度天然守恒）
 *       开普勒方程   M = E − e·sinE,   M = 2π(t − t₀)/T
 *       位置         x = a(cosE − e),  y = b·sinE,  b = a√(1−e²)
 *       日心距       r = a(1 − e·cosE)
 *   牛顿迭代解 E（e<1 时收敛极快，5 次迭代已到机器精度）。
 *
 * 三、第三定律与面积速度
 *       T² / a³ = 1/M           （M 以太阳质量为单位，T 以年为单位）
 *       dA/dt   = π·a·b / T     （常量，等于 h/2 —— 第二定律）
 *   本内核所有「扫过面积」都由 A = (πab/T)·t 直接给出，因此
 *   任意两个等长时间间隔扫过的面积严格相等（断言里按 1e-12 校验）。
 *
 * 单位约定：长度 AU、时间 yr、中心天体质量以太阳质量为单位。
 * 1 AU/yr = 4.74057 km/s，用于把速度换算成课堂上熟悉的 km/s。
 */

/** 1 AU/yr 折合多少 km/s */
export const AU_PER_YEAR_IN_KM_S = 4.74057;

const TAU = Math.PI * 2;

export function orbitElements({ semiMajor: a, eccentricity: e, mass }) {
  const b = a * Math.sqrt(1 - e * e);
  const period = Math.sqrt((a ** 3) / mass);      // 开普勒第三定律
  const mu = 4 * Math.PI ** 2 * mass;             // 引力参数（AU³/yr²）
  const areal = (Math.PI * a * b) / period;       // 面积速度 dA/dt
  return {
    a,
    e,
    mass,
    b,
    semiLatus: a * (1 - e * e),                   // p
    period,
    mu,
    areal,
    focalDistance: a * e,
    periapsis: a * (1 - e),
    apoapsis: a * (1 + e),
  };
}

/** 牛顿迭代解偏近点角 E：E − e·sinE = M */
export function solveEccentricAnomaly(meanAnomaly, e, iterations = 12) {
  const M = meanAnomaly;
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < iterations; i++) {
    const f = E - e * Math.sin(E) - M;
    const df = 1 - e * Math.cos(E);
    const delta = f / df;
    E -= delta;
    if (Math.abs(delta) < 1e-14) break;
  }
  return E;
}

/**
 * 任意时刻的轨道状态（t 以年为单位，从近日点起算）。
 * 返回量全部是「物理量」，渲染层再乘比例尺。
 */
export function orbitStateAt(elements, t) {
  const { a, e, b, period, mu, areal } = elements;
  const phase = ((t % period) + period) % period;
  const meanAnomaly = (TAU * phase) / period;
  const E = solveEccentricAnomaly(meanAnomaly, e);

  const x = a * (Math.cos(E) - e);       // 轨道平面内，太阳在原点
  const y = b * Math.sin(E);
  const r = a * (1 - e * Math.cos(E));
  const speed = Math.sqrt(mu * (2 / r - 1 / a));   // 活力公式
  const trueAnomaly = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);

  return {
    t: phase,
    meanAnomaly,
    eccentricAnomaly: E,
    x,
    y,
    r,
    trueAnomaly,
    speed,
    speedKmS: speed * AU_PER_YEAR_IN_KM_S,
    // 角速度 ω = h/r²，h = 2·面积速度
    omega: (2 * areal) / (r * r),
    area: areal * phase,                 // 从近日点起扫过的面积
    areal,
  };
}

/** 两时刻之间扫过的面积（解析式，恒定面积速度的直接体现） */
export function sectorArea(elements, t1, t2) {
  return elements.areal * (t2 - t1);
}

/**
 * 从 t1 到 t2 的一段轨道弧（含太阳在原点），用于绘制扇形。
 * 返回 segments + 2 个点：第 0 个是太阳，其余沿椭圆排列。
 */
export function sectorPoints(elements, t1, t2, segments = 40) {
  const points = [{ x: 0, y: 0 }];
  for (let i = 0; i <= segments; i++) {
    const t = t1 + ((t2 - t1) * i) / segments;
    const state = orbitStateAt(elements, t);
    points.push({ x: state.x, y: state.y });
  }
  return points;
}

/** 整条椭圆轨道的采样点（渲染轨道线） */
export function orbitPolyline(elements, segments = 256) {
  const points = [];
  const { a, b, e } = elements;
  for (let i = 0; i < segments; i++) {
    const E = (TAU * i) / segments;
    points.push({ x: a * (Math.cos(E) - e), y: b * Math.sin(E) });
  }
  return points;
}

/** 由近日点、远日点反推偏心率（断言里用来校验几何自洽） */
export function eccentricityFromApsides(periapsis, apoapsis) {
  return (apoapsis - periapsis) / (apoapsis + periapsis);
}

export function createOrbitState(parameters) {
  const elements = orbitElements(parameters);
  return {
    t: 0,
    ...orbitStateAt(elements, 0),
    elements,
  };
}

/** 推进 dt（年）：角度由解析解给出，不累积误差 */
export function stepOrbit(state, dt) {
  state.t += dt;
  Object.assign(state, orbitStateAt(state.elements, state.t));
  return state;
}

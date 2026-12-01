/**
 * 卫星变轨与开普勒定律 — 纯物理计算内核（无 DOM 依赖，Node 单测与浏览器共用）
 *
 * 单位约定：
 *   距离：km（物理计算在 km-s 制下进行，同时导出 SI 制 T²/a³ 与比机械能 MJ/kg）
 *   速度：km/s
 *   时间：s
 *   比机械能：MJ/kg（数值上 1 km²/s² = 1 MJ/kg）
 */
import { clamp } from '../../shared/math.js';

export const EARTH_RADIUS_KM = 6371;
export const MU_EARTH_KM3_S2 = 398600.4418;
export const MU_EARTH_M3_S2 = MU_EARTH_KM3_S2 * 1e9; // 3.986004418e14 m^3/s^2
export const FIRST_COSMIC_VELOCITY_KMS = Math.sqrt(MU_EARTH_KM3_S2 / EARTH_RADIUS_KM);

export const MIN_ORBIT_KM = 6600;
export const MAX_ORBIT_KM = 42400;

export const DEFAULT_PARAMS = {
  r1Km: 6800,
  r2Km: 20400,
  timeScale: 600,
};

/** 归一化并夹紧输入参数，确保始终落在安全物理区间内 */
export function normalizeParams(params = {}) {
  const r1Raw = Number(params.r1Km);
  const r2Raw = Number(params.r2Km);
  const scaleRaw = Number(params.timeScale);
  return {
    r1Km: clamp(Number.isFinite(r1Raw) ? r1Raw : DEFAULT_PARAMS.r1Km, MIN_ORBIT_KM, MAX_ORBIT_KM),
    r2Km: clamp(Number.isFinite(r2Raw) ? r2Raw : DEFAULT_PARAMS.r2Km, MIN_ORBIT_KM, MAX_ORBIT_KM),
    timeScale: clamp(Number.isFinite(scaleRaw) ? scaleRaw : DEFAULT_PARAMS.timeScale, 50, 3000),
  };
}

/** 活力公式（Vis-Viva Equation）：v = sqrt(GM * (2/r - 1/a))，单位 km/s */
export function visVivaSpeedKms(rKm, aKm) {
  const r = Math.max(EARTH_RADIUS_KM * 0.5, Number(rKm) || EARTH_RADIUS_KM);
  const a = Math.max(EARTH_RADIUS_KM * 0.5, Number(aKm) || r);
  const term = Math.max(0, 2 / r - 1 / a);
  return Math.sqrt(MU_EARTH_KM3_S2 * term);
}

/** 圆轨道线速度 v_c = sqrt(GM / r)，单位 km/s */
export function circularSpeedKms(rKm) {
  const r = Math.max(EARTH_RADIUS_KM * 0.5, Number(rKm) || EARTH_RADIUS_KM);
  return Math.sqrt(MU_EARTH_KM3_S2 / r);
}

/** 开普勒第三定律计算轨道周期 T = 2π * sqrt(a³ / GM)，单位 s */
export function orbitalPeriodSec(aKm) {
  const a = Math.max(EARTH_RADIUS_KM * 0.5, Number(aKm) || EARTH_RADIUS_KM);
  return 2 * Math.PI * Math.sqrt((a ** 3) / MU_EARTH_KM3_S2);
}

/**
 * 计算霍曼转移全套轨道根数、速度增量、周期平方比与比机械能
 * 支持 r2 > r1（升轨）、r2 = r1（退化为圆轨道）及 r2 < r1（降轨）
 */
export function computeHohmannTransfer(params = {}) {
  const { r1Km, r2Km, timeScale } = normalizeParams(params);
  const aKm = 0.5 * (r1Km + r2Km);
  const bKm = Math.sqrt(r1Km * r2Km);
  const cKm = 0.5 * Math.abs(r2Km - r1Km);
  const e = Math.abs(r2Km - r1Km) / (r1Km + r2Km);

  const rpKm = Math.min(r1Km, r2Km);
  const raKm = Math.max(r1Km, r2Km);

  const vc1Kms = circularSpeedKms(r1Km);
  const vc2Kms = circularSpeedKms(r2Km);

  // 转移椭圆在 r1 与 r2 处的瞬时线速度（活力公式）
  const vt1Kms = r1Km === r2Km ? vc1Kms : visVivaSpeedKms(r1Km, aKm);
  const vt2Kms = r1Km === r2Km ? vc2Kms : visVivaSpeedKms(r2Km, aKm);

  // 两次瞬时点火速度增量（正值表示顺向加速，负值表示逆向减速，r2=r1 时严格为 0）
  const dv1Kms = r1Km === r2Km ? 0 : vt1Kms - vc1Kms;
  const dv2Kms = r1Km === r2Km ? 0 : vc2Kms - vt2Kms;
  const dvTotalKms = Math.abs(dv1Kms) + Math.abs(dv2Kms);

  const vpKms = visVivaSpeedKms(rpKm, aKm);
  const vaKms = visVivaSpeedKms(raKm, aKm);

  const t1Sec = orbitalPeriodSec(r1Km);
  const tTransSec = orbitalPeriodSec(aKm);
  const tHalfTransSec = 0.5 * tTransSec;
  const t2Sec = orbitalPeriodSec(r2Km);

  const aMeters = aKm * 1000;
  const keplerTheorySi = (4 * Math.PI * Math.PI) / MU_EARTH_M3_S2;
  const keplerRatioSi = (tTransSec * tTransSec) / (aMeters ** 3);
  const keplerRelErr = Math.abs(keplerRatioSi - keplerTheorySi) / keplerTheorySi;

  // 比机械能 ε = -GM / (2a)（单位 MJ/kg = km²/s²）
  const eps1MjKg = -MU_EARTH_KM3_S2 / (2 * r1Km);
  const epsTransMjKg = -MU_EARTH_KM3_S2 / (2 * aKm);
  const eps2MjKg = -MU_EARTH_KM3_S2 / (2 * r2Km);

  return {
    r1Km,
    r2Km,
    rpKm,
    raKm,
    aKm,
    bKm,
    cKm,
    e,
    timeScale,
    vc1Kms,
    vc2Kms,
    vt1Kms,
    vt2Kms,
    vpKms,
    vaKms,
    dv1Kms,
    dv2Kms,
    dvTotalKms,
    t1Sec,
    tTransSec,
    tHalfTransSec,
    t2Sec,
    keplerTheorySi,
    keplerRatioSi,
    keplerRelErr,
    eps1MjKg,
    epsTransMjKg,
    eps2MjKg,
    deltaEps1MjKg: epsTransMjKg - eps1MjKg,
    deltaEps2MjKg: eps2MjKg - epsTransMjKg,
    firstCosmicKms: FIRST_COSMIC_VELOCITY_KMS,
  };
}

/**
 * 牛顿迭代求解开普勒方程 M = E - e * sin(E)
 * @param {number} meanAnomalyRad 平近点角 M (rad)
 * @param {number} eccentricity 偏心率 e ∈ [0, 0.99]
 * @returns {number} 偏近点角 E (rad)
 */
export function solveKeplerEquation(meanAnomalyRad, eccentricity) {
  const twoPi = 2 * Math.PI;
  const e = clamp(Number(eccentricity) || 0, 0, 0.99);
  const M = (((Number(meanAnomalyRad) || 0) % twoPi) + twoPi) % twoPi;
  if (e < 1e-10) return M;

  let E = M + e * Math.sin(M);
  for (let i = 0; i < 12; i += 1) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const delta = f / Math.max(1e-12, fp);
    E -= delta;
    if (Math.abs(delta) < 1e-13) break;
  }
  return E;
}

/**
 * 由转移椭圆上的真近点角（或极角）求精确半径与位置
 * 约定：起点 r1 位于 +X 轴 (θ = 0)，终点 r2 位于 -X 轴 (θ = π)
 */
function evalTransferAtMeanAnomaly(hohmann, meanAnomalyRad) {
  const { aKm, e, r1Km, r2Km } = hohmann;
  const E = solveKeplerEquation(meanAnomalyRad, e);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const denom = Math.max(1e-12, 1 - e * cosE);
  const rKm = aKm * denom;

  // 真近点角 ν（相对近地点）
  const cosNu = (cosE - e) / denom;
  const sinNu = (Math.sqrt(Math.max(0, 1 - e * e)) * sinE) / denom;
  const nu = Math.atan2(sinNu, cosNu);

  // 若 r1 <= r2，r1 为近地点，θ = ν；若 r1 > r2，r1 为远地点，θ = ν - π
  const rawTheta = r1Km <= r2Km ? nu : nu - Math.PI;
  const twoPi = 2 * Math.PI;
  const thetaRad = ((rawTheta % twoPi) + twoPi) % twoPi;
  const vKms = visVivaSpeedKms(rKm, aKm);

  return { rKm, thetaRad, vKms };
}

/** 霍曼演示模式中点火 1 前的初始圆轨预跑弧段时长（物理时间，s） */
export function preBurnDurationSec(hohmann) {
  return 0.1 * hohmann.t1Sec;
}

/**
 * 计算给定模式与仿真时刻 tSim (s) 下的卫星瞬时物理状态
 * @param {object} params
 * @param {'orbit1'|'hohmann'|'ellipse'|'orbit2'} mode
 * @param {number} tSim 仿真物理时间 (s)
 */
export function evaluateOrbitState(params, mode, tSim) {
  const h = computeHohmannTransfer(params);
  const t = Math.max(0, Number(tSim) || 0);
  const twoPi = 2 * Math.PI;

  let rKm = h.r1Km;
  let thetaRad = 0;
  let vKms = h.vc1Kms;
  let activeOrbit = 'orbit1';
  let activePeriodSec = h.t1Sec;
  let activeSemiMajorKm = h.r1Km;
  let phaseLabel = '初始圆轨 r₁ 运行';
  let burn1Intensity = 0;
  let burn2Intensity = 0;

  if (mode === 'orbit1') {
    const omega1 = twoPi / h.t1Sec;
    thetaRad = (omega1 * t) % twoPi;
    rKm = h.r1Km;
    vKms = h.vc1Kms;
    activeOrbit = 'orbit1';
    activePeriodSec = h.t1Sec;
    activeSemiMajorKm = h.r1Km;
    phaseLabel = '初始圆轨 r₁ 匀速圆周运动';
  } else if (mode === 'orbit2') {
    const omega2 = twoPi / h.t2Sec;
    thetaRad = (Math.PI + omega2 * t) % twoPi;
    rKm = h.r2Km;
    vKms = h.vc2Kms;
    activeOrbit = 'orbit2';
    activePeriodSec = h.t2Sec;
    activeSemiMajorKm = h.r2Km;
    phaseLabel = '目标圆轨 r₂ 匀速圆周运动';
  } else if (mode === 'ellipse') {
    const baseM = h.r1Km <= h.r2Km ? 0 : Math.PI;
    const M = baseM + (twoPi / h.tTransSec) * t;
    const st = evalTransferAtMeanAnomaly(h, M);
    rKm = st.rKm;
    thetaRad = st.thetaRad;
    vKms = st.vKms;
    activeOrbit = 'transfer';
    activePeriodSec = h.tTransSec;
    activeSemiMajorKm = h.aKm;
    phaseLabel = h.e < 1e-6 ? '退化圆轨道（e = 0）' : '完整椭圆轨道（开普勒二/三定律）';
  } else {
    // 完整霍曼变轨两步点火时序：预跑圆轨1 -> 点火1 -> 半椭圆转移 -> 点火2 -> 圆轨2
    const tPre = preBurnDurationSec(h);
    const tEndTrans = tPre + h.tHalfTransSec;
    const burnWindowSec = Math.min(h.t1Sec * 0.08, 450);

    if (t < tPre) {
      const startAngle = -0.1 * twoPi;
      const omega1 = twoPi / h.t1Sec;
      const rawTheta = startAngle + omega1 * t;
      thetaRad = ((rawTheta % twoPi) + twoPi) % twoPi;
      rKm = h.r1Km;
      vKms = h.vc1Kms;
      activeOrbit = 'orbit1';
      activePeriodSec = h.t1Sec;
      activeSemiMajorKm = h.r1Km;
      phaseLabel = '阶段 1/3：初始圆轨待命，即将于近点点火';
    } else if (t < tEndTrans) {
      const dtTrans = t - tPre;
      const baseM = h.r1Km <= h.r2Km ? 0 : Math.PI;
      const M = baseM + (twoPi / h.tTransSec) * dtTrans;
      const st = evalTransferAtMeanAnomaly(h, M);
      rKm = st.rKm;
      thetaRad = st.thetaRad;
      vKms = st.vKms;
      activeOrbit = 'transfer';
      activePeriodSec = h.tTransSec;
      activeSemiMajorKm = h.aKm;
      if (dtTrans < burnWindowSec && Math.abs(h.dv1Kms) > 1e-4) {
        burn1Intensity = 1 - dtTrans / burnWindowSec;
        phaseLabel = '第一次变轨点火（Δv₁）：进入霍曼转移椭圆轨';
      } else {
        phaseLabel = '阶段 2/3：霍曼转移椭圆滑行（引力做功）';
      }
    } else {
      const dtPost = t - tEndTrans;
      const omega2 = twoPi / h.t2Sec;
      thetaRad = (Math.PI + omega2 * dtPost) % twoPi;
      rKm = h.r2Km;
      vKms = h.vc2Kms;
      activeOrbit = 'orbit2';
      activePeriodSec = h.t2Sec;
      activeSemiMajorKm = h.r2Km;
      if (dtPost < burnWindowSec && Math.abs(h.dv2Kms) > 1e-4) {
        burn2Intensity = 1 - dtPost / burnWindowSec;
        phaseLabel = '第二次变轨点火（Δv₂）：进入目标高轨圆轨';
      } else {
        phaseLabel = '阶段 3/3：已入轨，沿目标圆轨 r₂ 稳定运行';
      }
    }
  }

  const xKm = rKm * Math.cos(thetaRad);
  const yKm = rKm * Math.sin(thetaRad);

  // 计算单位质量动能、势能、机械能（MJ/kg）与引力加速度（m/s²）
  const ekMjKg = 0.5 * vKms * vKms;
  const epMjKg = -MU_EARTH_KM3_S2 / rKm;
  const epsMjKg = ekMjKg + epMjKg;
  const rMeters = rKm * 1000;
  const gAccMs2 = MU_EARTH_M3_S2 / (rMeters * rMeters);

  // 轨道切向速度方向（逆时针方向）
  const eccForTangent = activeOrbit === 'transfer' ? h.e : 0;
  // 在轨道极坐标 r(θ) = p / (1 + s * e * cos(θ)) 中（s=+1 若 r1<=r2，s=-1 若 r1>r2）
  const s = h.r1Km <= h.r2Km ? 1 : -1;
  const cosT = Math.cos(thetaRad);
  const sinT = Math.sin(thetaRad);
  const drDthetaFactor = (s * eccForTangent * sinT) / Math.max(1e-9, 1 + s * eccForTangent * cosT);
  const txRaw = drDthetaFactor * cosT - sinT;
  const tyRaw = drDthetaFactor * sinT + cosT;
  const tMag = Math.hypot(txRaw, tyRaw) || 1;

  return {
    hohmann: h,
    tSim: t,
    rKm,
    thetaRad,
    thetaDeg: (thetaRad * 180) / Math.PI,
    xKm,
    yKm,
    vKms,
    ekMjKg,
    epMjKg,
    epsMjKg,
    gAccMs2,
    activeOrbit,
    activePeriodSec,
    activeSemiMajorKm,
    phaseLabel,
    burn1Intensity,
    burn2Intensity,
    tangentUnit: { x: txRaw / tMag, y: tyRaw / tMag },
  };
}

/** 采样全圆周极角 θ ∈ [0°, 360°] 下的转移椭圆与两条圆轨速度分布 */
export function sampleVelocityCurve(params, steps = 180) {
  const h = computeHohmannTransfer(params);
  const count = Math.max(12, steps);
  const s = h.r1Km <= h.r2Km ? 1 : -1;
  const pKm = h.aKm * (1 - h.e * h.e);

  const transfer = [];
  const orbit1 = [];
  const orbit2 = [];

  for (let i = 0; i <= count; i += 1) {
    const deg = (360 * i) / count;
    const rad = (deg * Math.PI) / 180;
    const r = pKm / Math.max(1e-9, 1 + s * h.e * Math.cos(rad));
    transfer.push({ x: deg, y: visVivaSpeedKms(r, h.aKm) });
    orbit1.push({ x: deg, y: h.vc1Kms });
    orbit2.push({ x: deg, y: h.vc2Kms });
  }
  return { transfer, orbit1, orbit2 };
}

/** 采样转移椭圆上比动能 e_k、比势能 e_p 与比机械能 ε 随极角 θ 的变化 */
export function sampleEnergyCurve(params, steps = 180) {
  const h = computeHohmannTransfer(params);
  const count = Math.max(12, steps);
  const s = h.r1Km <= h.r2Km ? 1 : -1;
  const pKm = h.aKm * (1 - h.e * h.e);

  const ek = [];
  const ep = [];
  const epsTransfer = [];

  for (let i = 0; i <= count; i += 1) {
    const deg = (360 * i) / count;
    const rad = (deg * Math.PI) / 180;
    const r = pKm / Math.max(1e-9, 1 + s * h.e * Math.cos(rad));
    const v = visVivaSpeedKms(r, h.aKm);
    const ekVal = 0.5 * v * v;
    const epVal = -MU_EARTH_KM3_S2 / r;
    ek.push({ x: deg, y: ekVal });
    ep.push({ x: deg, y: epVal });
    epsTransfer.push({ x: deg, y: ekVal + epVal });
  }
  return {
    ek,
    ep,
    epsTransfer,
    eps1MjKg: h.eps1MjKg,
    eps2MjKg: h.eps2MjKg,
  };
}

/**
 * 放射性衰变与半衰期 — 纯物理计算内核（无 DOM 依赖）
 *
 * 涵盖两大教学物理模块：
 * 1. 原子核衰变统计规律：
 *    N(t) = N0 * (1/2)^(t / T),  λ = ln(2) / T,  A(t) = λ * N(t)
 *    单核随机衰变寿命按指数分布采样，大样本统计趋近理论指数规律。
 * 2. α、β、γ 三种射线在匀强磁场中的偏转与屏蔽穿透特性：
 *    - α 射线（4He 核，+2e）：电离强、穿透弱（薄纸即可挡住）；在磁场中向 +z 小角度偏转。
 *    - β 射线（高速电子，-e）：穿透较强（数毫米铝板挡住）；在磁场中向 -z 大角度偏转。
 *    - γ 射线（高能光子，0）：不带电，在磁场中偏转角严格为 0；穿透极强（需较厚铅板衰减）。
 */
import { clamp, linearRegression } from '../../shared/math.js';

export const DEFAULT_PARAMS = {
  N0: 1000,
  halfLife: 4.0, // s
  B: 0.6, // T
  shieldMaterial: 'none', // 'none' | 'paper' | 'aluminum' | 'lead'
  shieldThicknessMm: 3.0, // mm
};

export const SHIELD_MATERIALS = {
  none: { id: 'none', label: '无挡板', defaultThicknessMm: 0 },
  paper: { id: 'paper', label: '薄纸', defaultThicknessMm: 0.1 },
  aluminum: { id: 'aluminum', label: '铝板', defaultThicknessMm: 3.0 },
  lead: { id: 'lead', label: '铅板', defaultThicknessMm: 10.0 },
};

// 教学尺度磁刚度倒数系数 (单位：m^-1 · T^-1)，反映 m*v/|q| 的量级差异
const CURVATURE_COEFF = {
  alpha: 0.082, // 比荷小，带正电（+z 偏转，曲率较小）
  beta: -0.34,  // 比荷大，带负电（-z 偏转，曲率显著更大）
  gamma: 0,     // 不带电，偏转严格为 0
};

/** 衰变常量 λ = ln(2) / T (s⁻¹) */
export function decayConstant(halfLife) {
  const T = clamp(Number(halfLife) || DEFAULT_PARAMS.halfLife, 0.2, 60);
  return Math.LN2 / T;
}

/** 理论剩余原子核数 N(t) = N0 * (1/2)^(t / T) */
export function theoreticalRemaining(N0, halfLife, t) {
  const n0 = Math.max(0, Number(N0) || 0);
  const T = clamp(Number(halfLife) || DEFAULT_PARAMS.halfLife, 0.2, 60);
  const time = Math.max(0, Number(t) || 0);
  return n0 * Math.pow(0.5, time / T);
}

/** 综合计算 t 时刻的理论衰变物理量 */
export function evaluateDecayAt(N0, halfLife, t) {
  const n0 = clamp(Number(N0) || DEFAULT_PARAMS.N0, 10, 5000);
  const T = clamp(Number(halfLife) || DEFAULT_PARAMS.halfLife, 0.2, 60);
  const time = Math.max(0, Number(t) || 0);
  const lambda = decayConstant(T);
  const remainingRatio = Math.pow(0.5, time / T);
  const theoreticalN = n0 * remainingRatio;
  const decayedN = n0 - theoreticalN;
  const activityBq = lambda * theoreticalN;

  return {
    t: time,
    N0: n0,
    halfLife: T,
    lambda,
    halfLifeElapsed: time / T,
    theoreticalN,
    decayedN,
    remainingRatio,
    activityBq,
  };
}

/** 可复现的 Mulberry32 伪随机数生成器 */
export function createSeededRng(seed = 202605) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state += 0x6d2b79f5;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 为 N0 个原子核分别生成服从指数分布的随机衰变时刻 t_i = -T * log2(1 - U)
 * 同时返回无量纲半衰期寿命 u_i = t_i / T，便于在不重置样本下平滑观察半衰期缩放
 */
export function generateDecaySample(N0, halfLife, rng = Math.random) {
  const count = Math.round(clamp(Number(N0) || DEFAULT_PARAMS.N0, 10, 5000));
  const T = clamp(Number(halfLife) || DEFAULT_PARAMS.halfLife, 0.2, 60);
  const halfLifeUnits = new Float64Array(count);
  const decayTimes = new Float64Array(count);

  for (let i = 0; i < count; i += 1) {
    const raw = Number(rng());
    const u = clamp(Number.isFinite(raw) ? raw : 0.5, 1e-7, 1 - 1e-7);
    const tauUnits = -Math.log2(1 - u);
    halfLifeUnits[i] = tauUnits;
    decayTimes[i] = tauUnits * T;
  }

  return { count, halfLife: T, halfLifeUnits, decayTimes };
}

/** 统计在给定时刻 t 时样本中尚未衰变的原子核数 */
export function countRemainingInSample(sample, t) {
  const time = Math.max(0, Number(t) || 0);
  const times = sample?.decayTimes;
  if (!times || times.length === 0) {
    return { remaining: 0, decayed: 0, total: 0, ratio: 0 };
  }
  let remaining = 0;
  for (let i = 0; i < times.length; i += 1) {
    if (times[i] > time) remaining += 1;
  }
  const total = times.length;
  return {
    remaining,
    decayed: total - remaining,
    total,
    ratio: total > 0 ? remaining / total : 0,
  };
}

/** 生成理论 N-t 参考曲线点 */
export function sampleTheoreticalDecayCurve(N0, halfLife, tMax, steps = 100) {
  const count = Math.max(2, Math.round(steps));
  const maxT = Math.max(0.5, Number(tMax) || 16);
  const points = [];
  for (let k = 0; k <= count; k += 1) {
    const t = (maxT * k) / count;
    points.push({ x: t, y: theoreticalRemaining(N0, halfLife, t) });
  }
  return points;
}

/**
 * 对实测 (t, N) 序列做对数变换线性回归：ln(N) = slope * t + intercept
 * 反推指数拟合曲线与拟合半衰期 T_fit = -ln(2) / slope
 */
export function fitExponentialDecay(points) {
  const logPts = [];
  for (const p of points ?? []) {
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y) && p.y >= 2) {
      logPts.push({ x: p.x, y: Math.log(p.y) });
    }
  }
  if (logPts.length < 4) {
    return {
      valid: false,
      slope: 0,
      intercept: 0,
      r2: 0,
      fittedN0: 0,
      fittedHalfLife: 0,
      sampleCurve: () => [],
    };
  }

  const reg = linearRegression(logPts);
  if (!reg.valid || !Number.isFinite(reg.slope) || reg.slope >= -1e-4) {
    return {
      valid: false,
      slope: 0,
      intercept: 0,
      r2: 0,
      fittedN0: 0,
      fittedHalfLife: 0,
      sampleCurve: () => [],
    };
  }

  const fittedN0 = Math.exp(clamp(reg.intercept, -20, 20));
  const fittedHalfLife = -Math.LN2 / reg.slope;

  return {
    valid: Number.isFinite(fittedHalfLife) && fittedHalfLife > 0,
    slope: reg.slope,
    intercept: reg.intercept,
    r2: reg.r2,
    fittedN0,
    fittedHalfLife,
    sampleCurve(tMax, steps = 80) {
      const count = Math.max(2, Math.round(steps));
      const maxT = Math.max(0.5, Number(tMax) || 16);
      const out = [];
      for (let k = 0; k <= count; k += 1) {
        const t = (maxT * k) / count;
        out.push({ x: t, y: fittedN0 * Math.exp(reg.slope * t) });
      }
      return out;
    },
  };
}

/**
 * 计算屏蔽挡板对 α、β、γ 三种射线的透过率（0 ~ 1）
 * @param {'none'|'paper'|'aluminum'|'lead'} material
 * @param {number} thicknessMm 挡板厚度（mm）
 */
export function evaluateShieldTransmission(material, thicknessMm = 3.0) {
  const mat = SHIELD_MATERIALS[material] ? material : 'none';
  const d = Math.max(0, Number(thicknessMm) || 0);

  if (mat === 'none' || d <= 0) {
    return { alpha: 1, beta: 1, gamma: 1, effectiveThicknessMm: 0 };
  }

  if (mat === 'paper') {
    return {
      alpha: 0,
      beta: 0.92,
      gamma: 0.998,
      effectiveThicknessMm: 0.1,
    };
  }

  if (mat === 'aluminum') {
    const alpha = d >= 0.05 ? 0 : Math.exp(-120 * d);
    const rawBeta = Math.exp(-1.15 * d);
    const beta = rawBeta < 0.002 ? 0 : rawBeta;
    const gamma = Math.exp(-0.018 * d);
    return { alpha, beta, gamma, effectiveThicknessMm: d };
  }

  // lead（铅板）
  const alpha = 0;
  const rawBeta = Math.exp(-4.8 * d);
  const beta = rawBeta < 0.002 ? 0 : rawBeta;
  const gamma = Math.exp(-0.085 * d);
  return { alpha, beta, gamma, effectiveThicknessMm: d };
}

/**
 * 计算单种射线在匀强磁场中的偏转角与曲率
 * 约定：沿 +x 入射，匀强磁场沿 +y，故带正电向 +z 偏转（偏转角为正），带负电向 -z 偏转（偏转角为负）
 * @param {'alpha'|'beta'|'gamma'} rayType
 * @param {number} B 磁感应强度（T）
 * @param {number} fieldLength 磁场有效路径长度（m）
 */
export function evaluateRayDeflection(rayType, B, fieldLength = 4.2) {
  const bVal = clamp(Number.isFinite(Number(B)) ? Number(B) : DEFAULT_PARAMS.B, 0, 2.0);
  const L = clamp(Number.isFinite(Number(fieldLength)) ? Number(fieldLength) : 4.2, 0.2, 10);

  if (rayType === 'gamma') {
    return {
      rayType: 'gamma',
      curvature: 0,
      radiusM: Infinity,
      deflectionRad: 0,
      deflectionDeg: 0,
    };
  }

  const coeff = CURVATURE_COEFF[rayType] ?? 0;
  const curvature = coeff * bVal;
  const deflectionRad = clamp(curvature * L, -Math.PI * 0.65, Math.PI * 0.65);
  const deflectionDeg = (deflectionRad * 180) / Math.PI;
  const radiusM = Math.abs(curvature) > 1e-9 ? 1 / Math.abs(curvature) : Infinity;

  return {
    rayType,
    curvature,
    radiusM,
    deflectionRad,
    deflectionDeg,
  };
}

/**
 * 采样射线在 3D 实验台 xz 平面内的完整运动轨迹点
 * 用于精确驱动 3D 轨迹光带、粒子运动与荧光屏落点（无任何估算偏移）
 */
export function sampleRayTrajectory(rayType, B, transmission = 1, config = {}) {
  const {
    xSource = -3.15,
    xShield = -2.25,
    xMagStart = -1.85,
    xMagEnd = 2.05,
    xScreen = 3.25,
    yHeight = 1.05,
    steps = 48,
  } = config;

  const blocked = transmission <= 0.015;
  const points = [];

  if (blocked) {
    const segs = 10;
    for (let i = 0; i <= segs; i += 1) {
      const x = xSource + ((xShield - xSource) * i) / segs;
      points.push({ x, y: yHeight, z: 0 });
    }
    return {
      rayType,
      blocked: true,
      points,
      endPoint: points[points.length - 1],
      deflectionDeg: 0,
    };
  }

  const magLength = xMagEnd - xMagStart;
  const { curvature, deflectionDeg } = evaluateRayDeflection(rayType, B, magLength);

  // 1) 准直段：xSource -> xMagStart（直线）
  for (let i = 0; i <= 8; i += 1) {
    const x = xSource + ((xMagStart - xSource) * i) / 8;
    points.push({ x, y: yHeight, z: 0 });
  }

  // 2) 匀强磁场偏转段：使用圆弧/直线统一参数方程，避免 |κ|->0 除零
  let xCurr = xMagStart;
  let zCurr = 0;
  let theta = 0;
  const magSteps = Math.max(16, steps);
  const ds = magLength / magSteps;

  for (let i = 1; i <= magSteps; i += 1) {
    const s = ds * i;
    if (Math.abs(curvature) < 1e-6) {
      xCurr = xMagStart + s;
      zCurr = 0;
      theta = 0;
    } else {
      const angle = clamp(curvature * s, -Math.PI * 0.65, Math.PI * 0.65);
      xCurr = xMagStart + Math.sin(angle) / curvature;
      zCurr = (1 - Math.cos(angle)) / curvature;
      theta = angle;
    }
    // 防止极大曲率时粒子穿过磁极前后界越界太多
    if (xCurr < xMagStart - 0.2) break;
    points.push({ x: xCurr, y: yHeight, z: zCurr });
  }

  // 3) 离开磁场后沿切线方向匀速直线飞向探测屏 x = xScreen（若射线向侧面偏转过大则截断在边界）
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  if (cosT > 0.12) {
    const remainX = Math.max(0, xScreen - xCurr);
    const flightS = Math.min(remainX / cosT, 4.5);
    for (let i = 1; i <= 10; i += 1) {
      const f = (flightS * i) / 10;
      const px = xCurr + cosT * f;
      const pz = zCurr + sinT * f;
      if (Math.abs(pz) > 2.85) {
        points.push({ x: px, y: yHeight, z: clamp(pz, -2.85, 2.85) });
        break;
      }
      points.push({ x: px, y: yHeight, z: pz });
    }
  }

  return {
    rayType,
    blocked: false,
    points,
    endPoint: points[points.length - 1],
    deflectionDeg,
  };
}

/**
 * 带电粒子在匀强磁场中的圆周运动 — 纯物理计算内核（无 DOM 依赖）
 *
 * 单位约定：
 *   qOverM_1e7 : 比荷 |q|/m，单位 10^7 C/kg（如质子 9.58 对应 9.58×10^7 C/kg）
 *   v_1e6      : 入射速率 v，单位 10^6 m/s（如 2.0 对应 2.0×10^6 m/s）
 *   B          : 磁感应强度大小，单位 T（如 0.20 T）
 *   d          : 有界磁场条带宽度（0 <= y <= d），单位 m
 *   qSign      : 电荷正负（+1 正电荷 / -1 负电荷）
 *   bDir       : 磁场方向（+1 垂直纸面向外 ⊙ / -1 垂直纸面向里 ⊗）
 *
 * 坐标系约定：
 *   粒子从坐标原点 (0, 0) 沿 +y 方向垂直射入磁场。
 *   偏转符号 s = qSign * bDir：
 *     s = +1 时向右偏转，圆心 (+R, 0)，x(t) = R(1 - cos(ωt)), y(t) = R sin(ωt)
 *     s = -1 时向左偏转，圆心 (-R, 0)，x(t) = -R(1 - cos(ωt)), y(t) = R sin(ωt)
 */
import { clamp, linspace } from '../../shared/math.js';

export const PARTICLE_PRESETS = {
  proton: {
    key: 'proton',
    label: '质子 ¹H⁺',
    shortLabel: '¹H⁺',
    qOverM_1e7: 9.58,
    qSign: 1,
    color: '#d97706',
    colorHex: 0xd97706,
  },
  deuteron: {
    key: 'deuteron',
    label: '氘核 ²H⁺',
    shortLabel: '²H⁺',
    qOverM_1e7: 4.79,
    qSign: 1,
    color: '#205749',
    colorHex: 0x205749,
  },
  triton: {
    key: 'triton',
    label: '氚核 ³H⁺',
    shortLabel: '³H⁺',
    qOverM_1e7: 3.19,
    qSign: 1,
    color: '#1A2B4C',
    colorHex: 0x1a2b4c,
  },
};

export const DEFAULT_PARAMS = {
  species: 'proton',
  qOverM_1e7: 9.58,
  qSign: 1,
  v_1e6: 2.0,
  B: 0.20,
  bDir: 1,
  d: 0.080,
  fieldMode: 'spectrometer', // 'full' | 'spectrometer' | 'bounded'
};

/** 物理时间与动画显示时间的固定比例尺：1 真实动画秒 = 1.30×10^-7 物理秒 */
export const PHYSICAL_SECONDS_PER_ANIM_SEC = 1.3e-7;

export function normalizeParams(raw = {}) {
  const qOverM_1e7 = clamp(Number(raw.qOverM_1e7 ?? DEFAULT_PARAMS.qOverM_1e7), 1.0, 20.0);
  const v_1e6 = clamp(Number(raw.v_1e6 ?? DEFAULT_PARAMS.v_1e6), 0.2, 8.0);
  const B = clamp(Number(raw.B ?? DEFAULT_PARAMS.B), 0.02, 1.0);
  const d = clamp(Number(raw.d ?? DEFAULT_PARAMS.d), 0.03, 0.45);
  const qSign = Number(raw.qSign) < 0 ? -1 : 1;
  const bDir = Number(raw.bDir) < 0 ? -1 : 1;
  const fieldMode = ['full', 'spectrometer', 'bounded'].includes(raw.fieldMode)
    ? raw.fieldMode
    : DEFAULT_PARAMS.fieldMode;
  const species = typeof raw.species === 'string' ? raw.species : DEFAULT_PARAMS.species;
  return { species, qOverM_1e7, qSign, v_1e6, B, bDir, d, fieldMode };
}

/**
 * 计算圆周运动、质谱仪落点及有界磁场偏转核心物理量（全 SI 单位输出）
 */
export function computeCyclotronMetrics(rawParams = DEFAULT_PARAMS) {
  const p = normalizeParams(rawParams);
  const qOverM = p.qOverM_1e7 * 1e7; // C/kg
  const v = p.v_1e6 * 1e6;           // m/s
  const B = p.B;                     // T
  const d = p.d;                     // m

  const omega = qOverM * B;          // rad/s
  const radius = v / omega;          // R = mv / (qB) = v / ((q/m) B)
  const period = (2 * Math.PI) / omega; // T = 2πm / (qB)
  const frequency = 1 / period;      // Hz

  const turnSign = p.qSign * p.bDir; // +1 右偏, -1 左偏
  const centerX = turnSign * radius;
  const centerY = 0;

  // 质谱仪半圆打点（y >= 0 半空间）
  const filmHitX = turnSign * 2 * radius;
  const filmDistance = 2 * radius;
  const tHalf = period * 0.5;

  // 有界条带磁场（0 <= y <= d）偏转角与出射状态
  const exitsFarBoundary = radius > d;
  let deflectionAngleRad;
  let exitX;
  let exitY;
  let exitVx;
  let exitVy;
  let timeInBoundedField;
  let chordLength;

  if (exitsFarBoundary) {
    const sinTheta = clamp(d / radius, -1, 1);
    deflectionAngleRad = Math.asin(sinTheta);
    const cosTheta = Math.cos(deflectionAngleRad);
    exitX = turnSign * radius * (1 - cosTheta);
    exitY = d;
    exitVx = turnSign * v * sinTheta;
    exitVy = v * cosTheta;
    timeInBoundedField = deflectionAngleRad / omega;
    chordLength = 2 * radius * Math.sin(deflectionAngleRad * 0.5);
  } else {
    deflectionAngleRad = Math.PI;
    exitX = turnSign * 2 * radius;
    exitY = 0;
    exitVx = 0;
    exitVy = -v;
    timeInBoundedField = tHalf;
    chordLength = 2 * radius;
  }

  const deflectionAngleDeg = (deflectionAngleRad * 180) / Math.PI;
  const isCriticalTangent = Math.abs(radius - d) <= 1e-4;

  return {
    params: p,
    qOverM,
    v,
    B,
    d,
    omega,
    radius,
    period,
    frequency,
    turnSign,
    centerX,
    centerY,
    filmHitX,
    filmDistance,
    tHalf,
    exitsFarBoundary,
    isCriticalTangent,
    deflectionAngleRad,
    deflectionAngleDeg,
    exitX,
    exitY,
    exitVx,
    exitVy,
    timeInBoundedField,
    chordLength,
  };
}

/**
 * 解析计算时刻 tSeconds (s) 的粒子位置、速度与当前阶段状态
 */
export function evaluateParticleState(rawParams, tSeconds = 0) {
  const m = computeCyclotronMetrics(rawParams);
  const t = Math.max(0, Number.isFinite(Number(tSeconds)) ? Number(tSeconds) : 0);
  const { params, radius, omega, turnSign, v, period, tHalf, timeInBoundedField } = m;

  if (params.fieldMode === 'full') {
    const phi = omega * t;
    return {
      t,
      x: turnSign * radius * (1 - Math.cos(phi)),
      y: radius * Math.sin(phi),
      vx: turnSign * v * Math.sin(phi),
      vy: v * Math.cos(phi),
      speed: v,
      phi: phi % (2 * Math.PI),
      turns: phi / (2 * Math.PI),
      inField: true,
      finished: false,
      phaseLabel: '匀强磁场匀速圆周回旋中',
      metrics: m,
    };
  }

  if (params.fieldMode === 'spectrometer') {
    if (t <= tHalf) {
      const phi = omega * t;
      return {
        t,
        x: turnSign * radius * (1 - Math.cos(phi)),
        y: radius * Math.sin(phi),
        vx: turnSign * v * Math.sin(phi),
        vy: v * Math.cos(phi),
        speed: v,
        phi,
        turns: phi / (2 * Math.PI),
        inField: true,
        finished: false,
        phaseLabel: '质谱仪偏转半圆飞行中',
        metrics: m,
      };
    }
    return {
      t: tHalf,
      x: m.filmHitX,
      y: 0,
      vx: 0,
      vy: -v,
      speed: v,
      phi: Math.PI,
      turns: 0.5,
      inField: false,
      finished: true,
      phaseLabel: '已击中照相底片（2R）',
      metrics: m,
    };
  }

  // 有界磁场模式：0 <= y <= d
  if (t <= timeInBoundedField) {
    const phi = omega * t;
    return {
      t,
      x: turnSign * radius * (1 - Math.cos(phi)),
      y: radius * Math.sin(phi),
      vx: turnSign * v * Math.sin(phi),
      vy: v * Math.cos(phi),
      speed: v,
      phi,
      turns: phi / (2 * Math.PI),
      inField: true,
      finished: false,
      phaseLabel: '有界磁场内偏转中',
      metrics: m,
    };
  }

  const dtOut = t - timeInBoundedField;
  const x = m.exitX + m.exitVx * dtOut;
  const y = m.exitY + m.exitVy * dtOut;
  const maxEscapeDist = Math.max(0.18, radius * 1.15);
  const distOut = Math.hypot(x - m.exitX, y - m.exitY);

  return {
    t,
    x,
    y,
    vx: m.exitVx,
    vy: m.exitVy,
    speed: v,
    phi: m.deflectionAngleRad,
    turns: m.deflectionAngleRad / (2 * Math.PI),
    inField: false,
    finished: distOut >= maxEscapeDist,
    phaseLabel: m.exitsFarBoundary ? '已穿出上边界（匀速直线飞离）' : '已由下边界回旋射出（180°）',
    metrics: m,
  };
}

/**
 * 采样理论轨道点列（磁场内圆弧 + 若有界模式飞出后的直线段）
 */
export function sampleTrajectory(rawParams, arcSteps = 96) {
  const m = computeCyclotronMetrics(rawParams);
  const count = Math.max(8, Math.floor(arcSteps));
  const { params, radius, turnSign } = m;

  let maxPhi = 2 * Math.PI;
  if (params.fieldMode === 'spectrometer') {
    maxPhi = Math.PI;
  } else if (params.fieldMode === 'bounded') {
    maxPhi = m.deflectionAngleRad;
  }

  const arcPoints = [];
  for (let i = 0; i <= count; i += 1) {
    const phi = (maxPhi * i) / count;
    arcPoints.push({
      x: turnSign * radius * (1 - Math.cos(phi)),
      y: radius * Math.sin(phi),
      phi,
    });
  }

  const exitRayPoints = [];
  if (params.fieldMode === 'bounded') {
    const tailLen = Math.max(0.12, radius * 0.85);
    const ux = m.exitVx / m.v;
    const uy = m.exitVy / m.v;
    exitRayPoints.push(
      { x: m.exitX, y: m.exitY },
      { x: m.exitX + ux * tailLen, y: m.exitY + uy * tailLen },
    );
  }

  return { metrics: m, arcPoints, exitRayPoints };
}

/**
 * 生成质谱仪多同位素对照落点与半圆弧（共享当前 v, B, qSign, bDir）
 */
export function sampleIsotopeComparison(rawParams, arcSteps = 48) {
  const base = normalizeParams(rawParams);
  return Object.values(PARTICLE_PRESETS).map((preset) => {
    const subParams = {
      ...base,
      species: preset.key,
      qOverM_1e7: preset.qOverM_1e7,
      fieldMode: 'spectrometer',
    };
    const { metrics, arcPoints } = sampleTrajectory(subParams, arcSteps);
    return {
      preset,
      metrics,
      arcPoints,
    };
  });
}

/**
 * 生成 R - v 线性曲线采样点（验证 R = mv/qB 正比于 v，且 T 与 v 无关）
 */
export function sampleRadiusVsVelocity(rawParams, vMin = 0.5, vMax = 5.0, count = 40) {
  const base = normalizeParams(rawParams);
  const vs = linspace(vMin, vMax, Math.max(2, count));
  return vs.map((v_1e6) => {
    const m = computeCyclotronMetrics({ ...base, v_1e6 });
    return { x: v_1e6, y: m.radius, T: m.period };
  });
}

/**
 * 生成 T - B 反比曲线采样点（纵轴单位：10^-7 s，验证 T = 2πm/qB）
 */
export function samplePeriodVsB(rawParams, bMin = 0.05, bMax = 0.50, count = 45) {
  const base = normalizeParams(rawParams);
  const bs = linspace(bMin, bMax, Math.max(2, count));
  return bs.map((B) => {
    const m = computeCyclotronMetrics({ ...base, B });
    return { x: B, y: m.period * 1e7 };
  });
}

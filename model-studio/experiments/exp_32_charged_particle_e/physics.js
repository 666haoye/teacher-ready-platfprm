/**
 * 带电粒子在匀强电场中的偏转 — 纯物理计算内核（无 DOM 依赖）
 *
 * 模型约定：
 *   1. 加速区：粒子在加速电压 U1 下由静止加速，获得初速度 v0 = sqrt(2 * |q| * U1 / m)。
 *   2. 偏转区：两平行极板板长 L、板距 d，板间电压 U2（定义上极板相对下极板电势差为 U2）。
 *      极板间为理想匀强电场 E = U2 / d（方向竖直向下，U2 > 0 时），忽略边缘效应、重力及相对论效应。
 *   3. 坐标与符号约定：
 *      - x 轴沿水平初速度方向，x = 0 为偏转极板左端入口，x = L 为出口，x = L + Lscreen 为荧光屏位置。
 *      - y 轴竖直向上为正，中心轴线为 y = 0，上极板位置 y = +d/2，下极板位置 y = -d/2。
 *      - 对于电子（q = -e < 0），U2 > 0 时受向上电场力，向 +y 偏转：y = +U2 * L^2 / (4 * U1 * d)。
 *      - 对于正电荷（如质子），U2 > 0 时向 -y 偏转，但偏转位移大小 |y| 同样满足 |U2| * L^2 / (4 * U1 * d)。
 */
import { clamp } from '../../shared/math.js';

export const ELEMENTARY_CHARGE = 1.602176634e-19; // C
export const ELECTRON_MASS = 9.1093837015e-31; // kg
export const PROTON_MASS = 1.67262192369e-27; // kg

export const PARTICLE_SPECIES = {
  electron: {
    id: 'electron',
    label: '电子 (e⁻)',
    chargeSign: -1,
    absQ: ELEMENTARY_CHARGE,
    mass: ELECTRON_MASS,
  },
  heavy_anion: {
    id: 'heavy_anion',
    label: '负离子 (X⁻)',
    chargeSign: -1,
    absQ: ELEMENTARY_CHARGE,
    mass: ELECTRON_MASS * 25,
  },
  proton: {
    id: 'proton',
    label: '质子 (p⁺)',
    chargeSign: 1,
    absQ: ELEMENTARY_CHARGE,
    mass: PROTON_MASS,
  },
};

export const DEFAULT_PARAMS = {
  U1: 1000,       // 加速电压 (V)
  U2: 60,         // 偏转电压 (V)，U2 > 0 表示上板电势高于下板
  L: 0.1,         // 偏转极板长度 (m)
  d: 0.02,        // 偏转极板间距 (m)
  Lscreen: 0.15,  // 极板右端到荧光屏距离 (m)
  species: 'electron',
};

export function normalizeParams(raw = {}) {
  const speciesKey = PARTICLE_SPECIES[raw.species] ? raw.species : 'electron';
  return {
    U1: clamp(Number(raw.U1 ?? DEFAULT_PARAMS.U1), 100, 5000),
    U2: clamp(Number(raw.U2 ?? DEFAULT_PARAMS.U2), -500, 500),
    L: clamp(Number(raw.L ?? DEFAULT_PARAMS.L), 0.02, 0.25),
    d: clamp(Number(raw.d ?? DEFAULT_PARAMS.d), 0.005, 0.06),
    Lscreen: clamp(Number(raw.Lscreen ?? DEFAULT_PARAMS.Lscreen), 0.02, 0.35),
    species: speciesKey,
  };
}

/**
 * 解析计算带电粒子在加速区、偏转区与荧光屏全过程中的物理量
 */
export function evaluateDeflection(rawParams = {}) {
  const p = normalizeParams(rawParams);
  const spec = PARTICLE_SPECIES[p.species];
  const qSigned = spec.chargeSign * spec.absQ;
  const absQm = spec.absQ / spec.mass; // |q|/m (C/kg)

  // 1. 加速后初速度 v0 = sqrt(2 * |q| * U1 / m)
  const v0 = Math.sqrt(2 * absQm * p.U1);

  // 2. 极板内匀强电场与竖直加速度 ay = (-q / m) * (U2 / d)
  // 当粒子为电子 (chargeSign = -1) 且 U2 > 0 时，ay > 0（向上偏转）
  const electricField = p.U2 / p.d; // V/m（向下为正）
  const ay = -(qSigned / spec.mass) * electricField;

  // 3. 理想无遮挡穿过偏转板所需时间与理想偏转位移
  const tPlateIdeal = p.L / v0;
  const yIdeal = 0.5 * ay * tPlateIdeal * tPlateIdeal; // 等价于 (-chargeSign) * U2 * L^2 / (4 * U1 * d)
  const halfD = p.d / 2;

  // 4. 碰板判定：|yIdeal| >= d/2 即判定击中极板
  const absYIdeal = Math.abs(yIdeal);
  const hitPlate = absYIdeal >= halfD - 1e-12;
  const hitDirection = yIdeal > 0 ? 'upper' : yIdeal < 0 ? 'lower' : 'none';

  let xExit = p.L;
  let yExit = yIdeal;
  let tInPlate = tPlateIdeal;
  let vyExit = ay * tPlateIdeal;
  let tanTheta = v0 > 0 ? vyExit / v0 : 0;
  let thetaRad = Math.atan(tanTheta);
  let thetaDeg = (thetaRad * 180) / Math.PI;

  if (hitPlate && absYIdeal > 0) {
    // 解 0.5 * |ay| * t_hit^2 = d/2 -> t_hit = sqrt(d / |ay|)
    tInPlate = Math.sqrt(p.d / Math.abs(ay));
    xExit = Math.min(p.L, v0 * tInPlate);
    yExit = Math.sign(yIdeal) * halfD;
    vyExit = ay * tInPlate;
    tanTheta = v0 > 0 ? vyExit / v0 : 0;
    thetaRad = Math.atan(tanTheta);
    thetaDeg = (thetaRad * 180) / Math.PI;
  }

  // 5. 速度反向延长线交轴位置（仅未碰板且 U2 != 0 时有几何交点，恒为 L / 2）
  const hasTangentIntercept = !hitPlate && Math.abs(tanTheta) > 1e-12;
  const tangentXIntercept = hasTangentIntercept ? p.L - yExit / tanTheta : null;

  // 6. 漂移区与荧光屏落点
  const tDrift = hitPlate ? 0 : p.Lscreen / v0;
  const yScreen = hitPlate ? null : yExit + p.Lscreen * tanTheta;
  const vExit = Math.hypot(v0, vyExit);

  // 7. 加速区虚拟几何长度（用于 3D 与 2D 一致展示电子枪加速段）
  const Lacc = 0.04;
  const tAcc = (2 * Lacc) / v0;
  const tTotal = tAcc + tInPlate + tDrift;

  return {
    params: p,
    species: spec,
    absQm,
    v0,
    electricField,
    ay,
    tAcc,
    tPlateIdeal,
    tInPlate,
    tDrift,
    tTotal,
    Lacc,
    halfD,
    yIdeal,
    xExit,
    yExit,
    vyExit,
    vExit,
    tanTheta,
    thetaRad,
    thetaDeg,
    hitPlate,
    hitDirection,
    hasTangentIntercept,
    tangentXIntercept,
    yScreen,
  };
}

/**
 * 给定物理仿真总时间 t (0 <= t <= tTotal)，计算粒子当前瞬时坐标与速度
 */
export function evaluateParticleAtTime(evalResult, t) {
  const { params, v0, ay, Lacc, tAcc, tInPlate, tDrift, tTotal, xExit, yExit, vyExit, hitPlate } = evalResult;
  const tau = clamp(Number(t) || 0, 0, tTotal);

  if (tau <= tAcc) {
    // 加速区 [-Lacc, 0] 匀加速运动
    const aAcc = tAcc > 0 ? (2 * Lacc) / (tAcc * tAcc) : 0;
    const s = 0.5 * aAcc * tau * tau;
    return {
      phase: 'accelerate',
      x: -Lacc + s,
      y: 0,
      vx: aAcc * tau,
      vy: 0,
      finished: false,
    };
  }

  const tPlate = tau - tAcc;
  if (tPlate <= tInPlate) {
    // 偏转区 [0, xExit] 类平抛运动
    const x = Math.min(xExit, v0 * tPlate);
    const yRaw = 0.5 * ay * tPlate * tPlate;
    const halfD = params.d / 2;
    const y = clamp(yRaw, -halfD, halfD);
    return {
      phase: 'deflect',
      x,
      y,
      vx: v0,
      vy: ay * tPlate,
      finished: hitPlate && tPlate >= tInPlate - 1e-18,
    };
  }

  if (hitPlate) {
    return {
      phase: 'hit',
      x: xExit,
      y: yExit,
      vx: 0,
      vy: 0,
      finished: true,
    };
  }

  // 漂移区 [L, L + Lscreen] 匀速直线运动
  const tAfter = Math.min(tDrift, tPlate - tInPlate);
  const x = params.L + v0 * tAfter;
  const y = yExit + vyExit * tAfter;
  return {
    phase: tAfter >= tDrift - 1e-18 ? 'screen' : 'drift',
    x,
    y,
    vx: v0,
    vy: vyExit,
    finished: tAfter >= tDrift - 1e-18,
  };
}

/**
 * 采样完整轨迹点（供 3D 发光轨迹线与 2D 几何抛物线/直线渲染）
 */
export function sampleTrajectory(evalResult, plateSteps = 48) {
  const { params, v0, ay, Lacc, xExit, yExit, tanTheta, hitPlate, yScreen } = evalResult;
  const accPoints = [
    { x: -Lacc, y: 0 },
    { x: 0, y: 0 },
  ];

  const platePoints = [];
  const steps = Math.max(8, plateSteps);
  for (let i = 0; i <= steps; i += 1) {
    const x = (xExit * i) / steps;
    const t = v0 > 0 ? x / v0 : 0;
    const y = 0.5 * ay * t * t;
    platePoints.push({ x, y });
  }

  const driftPoints = hitPlate
    ? []
    : [
        { x: params.L, y: yExit },
        { x: params.L + params.Lscreen, y: yScreen },
      ];

  // 反向延长线（从极板出口 (L, yExit) 沿切线反推至 (L/2, 0)）
  const extensionPoints = !hitPlate && Math.abs(tanTheta) > 1e-12
    ? [
        { x: params.L * 0.5, y: 0 },
        { x: params.L, y: yExit },
      ]
    : [];

  return {
    accPoints,
    platePoints,
    driftPoints,
    extensionPoints,
  };
}

/**
 * 采样参数关系曲线（供 2D 面板使用 renderSciPlot 验证教材比例规律）
 * mode: 'u2' (y 随 U2 线性变化) | 'u1' (y 随 U1 反比变化)
 */
export function sampleRelationCurve(rawParams = {}, mode = 'u2', steps = 80) {
  const base = normalizeParams(rawParams);
  const points = [];
  if (mode === 'u1') {
    const u1Min = 200;
    const u1Max = 2500;
    for (let i = 0; i <= steps; i += 1) {
      const U1 = u1Min + ((u1Max - u1Min) * i) / steps;
      const res = evaluateDeflection({ ...base, U1 });
      points.push({ x: U1, y: res.yIdeal * 1000 }); // 转为 mm 方便科学作图读数
    }
    return {
      xDomain: [u1Min, u1Max],
      points,
    };
  }

  // 默认 'u2'
  const u2Min = -250;
  const u2Max = 250;
  for (let i = 0; i <= steps; i += 1) {
    const U2 = u2Min + ((u2Max - u2Min) * i) / steps;
    const res = evaluateDeflection({ ...base, U2 });
    points.push({ x: U2, y: res.yIdeal * 1000 }); // mm
  }
  return {
    xDomain: [u2Min, u2Max],
    points,
  };
}

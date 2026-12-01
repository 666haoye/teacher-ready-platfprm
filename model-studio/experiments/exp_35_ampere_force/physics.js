/**
 * 探究影响通电导线受力的因素 — 纯物理计算内核（无 DOM 依赖）
 *
 * 物理公式与方向约定（右手系：+x 向右，+y 向上，+z 指向观察者）：
 *   1. 安培力大小：F = B * I * L * sin(θ)
 *      - B：磁感应强度 (T)
 *      - I：导体棒电流大小 (A)
 *      - L：处在匀强磁场中的有效导线长度 (m)
 *      - θ：电流方向与磁场方向的夹角 (°，0°~90°)
 *   2. 左手定则方向符号：
 *      - 磁极 'NS'（上N下S，B 向下 -y）记 polaritySign = +1；'SN'（上S下N，B 向上 +y）记 polaritySign = -1
 *      - 电流方向 'forward'（沿 +z）记 currentSign = +1；'reverse'（沿 -z）记 currentSign = -1
 *      - 电流方向与磁场方向叉乘决定水平方向符号：directionSign = polaritySign * currentSign
 *        （+1 表示沿 +x 向右偏摆，-1 表示沿 -x 向左偏摆）
 *   3. 静态平衡：
 *      - 悬线拉力 T * cos(α) = m * g
 *      - 悬线拉力 T * sin(α) = F
 *      - tan(α) = F / (m * g)，α = arctan(F / (m * g))
 *      - T = sqrt((m * g)^2 + F^2)
 */
import { clamp, linearRegression } from '../../shared/math.js';

export const GRAVITY = 9.8; // m/s²

export const DEFAULT_PARAMS = {
  B: 0.4,            // 磁感应强度 (T)
  I: 2.5,            // 电流大小 (A)
  L: 0.1,            // 磁场中有效导线长度 (m)
  thetaDeg: 90,      // 电流与磁场夹角 (°)
  mass: 0.02,        // 导体棒质量 (kg)
  magnetCount: 2,    // 接入蹄形磁铁数量 (1 | 2 | 3)
  currentDir: 1,     // 1: 正向(+z), -1: 反向(-z)
  magnetPolarity: 1, // 1: 上N下S(-y), -1: 上S下N(+y)
  powerOn: true,     // 开关是否闭合通电
};

/** 规范化并限幅输入参数，防止 NaN 或越界 */
export function sanitizeParams(raw = {}) {
  const B = clamp(Number(raw.B ?? DEFAULT_PARAMS.B), 0, 1.2);
  const I = clamp(Number(raw.I ?? DEFAULT_PARAMS.I), 0, 6.0);
  const L = clamp(Number(raw.L ?? DEFAULT_PARAMS.L), 0.02, 0.3);
  const thetaDeg = clamp(Number(raw.thetaDeg ?? DEFAULT_PARAMS.thetaDeg), 0, 90);
  const mass = clamp(Number(raw.mass ?? DEFAULT_PARAMS.mass), 0.005, 0.2);
  const magnetCount = Math.round(clamp(Number(raw.magnetCount ?? DEFAULT_PARAMS.magnetCount), 1, 3));
  const currentDir = Number(raw.currentDir) < 0 ? -1 : 1;
  const magnetPolarity = Number(raw.magnetPolarity) < 0 ? -1 : 1;
  const powerOn = raw.powerOn === undefined ? true : Boolean(raw.powerOn);

  return { B, I, L, thetaDeg, mass, magnetCount, currentDir, magnetPolarity, powerOn };
}

/** 计算给定参数下的安培力与静态平衡角 */
export function evaluateAmpereEquilibrium(rawParams = {}) {
  const p = sanitizeParams(rawParams);
  const effectiveI = p.powerOn ? p.I : 0;
  const thetaRad = (p.thetaDeg * Math.PI) / 180;
  const sinTheta = Math.sin(thetaRad);

  const forceMag = p.B * effectiveI * p.L * sinTheta;
  const weight = p.mass * GRAVITY;
  const tanAlpha = weight > 0 ? forceMag / weight : 0;
  const alphaRad = Math.atan(tanAlpha);
  const alphaDeg = (alphaRad * 180) / Math.PI;

  const directionSign = forceMag === 0 ? 0 : p.currentDir * p.magnetPolarity;
  const signedForce = directionSign * forceMag;
  const signedAlphaRad = directionSign * alphaRad;
  const signedAlphaDeg = directionSign * alphaDeg;
  const tension = Math.hypot(weight, forceMag);

  // 由 F / (I * L * sinθ) 反推磁感应强度（仅当分母有效时有定义）
  const denom = effectiveI * p.L * sinTheta;
  const inferredB = denom > 1e-6 ? forceMag / denom : p.B;

  return {
    ...p,
    effectiveI,
    sinTheta,
    forceMag,
    signedForce,
    weight,
    tanAlpha,
    alphaRad,
    alphaDeg,
    signedAlphaRad,
    signedAlphaDeg,
    tension,
    directionSign,
    inferredB,
  };
}

/**
 * 在阻尼单摆演化中推进一帧，使 3D 导体棒平滑过渡到静态平衡角
 * θ'' = -ω0² (θ - θ_eq) - 2 ζ ω0 θ'
 */
export function stepPendulumState(pendulum, targetAngleRad, dt) {
  const safeDt = clamp(Number(dt) || 0, 0, 0.05);
  const target = Number.isFinite(targetAngleRad) ? targetAngleRad : 0;
  let angle = Number.isFinite(pendulum?.angle) ? pendulum.angle : target;
  let omega = Number.isFinite(pendulum?.omega) ? pendulum.omega : 0;

  if (safeDt === 0) return { angle, omega };

  const omega0 = 9.5;
  const zeta = 0.72;
  const subSteps = 2;
  const h = safeDt / subSteps;
  for (let s = 0; s < subSteps; s += 1) {
    const alphaAcc = -omega0 * omega0 * (angle - target) - 2 * zeta * omega0 * omega;
    omega += alphaAcc * h;
    angle += omega * h;
  }
  angle = clamp(angle, -Math.PI * 0.44, Math.PI * 0.44);
  return { angle, omega };
}

/**
 * 按控制变量法生成理论曲线及最小二乘拟合验证（供 2D 定量视图使用）
 * @param {object} rawParams 当前基础参数
 * @param {'I'|'L'|'sinTheta'} variable 探究自变量
 * @param {Array<object>} recordedSamples 用户或系统采集的测量点快照
 */
export function buildControlVariableAnalysis(rawParams = {}, variable = 'I', recordedSamples = []) {
  const p = sanitizeParams(rawParams);
  const activeI = p.powerOn ? p.I : 0;
  const sinT = Math.sin((p.thetaDeg * Math.PI) / 180);

  let xMax = 5.0;
  let xLabel = '电流 I (A)';
  let theoreticalSlope = p.B * p.L * sinT;
  let currentX = activeI;

  if (variable === 'L') {
    xMax = 0.25;
    xLabel = '有效长度 L (m)';
    theoreticalSlope = p.B * activeI * sinT;
    currentX = p.L;
  } else if (variable === 'sinTheta') {
    xMax = 1.0;
    xLabel = '夹角正弦 sinθ';
    theoreticalSlope = p.B * activeI * p.L;
    currentX = sinT;
  }

  const currentForce = p.B * activeI * p.L * sinT;

  const theoryPoints = [
    { x: 0, y: 0 },
    { x: xMax, y: theoreticalSlope * xMax },
  ];

  // 提取匹配当前控制变量的采集散点；若用户未采集则生成 5 组控制变量演示采样点
  let scatterPoints = [];
  if (Array.isArray(recordedSamples) && recordedSamples.length > 0) {
    scatterPoints = recordedSamples
      .map((item) => {
        const eq = evaluateAmpereEquilibrium(item);
        const xVal = variable === 'L' ? eq.L : variable === 'sinTheta' ? eq.sinTheta : eq.effectiveI;
        return { x: xVal, y: eq.forceMag };
      })
      .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }

  if (scatterPoints.length === 0) {
    const fractions = [0.2, 0.4, 0.6, 0.8, 1.0];
    scatterPoints = fractions.map((f) => {
      const x = xMax * f;
      return { x, y: theoreticalSlope * x };
    });
  }

  const reg = linearRegression(scatterPoints);
  const fitPoints = reg.valid
    ? [
        { x: 0, y: reg.intercept },
        { x: xMax, y: reg.slope * xMax + reg.intercept },
      ]
    : [];

  // 反推物理斜率含义
  let derivedText = '—';
  if (reg.valid) {
    if (variable === 'I') {
      const denom = p.L * sinT;
      const bEst = denom > 1e-6 ? reg.slope / denom : NaN;
      derivedText = Number.isFinite(bEst) ? `由斜率 k=BLsinθ 反推 B = ${bEst.toFixed(3)} T` : 'θ=0° 时斜率为 0';
    } else if (variable === 'L') {
      const denom = activeI * sinT;
      const bEst = denom > 1e-6 ? reg.slope / denom : NaN;
      derivedText = Number.isFinite(bEst) ? `由斜率 k=BIsinθ 反推 B = ${bEst.toFixed(3)} T` : 'I=0 或 θ=0° 时斜率为 0';
    } else {
      const denom = activeI * p.L;
      const bEst = denom > 1e-6 ? reg.slope / denom : NaN;
      derivedText = Number.isFinite(bEst) ? `由斜率 k=BIL 反推 B = ${bEst.toFixed(3)} T` : 'I=0 时斜率为 0';
    }
  }

  return {
    variable,
    xMax,
    xLabel,
    theoreticalSlope,
    currentX,
    currentForce,
    theoryPoints,
    scatterPoints,
    fitPoints,
    regression: reg,
    derivedText,
  };
}

/** 生成平衡角 tan(α) = F / (m*g) 随安培力变化的理论曲线 */
export function sampleEquilibriumCurve(mass = DEFAULT_PARAMS.mass, fMax = 0.25, steps = 60) {
  const safeMass = clamp(Number(mass) || DEFAULT_PARAMS.mass, 0.005, 0.2);
  const weight = safeMass * GRAVITY;
  const count = Math.max(2, steps);
  const points = [];
  for (let k = 0; k <= count; k += 1) {
    const f = (fMax * k) / count;
    const alphaDeg = (Math.atan(f / weight) * 180) / Math.PI;
    points.push({ x: f, y: alphaDeg });
  }
  return points;
}

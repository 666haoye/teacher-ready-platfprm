/**
 * 双星系统与拉格朗日点（必修二 7.4，物理内核为纯函数）
 *
 * 两星只受彼此引力，绕公共质心做同角速度匀速圆周运动：
 *   G·m₁m₂/L² = m₁ω²r₁ = m₂ω²r₂，r₁+r₂=L
 *   ⇒ r₁ = L·m₂/(m₁+m₂)，r₂ = L·m₁/(m₁+m₂)，r₁/r₂ = m₂/m₁
 *   ω = √(G·M/L³)，T = 2π√(L³/(G·M))，M = m₁+m₂
 * 注意：向心力由两星之间的引力提供，不能套「单中心行星」的 GM/r² 公式。
 *
 * 拉格朗日点（圆形限制性三体，旋转坐标系）：
 *   取质心为原点、A 在 x=−r₁、B 在 x=+r₂。x 轴上质点受力平衡条件
 *     f(x) = −G·m₁(x+r₁)/|x+r₁|³ − G·m₂(x−r₂)/|x−r₂|³ + ω²x = 0
 *   三个实根由左到右依次为 L3、L1、L2，本模块用区间扫描 + 二分求根，
 *   并对奇点做跳过处理；求根失败时退化为定性近似位置。
 *   L4/L5 与两星构成等边三角形：
 *     x = (r₂−r₁)/2，y = ±(√3/2)·L
 *
 * 采用归一化单位（质量、间距、G 均为相对量），不是真实天体尺度。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 双星基本量 */
export function binaryElements({ massA, massB, separation, gravity }) {
  const mA = Math.max(1e-6, massA);
  const mB = Math.max(1e-6, massB);
  const L = Math.max(0.1, separation);
  const G = Math.max(1e-6, gravity);
  const M = mA + mB;
  const omega = Math.sqrt((G * M) / (L * L * L));
  const period = (2 * Math.PI) / Math.max(omega, 1e-6);
  const r1 = (L * mB) / M;
  const r2 = (L * mA) / M;
  return { mA, mB, L, G, M, omega, period, r1, r2, vA: omega * r1, vB: omega * r2 };
}

/** 旋转系 x 轴上的有效力（引力 + 离心力），零点即共线拉格朗日点 */
export function effectiveForce(x, e) {
  const dxA = x + e.r1;
  const dxB = x - e.r2;
  const aA = Math.abs(dxA);
  const aB = Math.abs(dxB);
  if (aA < 1e-6 || aB < 1e-6) return NaN;
  return -e.G * e.mA * dxA / (aA ** 3) - e.G * e.mB * dxB / (aB ** 3) + e.omega ** 2 * x;
}

/** 扫描 + 二分求三个共线平衡点 */
export function collinearPoints(e) {
  const { L, r1, r2 } = e;
  const roots = [];
  const xMin = -2.6 * L;
  const xMax = 2.6 * L;
  const steps = 480;
  const step = (xMax - xMin) / steps;
  const guard = 0.02 * L;
  let prevX = xMin;
  let prevF = effectiveForce(xMin, e);
  for (let i = 1; i <= steps; i++) {
    const x = xMin + i * step;
    const f = effectiveForce(x, e);
    const nearSingularity = Math.min(
      Math.abs(prevX + r1), Math.abs(prevX - r2), Math.abs(x + r1), Math.abs(x - r2),
    ) < guard;
    if (Number.isFinite(prevF) && Number.isFinite(f) && !nearSingularity && prevF * f < 0) {
      let lo = prevX;
      let hi = x;
      let flo = prevF;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        const fm = effectiveForce(mid, e);
        if (!Number.isFinite(fm)) break;
        if (flo * fm <= 0) hi = mid;
        else { lo = mid; flo = fm; }
      }
      const root = (lo + hi) / 2;
      if (Number.isFinite(root) && (roots.length === 0 || Math.abs(root - roots[roots.length - 1]) > 0.01 * L)) {
        roots.push(root);
      }
    }
    prevX = x;
    prevF = f;
  }
  if (roots.length >= 3) return { l3x: roots[0], l1x: roots[1], l2x: roots[2] };
  // 兜底：定性近似（等质量时 L1 在质心、L2/L3 约在 ±1.2L）
  return {
    l3x: -r1 - 0.7 * L,
    l1x: (r2 - r1) / 2,
    l2x: r2 + 0.7 * L,
  };
}

/** 全部拉格朗日点（旋转系坐标） */
export function lagrangePoints(parameters) {
  const e = binaryElements(parameters);
  const collinear = collinearPoints(e);
  return {
    ...collinear,
    l4x: (e.r2 - e.r1) / 2,
    l4y: (Math.sqrt(3) / 2) * e.L,
    ...e,
  };
}

/** 时刻 t 的两星位置（φ 从初始连线起算，取模 2π 避免无限增长） */
export function positionsAt(t, parameters) {
  const e = binaryElements(parameters);
  const phi = (e.omega * Math.max(0, t)) % (2 * Math.PI);
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  return {
    phi,
    xA: -e.r1 * cos,
    yA: -e.r1 * sin,
    xB: e.r2 * cos,
    yB: e.r2 * sin,
    ...e,
  };
}

/** 频闪采样用：把角度限制在 [0, 2π) */
export function wrapAngle(phi) {
  const twoPi = 2 * Math.PI;
  return clamp(((phi % twoPi) + twoPi) % twoPi, 0, twoPi);
}

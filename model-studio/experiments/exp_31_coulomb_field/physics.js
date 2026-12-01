/**
 * 点电荷电场线与等势面 — 纯物理计算内核（无 DOM 依赖，Node 单测与浏览器共用）
 *
 * 单位约定（SI 与教学微库仑清晰换算）：
 *   距离 x, y, z, d : 米 (m)
 *   电荷量 q1Uc, q2Uc : 微库仑 (μC) -> q = qUc * 1e-6 (C)
 *   库仑常量 k        : 8.9875517923e9 N·m²/C²（1 / (4πε₀)）
 *   电场强度 E        : 牛/库 (N/C)，展示时也可换算为 kN/C
 *   电势 φ            : 伏特 (V)，取无穷远处 φ = 0，展示时也可换算为 kV
 */
import { clamp } from '../../shared/math.js';

export const COULOMB_K = 8.9875517923e9; // N·m²/C²
export const MICRO_C = 1e-6;
export const SINGULARITY_RADIUS = 0.06; // m，防止 r -> 0 出现 Infinity/NaN

export const DEFAULT_PARAMS = {
  preset: 'dipole', // 'dipole' | 'same' | 'single'
  q1Uc: 2.0,
  q2Uc: -2.0,
  distanceM: 2.0,
  probeX: 0.0,
  probeY: 0.0,
};

export const PRESET_CONFIGS = {
  dipole: { label: '等量异种电荷', q1Uc: 2.0, q2Uc: -2.0, distanceM: 2.0 },
  same: { label: '等量同种电荷', q1Uc: 2.0, q2Uc: 2.0, distanceM: 2.0 },
  single: { label: '单个点电荷', q1Uc: 2.0, q2Uc: 0.0, distanceM: 2.0 },
};

/**
 * 规范化实验参数并生成三维空间点电荷列表
 * @param {{preset?: string, q1Uc?: number, q2Uc?: number, distanceM?: number}} params
 */
export function buildCharges(params = {}) {
  const preset = ['dipole', 'same', 'single'].includes(params.preset) ? params.preset : 'dipole';
  const q1Uc = clamp(Number.isFinite(Number(params.q1Uc)) ? Number(params.q1Uc) : 2.0, -5, 5);
  const q2Uc = preset === 'single'
    ? 0
    : clamp(Number.isFinite(Number(params.q2Uc)) ? Number(params.q2Uc) : -2.0, -5, 5);
  const distanceM = clamp(Number.isFinite(Number(params.distanceM)) ? Number(params.distanceM) : 2.0, 0.8, 3.6);

  if (preset === 'single') {
    return [{ id: 'q1', label: 'q₁', qUc: q1Uc, qC: q1Uc * MICRO_C, x: 0, y: 0, z: 0 }];
  }

  const halfD = distanceM * 0.5;
  return [
    { id: 'q1', label: 'q₁', qUc: q1Uc, qC: q1Uc * MICRO_C, x: -halfD, y: 0, z: 0 },
    { id: 'q2', label: 'q₂', qUc: q2Uc, qC: q2Uc * MICRO_C, x: halfD, y: 0, z: 0 },
  ];
}

/**
 * 计算点电荷组在空间点 (x, y, z) 处的合场强矢量与总电势
 * 当距离任一点电荷 >= SINGULARITY_RADIUS 时严格使用精确库仑公式，零近似误差；
 * 当落入电荷内部极小奇点半径内时采用半径下限钳位并标记 nearCharge，确保绝无 NaN/Infinity。
 */
export function evaluateFieldAt(charges, x, y, z = 0) {
  const px = Number.isFinite(Number(x)) ? Number(x) : 0;
  const py = Number.isFinite(Number(y)) ? Number(y) : 0;
  const pz = Number.isFinite(Number(z)) ? Number(z) : 0;

  let ex = 0;
  let ey = 0;
  let ez = 0;
  let phi = 0;
  let nearCharge = false;

  for (const c of charges ?? []) {
    if (!c || !Number.isFinite(c.qC) || c.qC === 0) continue;
    const dx = px - c.x;
    const dy = py - c.y;
    const dz = pz - (c.z ?? 0);
    const r = Math.hypot(dx, dy, dz);
    if (r < SINGULARITY_RADIUS) {
      nearCharge = true;
    }
    const rSafe = Math.max(r, SINGULARITY_RADIUS);
    const invR = 1 / rSafe;
    const invR3 = invR * invR * invR;
    const kq = COULOMB_K * c.qC;

    ex += kq * dx * invR3;
    ey += kq * dy * invR3;
    ez += kq * dz * invR3;
    phi += kq * invR;
  }

  const eMag = Math.hypot(ex, ey, ez);
  const angleRad = eMag > 1e-12 ? Math.atan2(ey, ex) : 0;

  return {
    x: px,
    y: py,
    z: pz,
    ex: Number.isFinite(ex) ? ex : 0,
    ey: Number.isFinite(ey) ? ey : 0,
    ez: Number.isFinite(ez) ? ez : 0,
    eMag: Number.isFinite(eMag) ? eMag : 0,
    phi: Number.isFinite(phi) ? phi : 0,
    angleRad,
    nearCharge,
  };
}

/**
 * 归一化三维电场方向单位向量
 */
function normalizedFieldDir3D(charges, x, y, z, sign = 1) {
  const f = evaluateFieldAt(charges, x, y, z);
  if (f.eMag < 1e-3) return null;
  const inv = sign / f.eMag;
  return { vx: f.ex * inv, vy: f.ey * inv, vz: f.ez * inv, eMag: f.eMag };
}

/**
 * RK4（四阶龙格-库塔）追踪单条 3D 电场线（2D 截面即 z=0 子空间）
 * @param {Array} charges
 * @param {{x: number, y: number, z?: number}} start
 * @param {1|-1} direction +1 顺着电场方向，-1 逆着电场方向
 */
export function traceFieldLine3D(charges, start, direction = 1, options = {}) {
  const {
    step = 0.065,
    maxSteps = 220,
    absorbRadius = 0.14,
    bounds = { x: 4.2, y: 2.8, z: 2.8 },
  } = options;

  const points = [{ x: start.x, y: start.y, z: start.z ?? 0 }];
  let cx = start.x;
  let cy = start.y;
  let cz = start.z ?? 0;
  let endedAtChargeId = null;

  for (let i = 0; i < maxSteps; i += 1) {
    const k1 = normalizedFieldDir3D(charges, cx, cy, cz, direction);
    if (!k1) break;
    const k2 = normalizedFieldDir3D(
      charges,
      cx + 0.5 * step * k1.vx,
      cy + 0.5 * step * k1.vy,
      cz + 0.5 * step * k1.vz,
      direction,
    );
    if (!k2) break;
    const k3 = normalizedFieldDir3D(
      charges,
      cx + 0.5 * step * k2.vx,
      cy + 0.5 * step * k2.vy,
      cz + 0.5 * step * k2.vz,
      direction,
    );
    if (!k3) break;
    const k4 = normalizedFieldDir3D(
      charges,
      cx + step * k3.vx,
      cy + step * k3.vy,
      cz + step * k3.vz,
      direction,
    );
    if (!k4) break;

    const nx = cx + (step / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx);
    const ny = cy + (step / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy);
    const nz = cz + (step / 6) * (k1.vz + 2 * k2.vz + 2 * k3.vz + k4.vz);

    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) break;

    points.push({ x: nx, y: ny, z: nz });
    cx = nx;
    cy = ny;
    cz = nz;

    // 检查是否落入任一点电荷吸收半径（略过刚出发的前 2 步）
    if (i >= 2) {
      let hit = null;
      for (const c of charges) {
        if (Math.abs(c.qUc) < 1e-6) continue;
        const dist = Math.hypot(cx - c.x, cy - c.y, cz - (c.z ?? 0));
        if (dist < absorbRadius) {
          hit = c.id;
          break;
        }
      }
      if (hit) {
        endedAtChargeId = hit;
        break;
      }
    }

    if (Math.abs(cx) > bounds.x || Math.abs(cy) > bounds.y || Math.abs(cz) > bounds.z) {
      break;
    }
  }

  return { points, endedAtChargeId };
}

/**
 * 为 2D 截面 (z = 0) 生成对称、无重复的电场线集合（每条线均保证点序沿实际电场方向）
 */
export function generateFieldLines2D(charges, bounds = { x: 3.8, y: 2.4 }) {
  const active = (charges ?? []).filter((c) => Math.abs(c.qUc) >= 0.05);
  if (active.length === 0) return [];

  const lines = [];
  const seedR = 0.16;

  // 正电荷正向追踪
  const positives = active.filter((c) => c.qUc > 0);
  const negatives = active.filter((c) => c.qUc < 0);

  const countFor = (qUc) => {
    const raw = Math.round(12 * Math.sqrt(Math.abs(qUc) / 2.0));
    const even = raw % 2 === 0 ? raw : raw + 1;
    return clamp(even, 8, 18);
  };

  for (const c of positives) {
    const n = countFor(c.qUc);
    for (let k = 0; k < n; k += 1) {
      const ang = (2 * Math.PI * k) / n;
      const sx = c.x + seedR * Math.cos(ang);
      const sy = c.y + seedR * Math.sin(ang);
      const traced = traceFieldLine3D(charges, { x: sx, y: sy, z: 0 }, 1, {
        step: 0.06,
        maxSteps: 220,
        absorbRadius: 0.15,
        bounds: { x: bounds.x + 0.35, y: bounds.y + 0.35, z: 1 },
      });
      if (traced.points.length >= 3) {
        lines.push({ points: traced.points, closedToOpposite: Boolean(traced.endedAtChargeId) });
      }
    }
  }

  // 负电荷反向追踪：若反向回到了正电荷则说明已由正电荷发出并绘制过，仅保留发散到远场的外部线
  for (const c of negatives) {
    const n = countFor(c.qUc);
    for (let k = 0; k < n; k += 1) {
      const ang = (2 * Math.PI * k) / n;
      const sx = c.x + seedR * Math.cos(ang);
      const sy = c.y + seedR * Math.sin(ang);
      const traced = traceFieldLine3D(charges, { x: sx, y: sy, z: 0 }, -1, {
        step: 0.06,
        maxSteps: 220,
        absorbRadius: 0.15,
        bounds: { x: bounds.x + 0.35, y: bounds.y + 0.35, z: 1 },
      });
      const endedAtPos = traced.endedAtChargeId && positives.some((p) => p.id === traced.endedAtChargeId);
      if (!endedAtPos && traced.points.length >= 3) {
        // 反转为从无穷远指向负电荷的真实电场方向
        lines.push({ points: traced.points.slice().reverse(), closedToOpposite: false });
      }
    }
  }

  return lines;
}

/**
 * 为 3D 实验台生成立体空间电场线（在多个方位平面分布，水平+上下立体拱弧）
 */
export function generateFieldLines3D(charges, bounds = { x: 4.0, y: 2.4, z: 2.6 }) {
  const active = (charges ?? []).filter((c) => Math.abs(c.qUc) >= 0.05);
  if (active.length === 0) return [];

  const lines = [];
  const seedR = 0.18;
  const positives = active.filter((c) => c.qUc > 0);
  const negatives = active.filter((c) => c.qUc < 0);

  // 选取 4 个绕 x 轴旋转的半平面角度，形成立体感十足但不杂乱的 3D 场线束
  const ringPlanes = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75, Math.PI, -Math.PI * 0.75, -Math.PI * 0.5, -Math.PI * 0.25];
  const polarAngles = active.length === 1
    ? [0.35, 0.9, 1.45, 2.0, 2.55]
    : [0.32, 0.78, 1.25, 1.85, 2.45];

  const emitFromCharge = (c, dir, skipIfHitsPos) => {
    // 沿连线轴方向 1 条
    const axisAngles = active.length === 1 ? [0, Math.PI] : [dir > 0 ? 0 : Math.PI];
    for (const ax of axisAngles) {
      const traced = traceFieldLine3D(charges, { x: c.x + seedR * Math.cos(ax), y: 0, z: 0 }, dir, {
        step: 0.07,
        maxSteps: 160,
        absorbRadius: 0.18,
        bounds,
      });
      const hitsPos = skipIfHitsPos && traced.endedAtChargeId && positives.some((p) => p.id === traced.endedAtChargeId);
      if (!hitsPos && traced.points.length >= 3) {
        lines.push(dir > 0 ? traced.points : traced.points.slice().reverse());
      }
    }

    for (const theta of polarAngles) {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      for (const phi of ringPlanes) {
        const sx = c.x + seedR * cosT;
        const sy = seedR * sinT * Math.sin(phi);
        const sz = seedR * sinT * Math.cos(phi);
        // 避免穿透台面下方过多，限制最低起始点或允许完整对称后由 3D 台面承载
        if (sy < -1.1) continue;
        const traced = traceFieldLine3D(charges, { x: sx, y: sy, z: sz }, dir, {
          step: 0.075,
          maxSteps: 140,
          absorbRadius: 0.18,
          bounds,
        });
        const hitsPos = skipIfHitsPos && traced.endedAtChargeId && positives.some((p) => p.id === traced.endedAtChargeId);
        if (!hitsPos && traced.points.length >= 3) {
          lines.push(dir > 0 ? traced.points : traced.points.slice().reverse());
        }
      }
    }
  };

  for (const p of positives) emitFromCharge(p, 1, false);
  for (const n of negatives) emitFromCharge(n, -1, true);

  return lines;
}

/**
 * 线性插值计算 Marching Squares 边交点
 */
function interpEdge(x1, y1, v1, x2, y2, v2, level) {
  const denom = v2 - v1;
  if (Math.abs(denom) < 1e-9) return { x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5 };
  const t = clamp((level - v1) / denom, 0, 1);
  return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
}

/**
 * 将离散线段列表拼合为连续折线，降低 DOM/SVG 节点数量
 */
function stitchSegments(segments, eps = 1e-4) {
  if (segments.length === 0) return [];
  const used = new Uint8Array(segments.length);
  const polylines = [];
  const closeEnough = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < eps;

  for (let i = 0; i < segments.length; i += 1) {
    if (used[i]) continue;
    used[i] = 1;
    const poly = [segments[i][0], segments[i][1]];

    let extended = true;
    while (extended) {
      extended = false;
      const tail = poly[poly.length - 1];
      const head = poly[0];
      for (let j = 0; j < segments.length; j += 1) {
        if (used[j]) continue;
        const [p0, p1] = segments[j];
        if (closeEnough(tail, p0)) {
          poly.push(p1);
          used[j] = 1;
          extended = true;
          break;
        }
        if (closeEnough(tail, p1)) {
          poly.push(p0);
          used[j] = 1;
          extended = true;
          break;
        }
        if (closeEnough(head, p1)) {
          poly.unshift(p0);
          used[j] = 1;
          extended = true;
          break;
        }
        if (closeEnough(head, p0)) {
          poly.unshift(p1);
          used[j] = 1;
          extended = true;
          break;
        }
      }
    }
    polylines.push(poly);
  }
  return polylines;
}

/**
 * 使用 Marching Squares 在 z = 0 平面计算指定电势值的等势线轮廓
 * @param {Array} charges
 * @param {{xMin: number, xMax: number, yMin: number, yMax: number}} bounds
 * @param {number[]} levelsV 等势线电势列表（单位 V）
 */
export function generateEquipotentialContours2D(
  charges,
  bounds = { xMin: -3.6, xMax: 3.6, yMin: -2.2, yMax: 2.2 },
  levelsV = null,
) {
  const active = (charges ?? []).filter((c) => Math.abs(c.qUc) >= 0.05);
  if (active.length === 0) return [];

  const maxQ = Math.max(...active.map((c) => Math.abs(c.qUc)));
  const scale = maxQ / 2.0; // 以 2μC 为参考缩放等势台阶
  const hasPos = active.some((c) => c.qUc > 0);
  const hasNeg = active.some((c) => c.qUc < 0);

  let levels = levelsV;
  if (!Array.isArray(levels)) {
    const baseMagnitudes = [3500, 7500, 14000, 26000, 48000, 82000].map((v) => v * scale);
    levels = [];
    if (hasPos && hasNeg) levels.push(0);
    for (const v of baseMagnitudes) {
      if (hasPos) levels.push(v);
      if (hasNeg) levels.push(-v);
    }
    levels.sort((a, b) => a - b);
  }

  const nx = 84;
  const ny = 56;
  const dx = (bounds.xMax - bounds.xMin) / nx;
  const dy = (bounds.yMax - bounds.yMin) / ny;

  // 预计算网格电势（距离电荷极近处钳位以消除奇点毛刺）
  const grid = new Float64Array((nx + 1) * (ny + 1));
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = bounds.yMin + iy * dy;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = bounds.xMin + ix * dx;
      let phi = 0;
      for (const c of active) {
        const r = Math.max(Math.hypot(x - c.x, y - c.y), 0.14);
        phi += (COULOMB_K * c.qC) / r;
      }
      grid[iy * (nx + 1) + ix] = phi;
    }
  }

  // Marching Squares 查找表：0=bottom, 1=right, 2=top, 3=left
  const EDGE_TABLE = {
    1: [[3, 0]],
    2: [[0, 1]],
    3: [[3, 1]],
    4: [[1, 2]],
    5: [[3, 0], [1, 2]],
    6: [[0, 2]],
    7: [[3, 2]],
    8: [[2, 3]],
    9: [[0, 2]],
    10: [[0, 1], [2, 3]],
    11: [[1, 2]],
    12: [[1, 3]],
    13: [[0, 1]],
    14: [[3, 0]],
  };

  const results = [];
  for (const level of levels) {
    const segments = [];
    for (let iy = 0; iy < ny; iy += 1) {
      const y0 = bounds.yMin + iy * dy;
      const y1 = y0 + dy;
      for (let ix = 0; ix < nx; ix += 1) {
        const x0 = bounds.xMin + ix * dx;
        const x1 = x0 + dx;
        const vBL = grid[iy * (nx + 1) + ix];
        const vBR = grid[iy * (nx + 1) + ix + 1];
        const vTR = grid[(iy + 1) * (nx + 1) + ix + 1];
        const vTL = grid[(iy + 1) * (nx + 1) + ix];

        let mask = 0;
        if (vBL >= level) mask |= 1;
        if (vBR >= level) mask |= 2;
        if (vTR >= level) mask |= 4;
        if (vTL >= level) mask |= 8;
        if (mask === 0 || mask === 15) continue;

        const edgePoint = (edge) => {
          if (edge === 0) return interpEdge(x0, y0, vBL, x1, y0, vBR, level);
          if (edge === 1) return interpEdge(x1, y0, vBR, x1, y1, vTR, level);
          if (edge === 2) return interpEdge(x1, y1, vTR, x0, y1, vTL, level);
          return interpEdge(x0, y1, vTL, x0, y0, vBL, level);
        };

        const pairs = EDGE_TABLE[mask];
        if (!pairs) continue;
        for (const [eA, eB] of pairs) {
          segments.push([edgePoint(eA), edgePoint(eB)]);
        }
      }
    }

    if (segments.length > 0) {
      const polylines = stitchSegments(segments, Math.min(dx, dy) * 0.25);
      results.push({ levelV: level, polylines });
    }
  }
  return results;
}

/**
 * 采样一维剖面数据（用于 2D 定量视图 renderSciPlot 绘制 E 与 φ 分布曲线）
 * @param {Array} charges
 * @param {'x_axis'|'mid_perp'|'probe_line'} axisMode
 * @param {number} probeY 当前探针 y 坐标
 */
export function sampleProfile1D(charges, axisMode = 'x_axis', probeY = 0, steps = 160) {
  const ePoints = [];
  const phiPoints = [];
  const count = Math.max(20, steps);
  const maxEKvPerM = 180; // kN/C 视觉截断上限（防止电荷点附近发散压缩整体曲线可读性）
  const maxPhiKv = 140;   // kV 视觉截断上限

  const isMidPerp = axisMode === 'mid_perp';
  const spanMin = isMidPerp ? -2.2 : -3.4;
  const spanMax = isMidPerp ? 2.2 : 3.4;
  const yFixed = axisMode === 'probe_line' ? probeY : 0;

  for (let i = 0; i <= count; i += 1) {
    const s = spanMin + ((spanMax - spanMin) * i) / count;
    const x = isMidPerp ? 0 : s;
    const y = isMidPerp ? s : yFixed;
    const f = evaluateFieldAt(charges, x, y, 0);

    const eKnC = clamp(f.eMag / 1000, 0, maxEKvPerM);
    const phiKv = clamp(f.phi / 1000, -maxPhiKv, maxPhiKv);
    ePoints.push({ x: s, y: eKnC });
    phiPoints.push({ x: s, y: phiKv });
  }

  return {
    spanMin,
    spanMax,
    ePoints,
    phiPoints,
    xLabel: isMidPerp ? '中垂线位置 y (m)' : '水平坐标 x (m)',
  };
}

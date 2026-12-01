/**
 * 热力学第一定律与气体 P-V 循环 — 纯物理计算内核（无 DOM 依赖）
 *
 * 科学约定与单位体系：
 *   - 理想单原子分子气体：CV = 1.5 n R，CP = 2.5 n R，绝热指数 γ = 5/3
 *   - 摩尔气体常量（CODATA）：R_GAS = 8.3144626 J/(mol·K)
 *   - 体积 V 以升 (L) 表示（1 L = 1e-3 m³）；压强 P 以千帕 (kPa) 表示（1 kPa = 1e3 Pa）
 *     因此 P(kPa) * V(L) = n * R_GAS * T(K) 数值直接等于能量 (J)
 *   - 符号约定（人教版选择性必修第三册）：
 *       ΔU = Q + W
 *       Q > 0：气体从外界吸热；Q < 0：气体向外界放热
 *       W > 0：外界对气体做功（压缩）；W < 0：气体对外界做功（膨胀），W = -∫ P dV
 */
import { clamp, trapezoidIntegral } from '../../shared/math.js';

export const R_GAS = 8.3144626;
export const CV_FACTOR = 1.5;
export const CP_FACTOR = 2.5;
export const GAMMA = 5 / 3;

export const DEFAULT_PARAMS = {
  n: 1.0,        // 物质的量 (mol)
  T0: 300,       // 初态温度 (K)
  V0: 12.0,      // 初态体积 (L)
  volRatio: 2.0, // 目标体积比 V1 / V0（用于等压/等温/绝热及循环）
  tempRatio: 1.5, // 目标温度比 T1 / T0（用于等容过程及循环低温比参数）
};

export const PROCESS_MODES = [
  'isobaric',
  'isothermal',
  'isochoric',
  'adiabatic',
  'cycle_carnot',
  'cycle_rect',
];

/**
 * 规范化输入参数，确保所有物理量处于安全有限区间，绝不产生 NaN 或除零
 */
export function normalizeParams(raw = {}) {
  const n = clamp(Number(raw.n ?? DEFAULT_PARAMS.n), 0.2, 5.0);
  const T0 = clamp(Number(raw.T0 ?? DEFAULT_PARAMS.T0), 150, 800);
  const V0 = clamp(Number(raw.V0 ?? DEFAULT_PARAMS.V0), 4.0, 40.0);
  const volRatio = clamp(Number(raw.volRatio ?? DEFAULT_PARAMS.volRatio), 0.4, 3.0);
  const tempRatio = clamp(Number(raw.tempRatio ?? DEFAULT_PARAMS.tempRatio), 0.4, 2.5);
  return { n, T0, V0, volRatio, tempRatio };
}

/** 理想气体状态方程求压强 P (kPa) */
export function pressureKpa(n, T, V_L) {
  const safeV = Math.max(1e-4, Number(V_L) || 1);
  return (Number(n) * R_GAS * Number(T)) / safeV;
}

/** 单原子理想气体内能 U = 1.5 n R T (J) */
export function internalEnergyJ(n, T) {
  return CV_FACTOR * Number(n) * R_GAS * Number(T);
}

/**
 * 计算单一热力学过程在给定状态下的精确解析结果
 * @param {'isobaric'|'isothermal'|'isochoric'|'adiabatic'} mode
 * @param {number} n 物质的量 (mol)
 * @param {number} V1 初态体积 (L)
 * @param {number} T1 初态温度 (K)
 * @param {number} V2 目标体积 (L)（等容时忽略）
 * @param {number} T2 目标温度 (K)（仅等容使用）
 * @param {number} s 过程进度 [0, 1]
 */
export function evaluateSingleSegment(mode, n, V1, T1, V2, T2, s) {
  const frac = clamp(Number(s) || 0, 0, 1);
  const P1 = pressureKpa(n, T1, V1);
  const U1 = internalEnergyJ(n, T1);

  let V = V1;
  let T = T1;
  let P = P1;
  let Q = 0;
  let W = 0;
  let dU = 0;
  let wall = 'conducting'; // 'conducting' | 'adiabatic'

  if (mode === 'isobaric') {
    wall = 'conducting';
    V = V1 + (V2 - V1) * frac;
    P = P1;
    T = T1 * (V / V1);
    dU = internalEnergyJ(n, T) - U1;
    W = -P1 * (V - V1); // -n R (T - T1)
    Q = dU - W;
  } else if (mode === 'isothermal') {
    wall = 'conducting';
    V = V1 + (V2 - V1) * frac;
    T = T1;
    P = pressureKpa(n, T, V);
    dU = 0;
    W = -n * R_GAS * T1 * Math.log(Math.max(1e-6, V / V1));
    Q = -W;
  } else if (mode === 'isochoric') {
    wall = 'conducting';
    V = V1;
    T = T1 + (T2 - T1) * frac;
    P = pressureKpa(n, T, V);
    W = 0;
    dU = internalEnergyJ(n, T) - U1;
    Q = dU;
  } else if (mode === 'adiabatic') {
    wall = 'adiabatic';
    V = V1 + (V2 - V1) * frac;
    const ratio = V1 / Math.max(1e-6, V);
    P = P1 * (ratio ** GAMMA);
    T = T1 * (ratio ** (GAMMA - 1));
    Q = 0;
    dU = internalEnergyJ(n, T) - U1;
    W = dU;
  }

  return {
    P,
    V,
    T,
    U: internalEnergyJ(n, T),
    dU,
    Q,
    W,
    wall,
    locked: mode === 'isochoric',
  };
}

/**
 * 构建闭合 P-V 循环的四段顶点与分段定义
 * @param {'cycle_carnot'|'cycle_rect'} cycleMode
 * @param {object} rawParams
 */
export function buildCycleDefinition(cycleMode, rawParams) {
  const p = normalizeParams(rawParams);
  const { n, T0, V0 } = p;
  // 闭合循环至少保留明显的膨胀比，避免面积坍缩为 0
  const rIso = Math.max(1.3, p.volRatio);

  if (cycleMode === 'cycle_carnot') {
    const TH = T0;
    const TL = clamp(T0 * 0.65, 130, TH * 0.88);
    const VA = V0;
    const VB = VA * rIso;
    const adiabScale = (TH / TL) ** (1 / (GAMMA - 1));
    const VC = VB * adiabScale;
    const VD = VA * adiabScale;

    return {
      cycleMode,
      n,
      TH,
      TL,
      efficiency: 1 - TL / TH,
      segments: [
        { id: 'AB', label: 'A→B 等温吸热膨胀', mode: 'isothermal', V1: VA, T1: TH, V2: VB, T2: TH },
        { id: 'BC', label: 'B→C 绝热膨胀降温', mode: 'adiabatic', V1: VB, T1: TH, V2: VC, T2: TL },
        { id: 'CD', label: 'C→D 等温放热压缩', mode: 'isothermal', V1: VC, T1: TL, V2: VD, T2: TL },
        { id: 'DA', label: 'D→A 绝热压缩升温', mode: 'adiabatic', V1: VD, T1: TL, V2: VA, T2: TH },
      ],
    };
  }

  // 矩形等压-等容循环
  const VA = V0;
  const VB = VA * rIso;
  const PA = pressureKpa(n, T0, VA);
  const PL = PA * 0.55;
  const TA = T0;
  const TB = TA * (VB / VA);
  const TC = TB * (PL / PA);
  const TD = TA * (PL / PA);

  return {
    cycleMode: 'cycle_rect',
    n,
    TH: TB,
    TL: TD,
    efficiency: null,
    segments: [
      { id: 'AB', label: 'A→B 等压吸热膨胀', mode: 'isobaric', V1: VA, T1: TA, V2: VB, T2: TB },
      { id: 'BC', label: 'B→C 等容放热降压', mode: 'isochoric', V1: VB, T1: TB, V2: VB, T2: TC },
      { id: 'CD', label: 'C→D 等压放热压缩', mode: 'isobaric', V1: VB, T1: TC, V2: VA, T2: TD },
      { id: 'DA', label: 'D→A 等容吸热升压', mode: 'isochoric', V1: VA, T1: TD, V2: VA, T2: TA },
    ],
  };
}

/**
 * 统一评估任意模式（单过程或闭合循环）在总进度 progress ∈ [0, 1] 的瞬态与累积能量账本
 */
export function evaluateProcess(mode, rawParams, progress = 0) {
  const p = normalizeParams(rawParams);
  const s = clamp(Number(progress) || 0, 0, 1);

  if (mode === 'cycle_carnot' || mode === 'cycle_rect') {
    const def = buildCycleDefinition(mode, p);
    const segCount = def.segments.length; // 4
    const scaled = s * segCount;
    const activeIdx = Math.min(segCount - 1, Math.floor(scaled));
    const localS = s >= 1 ? 1 : scaled - activeIdx;

    let totalQ = 0;
    let totalW = 0;
    let totaldU = 0;
    let qIn = 0;
    let qOut = 0;
    let current = null;

    for (let i = 0; i < segCount; i += 1) {
      const seg = def.segments[i];
      if (i < activeIdx) {
        const fin = evaluateSingleSegment(seg.mode, def.n, seg.V1, seg.T1, seg.V2, seg.T2, 1);
        totalQ += fin.Q;
        totalW += fin.W;
        totaldU += fin.dU;
        if (fin.Q > 0) qIn += fin.Q;
        else qOut += fin.Q;
      } else if (i === activeIdx) {
        const cur = evaluateSingleSegment(seg.mode, def.n, seg.V1, seg.T1, seg.V2, seg.T2, localS);
        totalQ += cur.Q;
        totalW += cur.W;
        totaldU += cur.dU;
        if (cur.Q > 0) qIn += cur.Q;
        else qOut += cur.Q;
        current = {
          ...cur,
          segmentId: seg.id,
          segmentLabel: seg.label,
          segmentMode: seg.mode,
          segmentIndex: i,
        };
      }
    }

    // 计算瞬时热流方向（用于 3D 热源吸/放热动效）
    let heatFlowSign = 0;
    if (current.wall === 'conducting') {
      const seg = def.segments[activeIdx];
      const fullSeg = evaluateSingleSegment(seg.mode, def.n, seg.V1, seg.T1, seg.V2, seg.T2, 1);
      if (fullSeg.Q > 1e-6) heatFlowSign = 1;
      else if (fullSeg.Q < -1e-6) heatFlowSign = -1;
    }

    return {
      isCycle: true,
      mode,
      progress: s,
      P: current.P,
      V: current.V,
      T: current.T,
      U: current.U,
      dU: totaldU,
      Q: totalQ,
      W: totalW,
      qIn,
      qOut,
      wall: current.wall,
      locked: current.locked,
      heatFlowSign,
      stageLabel: current.segmentLabel,
      segmentId: current.segmentId,
      segmentMode: current.segmentMode,
      efficiency: def.efficiency,
      balanceError: Math.abs(totaldU - (totalQ + totalW)),
    };
  }

  // 单一过程
  const V1 = p.V0;
  const T1 = p.T0;
  const V2 = mode === 'isochoric' ? V1 : V1 * p.volRatio;
  const T2 = mode === 'isochoric' ? T1 * p.tempRatio : T1;
  const res = evaluateSingleSegment(mode, p.n, V1, T1, V2, T2, s);
  const full = evaluateSingleSegment(mode, p.n, V1, T1, V2, T2, 1);

  let heatFlowSign = 0;
  if (res.wall === 'conducting') {
    if (full.Q > 1e-6) heatFlowSign = 1;
    else if (full.Q < -1e-6) heatFlowSign = -1;
  }

  const labelMap = {
    isobaric: '等压过程（导热壁 · 恒压）',
    isothermal: '等温过程（导热壁 · 恒温）',
    isochoric: '等容过程（导热壁 · 锁死活塞）',
    adiabatic: '绝热过程（绝热壁 · Q = 0）',
  };

  return {
    isCycle: false,
    mode,
    progress: s,
    P: res.P,
    V: res.V,
    T: res.T,
    U: res.U,
    dU: res.dU,
    Q: res.Q,
    W: res.W,
    qIn: Math.max(0, res.Q),
    qOut: Math.min(0, res.Q),
    wall: res.wall,
    locked: res.locked,
    heatFlowSign,
    stageLabel: labelMap[mode] || mode,
    segmentId: 'AB',
    segmentMode: mode,
    efficiency: null,
    balanceError: Math.abs(res.dU - (res.Q + res.W)),
  };
}

/**
 * 采样 P-V 曲线与能量账本轨迹（用于 2D 定量视图与数值积分算功验证）
 */
export function sampleProcessTrajectory(mode, rawParams, maxProgress = 1, steps = 160) {
  const endS = clamp(Number(maxProgress) || 0, 0, 1);
  const count = Math.max(4, Math.round(steps));
  const pvPoints = [];
  const dUPoints = [];
  const qPoints = [];
  const wPoints = [];

  for (let i = 0; i <= count; i += 1) {
    const s = (endS * i) / count;
    const st = evaluateProcess(mode, rawParams, s);
    pvPoints.push({ x: st.V, y: st.P });
    dUPoints.push({ x: s * 100, y: st.dU });
    qPoints.push({ x: s * 100, y: st.Q });
    wPoints.push({ x: s * 100, y: st.W });
  }

  // W = -∫ P dV（梯形法数值积分核对）
  const integralWorkJ = -trapezoidIntegral(pvPoints);

  return {
    pvPoints,
    dUPoints,
    qPoints,
    wPoints,
    integralWorkJ,
  };
}

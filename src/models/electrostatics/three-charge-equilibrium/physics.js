/**
 * 三点电荷平衡与等势面 —— 纯函数物理内核
 *
 * 公式（全部 SI，电荷量以 μC 给出后乘 1e-6）：
 *   库仑场强          E = k·q·r̂/r²，k = 8.99×10⁹ N·m²/C²
 *   电势              V = k·Σ qᵢ/rᵢ
 *   矢量叠加          E(x,y) = Σ k·qᵢ·(x−xᵢ, y)/rᵢ³
 *   零场点            在 (0,L) 内解 E_x(x,0)=0；q₁、q₃ 同号时
 *                     x₀ = L/(1+√(q₃/q₁))，异号时区间内无零点
 *   三点平衡口诀      三点共线、两同夹异、两大夹小、近小远大
 *   场强与等势面      E ⊥ 等势面，且指向电势降低最快的方向
 *
 * 坐标：A 在 x=0、C 在 x=L、B 在 x=rL；探针在中垂线上沿 y 方向缓慢往返。
 * 所有距离用 1e-8 的平方软化，避免电荷重合时出现奇点。
 */
export const COULOMB = 8.99e9;
const SOFT2 = 1e-8;
const LIMIT = 1e18;

const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, finite(v, lo)));
const bound = (v) => clamp(v, -LIMIT, LIMIT);

export const MODES = ['balance', 'equipotential', 'orthogonal'];

export function normalizedMode(mode) {
  return MODES.includes(mode) ? mode : 'balance';
}

function chargesOf(params) {
  return [
    { x: 0, q: clamp(params.chargeA, -9, 9) * 1e-6 },
    { x: clamp(params.separation, 0.1, 5), q: clamp(params.chargeC, -9, 9) * 1e-6 },
  ];
}

function chargeB(params) {
  return clamp(params.chargeB, -9, 9) * 1e-6;
}

function allCharges(params) {
  const L = clamp(params.separation, 0.1, 5);
  const r = clamp(params.ratio, 0.001, 0.999);
  return [
    { x: 0, y: 0, q: clamp(params.chargeA, -9, 9) * 1e-6 },
    { x: r * L, y: 0, q: chargeB(params) },
    { x: L, y: 0, q: clamp(params.chargeC, -9, 9) * 1e-6 },
  ];
}

/** 平面内某点的场强分量（含全部三个电荷），单位 N/C */
export function fieldAt(x, y, params, includeB = true) {
  const list = includeB ? allCharges(params) : chargesOf(params).map((c) => ({ ...c, y: 0 }));
  let ex = 0;
  let ey = 0;
  for (const c of list) {
    const dx = x - c.x;
    const dy = y - (c.y ?? 0);
    const r2 = Math.max(SOFT2, dx * dx + dy * dy);
    const r3 = r2 * Math.sqrt(r2);
    ex += COULOMB * c.q * dx / r3;
    ey += COULOMB * c.q * dy / r3;
  }
  return { x: bound(ex), y: bound(ey) };
}

/** 平面内某点的电势（含全部三个电荷），单位 V */
export function potentialAt(x, y, params, includeB = true) {
  const list = includeB ? allCharges(params) : chargesOf(params).map((c) => ({ ...c, y: 0 }));
  let v = 0;
  for (const c of list) {
    const dx = x - c.x;
    const dy = y - (c.y ?? 0);
    const r = Math.sqrt(Math.max(SOFT2, dx * dx + dy * dy));
    v += COULOMB * c.q / r;
  }
  return bound(v);
}

/** B 所在位置由 A、C 产生的场强（B 自身场不计入） */
export function fieldOnB(params) {
  const L = clamp(params.separation, 0.1, 5);
  const r = clamp(params.ratio, 0.001, 0.999);
  return fieldAt(r * L, 0, params, false).x;
}

/** 用解析式求 A、C 在 (0,L) 内的唯一零场点，返回 x₀/L；无唯一零点返回 −1 */
export function zeroFieldRatio(params) {
  const [a, c] = chargesOf(params);
  if (a.q * c.q <= 0) return -1;
  return 1 / (1 + Math.sqrt(c.q / a.q));
}

function forcesOnCharges(charges) {
  const forces = [0, 0, 0];
  for (let i = 0; i < charges.length - 1; i++) {
    for (let j = i + 1; j < charges.length; j++) {
      const distance = charges[j].x - charges[i].x;
      const force = COULOMB * charges[i].q * charges[j].q / Math.max(SOFT2, distance ** 2);
      forces[i] -= force;
      forces[j] += force;
    }
  }
  return forces.map(bound);
}

/** 探针在中垂线上的竖直位置（随模拟时间缓慢往返，始终有界） */
export function probeY(time, params) {
  const L = clamp(params.separation, 0.1, 5);
  const t = Math.max(0, finite(time, 0));
  const wave = 0.5 + 0.5 * Math.sin(2 * Math.PI * t / 6);
  return L * (0.15 + 0.35 * wave);
}

export function computeState(time, params) {
  const t = Math.max(0, finite(time, 0));
  const charges = allCharges(params);
  const [a, b, c] = charges;
  const L = c.x;
  const eB = fieldOnB(params);
  const [forceOnA, forceOnB, forceOnC] = forcesOnCharges(charges);
  const reference = Math.max(1e-12, COULOMB * Math.max(Math.abs(a.q * b.q), Math.abs(a.q * c.q), Math.abs(b.q * c.q)) / (L * L));
  const probe = fieldAt(L / 2, probeY(t, params), params, true);

  return {
    zeroFieldX: zeroFieldRatio(params),
    fieldAtB: eB,
    forceOnA,
    forceOnB,
    forceOnC,
    potentialAtB: potentialAt(b.x, 0, params, false),
    balanceError: clamp(Math.max(Math.abs(forceOnA), Math.abs(forceOnB), Math.abs(forceOnC)) / reference, 0, 1e6),
    fieldX: probe.x,
    fieldY: probe.y,
    fieldMagnitude: bound(Math.hypot(probe.x, probe.y)),
    potentialAtProbe: potentialAt(L / 2, probeY(t, params), params, true),
  };
}

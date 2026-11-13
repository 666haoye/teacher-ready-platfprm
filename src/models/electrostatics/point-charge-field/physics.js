/**
 * 库仑定律与电场的叠加（必修三 9.2 / 9.3）
 *
 * 两个带电小球由静止释放，在库仑力作用下沿连线运动。
 * 同种电荷相互排斥、异种电荷相互吸引；同时把两点电荷在空间各点
 * 产生的场强按矢量叠加，用来解释「中点场强为零 / 最强」这类结论。
 *
 * 全部为纯函数，不依赖 DOM / Three.js，可直接在 Node 中单测。
 */

/** 静电力常量 k = 1/(4πε₀) */
export const COULOMB_K = 8.99e9;

const MICRO = 1e-6;
/** 两球表面接触的极限间距（m），模拟到此结束 */
export const CONTACT_GAP = 0.06;
/** 相斥时球心间距超过该值即停止，避免飞出画面 */
export const MAX_GAP = 2.6;

/** 把参数里的「电量 + 电性」转成带符号的电荷量（C） */
export function signedCharges({ q1, q2, mode = 'like' }) {
  return {
    q1: q1 * MICRO,
    q2: (mode === 'opposite' ? -1 : 1) * q2 * MICRO,
  };
}

/** 库仑力大小（N）。始终取正值，方向由电性决定 */
export function coulombForce({ q1, q2, mode, separation }) {
  const { q1: c1, q2: c2 } = signedCharges({ q1, q2, mode });
  const r = Math.max(separation, 1e-4);
  return (COULOMB_K * Math.abs(c1 * c2)) / (r * r);
}

/**
 * 多个点电荷在 (x, y) 处产生的合场强（N/C）。
 * charges: [{ x, y, q }]，q 带符号，单位 C，坐标单位 m。
 */
export function fieldAt(x, y, charges) {
  let ex = 0;
  let ey = 0;
  for (const charge of charges) {
    const dx = x - charge.x;
    const dy = y - charge.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 1e-12) continue;
    const d = Math.sqrt(d2);
    const scale = (COULOMB_K * charge.q) / d2;
    ex += (scale * dx) / d;
    ey += (scale * dy) / d;
  }
  return { ex, ey };
}

/** 连线中点处的场强大小（N/C）。等量同种电荷时为 0，异种电荷时最强 */
export function midpointField({ q1, q2, mode, separation }) {
  const { q1: c1, q2: c2 } = signedCharges({ q1, q2, mode });
  const half = separation / 2;
  const field = fieldAt(0, 0, [
    { x: -half, y: 0, q: c1 },
    { x: half, y: 0, q: c2 },
  ]);
  return Math.hypot(field.ex, field.ey);
}

/** 场强沿连线的方向符号：+1 指向右（由正指向负），0 表示中点为零 */
export function midpointFieldDirection({ q1, q2, mode, separation }) {
  const { q1: c1, q2: c2 } = signedCharges({ q1, q2, mode });
  const half = separation / 2;
  const { ex } = fieldAt(0, 0, [
    { x: -half, y: 0, q: c1 },
    { x: half, y: 0, q: c2 },
  ]);
  if (Math.abs(ex) < 1e-9) return 0;
  return Math.sign(ex);
}

/** 视界内允许的最大间距（用于渲染层判断场景是否越界） */
export function sceneSpan(separation) {
  return Math.max(separation, MAX_GAP * 0.6);
}

/**
 * 相对运动方程：μ·r̈ = k·q₁·q₂ / r²
 * 两球质量相同，折合质量 μ = m/2，r 为球心间距。
 */
function relativeAcceleration(r, reducedMass, kqq) {
  const safe = Math.max(r, 1e-3);
  return kqq / (reducedMass * safe * safe);
}

export function createPointChargeState(parameters) {
  const { separation } = parameters;
  const reducedMass = (parameters.mass * 1e-3) / 2;
  const { q1, q2 } = signedCharges(parameters);
  const kqq = COULOMB_K * q1 * q2; // 带符号：>0 相斥，<0 相吸
  return {
    t: 0,
    r: separation,
    vr: 0,
    reducedMass,
    kqq,
    finished: false,
    outcome: 'running',
  };
}

/** 速度 Verlet 推进（恒质量、力只与 r 有关） */
export function stepPointCharge(state, parameters, dt) {
  if (state.finished) return state;

  const a0 = relativeAcceleration(state.r, state.reducedMass, state.kqq);
  const rNext = state.r + state.vr * dt + 0.5 * a0 * dt * dt;
  const a1 = relativeAcceleration(rNext, state.reducedMass, state.kqq);
  const vNext = state.vr + 0.5 * (a0 + a1) * dt;

  state.t += dt;

  if (parameters.mode === 'opposite' ? rNext <= CONTACT_GAP : rNext >= MAX_GAP) {
    state.r = parameters.mode === 'opposite' ? CONTACT_GAP : MAX_GAP;
    state.vr = vNext;
    state.finished = true;
    state.outcome = parameters.mode === 'opposite' ? 'contact' : 'escaped';
    return state;
  }

  state.r = rNext;
  state.vr = vNext;
  return state;
}

/** 系统机械能（相对量，用于动量/能量守恒自检）：½μv² + kq₁q₂/r */
export function systemEnergy(state) {
  return 0.5 * state.reducedMass * state.vr * state.vr + state.kqq / state.r;
}

/** 每球的速率 = 相对速率的一半（两球质量相等，质心静止） */
export function ballSpeed(state) {
  return Math.abs(state.vr) / 2;
}

/** 每球加速度 = 库仑力 / 单球质量 */
export function ballAcceleration(state, parameters) {
  const mass = parameters.mass * 1e-3;
  const force = coulombForce({ ...parameters, separation: state.r });
  return force / mass;
}

/** 场强矢量场采样：返回网格上每个点的合场强，供渲染层画箭头 */
export function fieldGrid({ q1, q2, mode, separation }, { cols = 17, rows = 9, spanX = 2.6, spanY = 1.4 } = {}) {
  const { q1: c1, q2: c2 } = signedCharges({ q1, q2, mode });
  const half = separation / 2;
  const charges = [
    { x: -half, y: 0, q: c1 },
    { x: half, y: 0, q: c2 },
  ];
  const points = [];
  for (let j = 0; j < rows; j++) {
    const y = -spanY + (2 * spanY * j) / (rows - 1);
    for (let i = 0; i < cols; i++) {
      const x = -spanX + (2 * spanX * i) / (cols - 1);
      const { ex, ey } = fieldAt(x, y, charges);
      points.push({ x, y, ex, ey, magnitude: Math.hypot(ex, ey) });
    }
  }
  return points;
}

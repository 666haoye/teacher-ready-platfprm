/**
 * 水平传送带物理内核（纯函数，不依赖 Three.js 与 DOM，可直接单测）。
 *
 * 教材定位：人教版必修一第四章「牛顿运动定律的应用」——传送带模型。
 *
 * 场景：物块以初速度 v₀ 放上以 v带 匀速向右运行的水平传送带。
 *   · v块 < v带：带相对物块向前滑，摩擦力向前，a = +μg，物块加速；
 *   · v块 > v带：摩擦力向后，a = −μg，物块减速；
 *   · v块 = v带：二者无相对滑动，静摩擦为零，物块随带匀速，直到右端离开。
 *
 * 两个课堂要点：
 *   1. 加速度大小恒为 μg，与物块质量无关（但摩擦力 f = μmg 与 m 成正比）；
 *   2. 累计相对滑动路程 Δs = |v带 − v₀|² / (2μg)，摩擦生热 Q = f·Δs。
 */

export const BELT_LENGTH = 6;      // 传送带有效长度（m）
export const BELT_START = 0.35;    // 物块放上带面时的初始位置（左端内侧）
export const BLOCK_HALF = 0.18;    // 物块半宽，用于判定离开右端

const EPS = 1e-9;

/** 建立初始状态：物块在左端以 initialSpeed 放上带面 */
export function createBeltState({ beltSpeed, initialSpeed }) {
  const matched = Math.abs(beltSpeed - initialSpeed) <= EPS;
  return {
    t: 0,
    x: BELT_START,
    v: initialSpeed,
    a: 0,
    beltSpeed,
    friction: 0,
    slip: 0,          // 累计相对滑动路程
    heat: 0,          // 摩擦生热 Q = f·Δs
    phase: matched ? 'uniform' : 'sliding',   // sliding | uniform | delivered
  };
}

/** 物块与带面之间的摩擦力与加速度（不含「已离开」判定） */
export function beltForces(state, parameters) {
  const { mass, friction, gravity, beltSpeed } = parameters;
  const dv = beltSpeed - state.v;

  if (Math.abs(dv) <= EPS) {
    return { a: 0, friction: 0 };           // 共速：随带匀速，无静摩擦
  }
  return {
    friction: friction * mass * gravity,     // f = μmg
    a: friction * gravity * Math.sign(dv),   // a = ±μg
  };
}

/**
 * 推进 dt 秒（原地修改 state）。
 * 物块速度在步长内追及带速时把这一步截断到精确的共速时刻，
 * 否则固定步长会让物块反复越过带速、摩擦力方向来回抖动。
 */
export function stepBelt(state, parameters, dt) {
  if (state.phase === 'delivered') return state;

  let remaining = dt;

  for (let guard = 0; guard < 24 && remaining > 1e-12; guard++) {
    const forces = beltForces(state, parameters);
    state.a = forces.a;
    state.friction = forces.friction;

    const dv = parameters.beltSpeed - state.v;
    let h = remaining;
    let reachingBelt = false;

    if (Math.abs(dv) > EPS && forces.a !== 0) {
      const tReach = dv / forces.a;
      if (tReach > 1e-12 && tReach <= remaining) {
        h = tReach;
        reachingBelt = true;
      }
    }

    // 截断到物块前缘到达右端的时刻，避免多累计滑动路程和热量。
    const distanceToEnd = BELT_LENGTH - BLOCK_HALF - state.x;
    const displacement = state.v * h + 0.5 * forces.a * h * h;
    if (distanceToEnd <= 0) {
      state.phase = 'delivered';
      break;
    }
    if (displacement >= distanceToEnd) {
      const finalSpeed = Math.sqrt(Math.max(0, state.v ** 2 + 2 * forces.a * distanceToEnd));
      h = 2 * distanceToEnd / (state.v + finalSpeed);
      reachingBelt = false;
    }

    const slipBefore = Math.abs(dv);
    const vNext = state.v + forces.a * h;
    const slipStep = 0.5 * (slipBefore + Math.abs(parameters.beltSpeed - vNext)) * h;

    state.x += state.v * h + 0.5 * forces.a * h * h;
    state.slip += slipStep;
    state.heat += forces.friction * slipStep;
    state.v = vNext;
    state.t += h;
    remaining -= h;

    if (reachingBelt) {
      state.v = parameters.beltSpeed;
      state.a = 0;
      state.friction = 0;
      state.phase = 'uniform';
    }

    if (state.x + BLOCK_HALF >= BELT_LENGTH - 1e-10) {
      state.x = BELT_LENGTH - BLOCK_HALF;
      state.phase = 'delivered';    // 物块从右端离开传送带
      break;
    }
  }

  return state;
}

/** 追及带速所需时间 t = |v带 − v₀| / (μg)，v₀ = v带 时为 0 */
export function slipTime({ beltSpeed, initialSpeed, friction, gravity }) {
  if (Math.abs(beltSpeed - initialSpeed) <= EPS) return 0;
  if (friction <= 0) return Infinity;
  return Math.abs(beltSpeed - initialSpeed) / (friction * gravity);
}

/** 相对滑动路程（持续滑动至共速）Δs = |v带 − v₀|² / (2μg) */
export function slipDistance({ beltSpeed, initialSpeed, friction, gravity }) {
  if (Math.abs(beltSpeed - initialSpeed) <= EPS) return 0;
  if (friction <= 0) return Infinity;
  return ((beltSpeed - initialSpeed) ** 2) / (2 * friction * gravity);
}

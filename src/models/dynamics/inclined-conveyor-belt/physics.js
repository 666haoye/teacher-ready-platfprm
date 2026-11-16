/**
 * 倾斜传送带与 μ–tanθ 判据（必修一 4.5，物理内核为纯函数）
 *
 * 坐标：沿斜面向上为正，传送带以恒定速度 v带 向上运行。
 * 重力沿斜面分量 G₁ = mg·sinθ，垂直斜面分量 N = mg·cosθ。
 * 动摩擦力大小 f = μmg·cosθ，方向总是阻碍物块「相对带面」的滑动：
 *
 *   相对速度 u = v − v带
 *   u < 0（物块比带慢）：摩擦力沿斜面向上，a = μg·cosθ − g·sinθ
 *   u > 0（物块比带快）：摩擦力沿斜面向下，a = −μg·cosθ − g·sinθ
 *   u ≈ 0（共速）：需要静摩擦 f_s = mg·sinθ 平衡重力分量，
 *     · μ ≥ tanθ ⇒ μmg·cosθ ≥ mg·sinθ，静摩擦够用，物块随带匀速（a=0）
 *     · μ < tanθ ⇒ 静摩擦不够，物块重新相对带面下滑，摩擦力回到向上
 *
 * 所以判据量 μ−tanθ 决定「共速后能不能一直随带匀速」。
 * 累计相对滑动路程 Δs = ∫|u|dt（划痕），摩擦生热 Q = f·Δs。
 * 每段用恒加速度解析推进，在达到传送带速度时切换摩擦状态。
 */
const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export function angleRad(angle) {
  return clamp(angle, 1, 89) * DEG;
}

/** 判据量 μ − tanθ：≥0 才能共速后随带匀速 */
export function frictionCriteria({ friction, angle }) {
  return friction - Math.tan(angleRad(angle));
}

/** 沿斜面下滑的重力分量 G₁ = mg·sinθ（N） */
export function gravityAlong({ mass, gravity, angle }) {
  return mass * gravity * Math.sin(angleRad(angle));
}

/** 最大摩擦/动摩擦大小 f = μmg·cosθ（N） */
export function frictionMagnitude({ mass, gravity, friction, angle }) {
  return friction * mass * gravity * Math.cos(angleRad(angle));
}

export function createState(parameters) {
  const { initialSpeed, beltSpeed } = parameters;
  return stepState({
    t: 0,
    x: 0,
    v: initialSpeed,
    vBelt: beltSpeed,
    a: 0,
    frictionForce: 0,
    slip: 0,
    heat: 0,
    phase: 1,
    relativeSpeed: initialSpeed - beltSpeed,
    ended: false,
  }, parameters, 0);
}

function advanceSegment(state, duration, acceleration, friction, phase) {
  const u = state.v - state.vBelt;
  const turn = acceleration > 0 ? clamp(-state.v / acceleration, 0, duration) : duration;
  const minX = state.x + (state.v + 0.5 * acceleration * turn) * turn;
  const exit = minX < -0.5;
  let step = duration;
  if (exit) {
    const dx = -0.5 - state.x;
    const exitSpeed = Math.sqrt(Math.max(0, state.v ** 2 + 2 * acceleration * dx));
    step = (2 * dx) / (state.v - exitSpeed);
  }

  // 共速点把阶段分开，此段相对速度不换号。
  const slip = Math.abs((u + 0.5 * acceleration * step) * step);
  state.slip += slip;
  state.heat += Math.abs(friction) * slip;
  state.x = exit ? -0.5 : state.x + (state.v + 0.5 * acceleration * step) * step;
  state.v += acceleration * step;
  state.t += step;
  state.a = acceleration;
  state.frictionForce = friction;
  state.phase = phase;
  state.ended = exit;
}

/** 推进一个固定步长，返回同一状态对象（不新建对象） */
export function stepState(state, parameters, dt) {
  if (state.ended) return state;
  const { angle, beltSpeed, friction, mass, gravity } = parameters;
  const theta = angleRad(angle);
  const g = Math.max(1e-6, gravity);
  const m = Math.max(1e-6, mass);
  const mu = Math.max(0, friction);
  const fMax = mu * m * g * Math.cos(theta);
  const gAlong = m * g * Math.sin(theta);
  const u = state.v - beltSpeed;
  const canLock = frictionCriteria(parameters) >= 0;

  state.vBelt = beltSpeed;
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const locked = u === 0 && canLock;
  const frictionForce = locked ? gAlong : u > 0 ? -fMax : fMax;
  const phase = locked ? 2 : u > 0 ? 3 : 1;
  const acceleration = (frictionForce - gAlong) / m;
  const matchTime = u * acceleration < 0 ? -u / acceleration : Infinity;
  advanceSegment(state, Math.min(step, matchTime), acceleration, frictionForce, phase);
  if (!state.ended && matchTime <= step) {
    state.v = beltSpeed;
    const nextFriction = canLock ? gAlong : fMax;
    advanceSegment(state, step - matchTime, (nextFriction - gAlong) / m, nextFriction, canLock ? 2 : 1);
  }
  state.relativeSpeed = state.v - beltSpeed;
  return state;
}

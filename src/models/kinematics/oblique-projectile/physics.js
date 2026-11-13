/**
 * 斜抛运动物理内核（人教版必修第二册 · 5.4 斜抛运动）
 * 纯函数：只做运动学计算，不依赖 Three.js 与 DOM。
 *
 * 标准模型（抛出点离地高度 h，初速度 v₀，抛射角 θ）：
 *   x(t) = v₀·cosθ·t
 *   y(t) = h + v₀·sinθ·t − ½·g·t²
 * 落地时刻 t* = (v₀·sinθ + √(v₀²sin²θ + 2gh)) / g
 * 射程 R = v₀·cosθ·t*；最高点 H = h + (v₀·sinθ)² / (2g)
 * 最大射程角 tanθ* = v₀ / √(v₀² + 2gh)（h = 0 时 θ* = 45°）
 *
 * 参数命名约定：初速度参数键为 v0（与 models.json / agent-tools.json 一致），
 * 同时兼容旧调用方传入的 speed 键。
 */

export const DEFAULT_GRAVITY = 9.8;
export const DEFAULT_SPEED = 20;

const toRad = (deg) => (deg * Math.PI) / 180;

/** 取初速度：优先 v0，回退 speed，再回退默认值（避免 undefined 产生 NaN） */
export function initialSpeedOf(params = {}) {
  const raw = params.v0 ?? params.speed;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : DEFAULT_SPEED;
}

/** 落地时间（s）。h = 0 时退化为 t* = 2v₀sinθ / g */
export function flightTimeOf({ angle, height = 0, gravity = DEFAULT_GRAVITY, ...rest }) {
  const speed = initialSpeedOf(rest);
  const vy0 = speed * Math.sin(toRad(angle));
  return (vy0 + Math.sqrt(vy0 * vy0 + 2 * gravity * Math.max(height, 0))) / gravity;
}

/** 射程（m） */
export function rangeOf(params) {
  const { angle, height = 0, gravity = DEFAULT_GRAVITY } = params;
  return initialSpeedOf(params) * Math.cos(toRad(angle)) * flightTimeOf(params);
}

/** 最高点高度（m） */
export function maxHeightOf({ angle, height = 0, gravity = DEFAULT_GRAVITY, ...rest }) {
  const speed = initialSpeedOf(rest);
  const vy0 = speed * Math.sin(toRad(angle));
  return Math.max(height, 0) + (vy0 * vy0) / (2 * gravity);
}

/** 到达最高点的时刻（s） */
export function apexTimeOf({ angle, gravity = DEFAULT_GRAVITY, ...rest }) {
  return (initialSpeedOf(rest) * Math.sin(toRad(angle))) / gravity;
}

/** 最大射程对应的抛射角（度）。h = 0 时恰为 45° */
export function optimalAngle({ height = 0, gravity = DEFAULT_GRAVITY, ...rest }) {
  const speed = initialSpeedOf(rest);
  const denom = Math.sqrt(speed * speed + 2 * gravity * Math.max(height, 0));
  return (Math.atan(speed / denom) * 180) / Math.PI;
}

/** 落地速率（m/s）：√(v₀² + 2gh)，与抛射角无关 */
export function impactSpeedOf({ height = 0, gravity = DEFAULT_GRAVITY, ...rest }) {
  const speed = initialSpeedOf(rest);
  return Math.sqrt(speed * speed + 2 * gravity * Math.max(height, 0));
}

export function createObliqueState({ angle, height = 0, gravity = DEFAULT_GRAVITY, ...rest }) {
  const speed = initialSpeedOf(rest);
  const rad = toRad(angle);
  const h = Math.max(height, 0);
  return {
    t: 0,
    x: 0,
    y: h,
    vx: speed * Math.cos(rad),
    vy: speed * Math.sin(rad),
    apexX: 0,
    apexY: h,
    landed: false,
    landX: 0,
    impactSpeed: 0,
  };
}

/**
 * 推进 dt 秒（原地修改并返回 state）。
 * 步内穿越地面时用解析式求精确落地时刻，保证落地位置与 rangeOf 完全一致。
 */
export function stepOblique(state, { gravity = DEFAULT_GRAVITY }, dt) {
  if (state.landed) return state;

  const y0 = state.y;
  const vy0 = state.vy;
  const y1 = y0 + vy0 * dt - 0.5 * gravity * dt * dt;

  if (y1 <= 0 && vy0 < 0) {
    // ½g·tc² − vy0·tc − y0 = 0 的正根
    const tc = (vy0 + Math.sqrt(vy0 * vy0 + 2 * gravity * y0)) / gravity;
    state.t += tc;
    state.x += state.vx * tc;
    state.vy = vy0 - gravity * tc;
    state.y = 0;
    state.landed = true;
    state.landX = state.x;
    state.impactSpeed = Math.hypot(state.vx, state.vy);
    return state;
  }

  state.t += dt;
  state.x += state.vx * dt;
  state.vy = vy0 - gravity * dt;
  state.y = y1;
  if (state.y > state.apexY) {
    state.apexY = state.y;
    state.apexX = state.x;
  }
  return state;
}

/** 轨迹采样点（用于轨迹族预览与完整抛物线绘制） */
export function trajectoryPoints(params, samples = 72) {
  const { angle, height = 0, gravity = DEFAULT_GRAVITY } = params;
  const speed = initialSpeedOf(params);
  const rad = toRad(angle);
  const vx = speed * Math.cos(rad);
  const vy0 = speed * Math.sin(rad);
  const h = Math.max(height, 0);
  const total = flightTimeOf(params);
  const points = [];
  for (let i = 0; i <= samples; i++) {
    const t = (total * i) / samples;
    points.push({
      x: vx * t,
      y: h + vy0 * t - 0.5 * gravity * t * t,
    });
  }
  return points;
}

/**
 * 火车转弯物理内核（人教版必修第二册 · 6.5 火车转弯）
 * 纯函数：只做力学计算，不依赖 Three.js 与 DOM。
 *
 * 侧向力平衡（外轨超高角 θ，所需向心力 m·v²/r）：
 *   几何无偿提供      F_geom = m·g·tanθ      （重力与支持力的合力，沿水平方向）
 *   需补足的量        need   = m·(v²/r − g·tanθ)
 *   钢轨法向力        N      = m·(g·cosθ + (v²/r)·sinθ)
 *   静摩擦补差        f      = clamp(need, ±μ·N)
 *   轮缘挤压力        F_轮   = need − f        （>0 挤外轨，<0 挤内轨）
 *
 * 设计速度 v₀ = √(g·r·tanθ)：此时 need = 0，轮缘不受挤压。
 * 侧滑临界速度 v_max = √(g·r·(tanθ+μ)/(1−μ·tanθ))，超过后静摩擦饱和，轮缘提供剩余侧向约束，火车始终沿轨道行驶。
 */

export const DEG = Math.PI / 180;

/** 轨道总圆心角与起始角（弧度） */
export const ARC_SPAN = (110 * DEG);
export const ARC_START = -ARC_SPAN / 2;
export const ARC_END = ARC_SPAN / 2;

/** 倾斜轨设计速度（m/s） */
export function designSpeed({ radius, banking, gravity }) {
  return Math.sqrt(gravity * radius * Math.tan(banking * DEG));
}

/** 所需向心力 F = m·v²/r（N） */
export function requiredCentripetal({ mass, speed, radius }) {
  return (mass * speed * speed) / radius;
}

/** 钢轨法向力 N = m(g·cosθ + (v²/r)·sinθ)（N） */
export function normalForce({ mass, speed, radius, banking, gravity }) {
  const theta = banking * DEG;
  return mass * (gravity * Math.cos(theta) + (speed * speed / radius) * Math.sin(theta));
}

/** 侧向力完整分解（全部为 N，沿斜面方向为正 = 指向外轨） */
export function lateralBalance({ mass, speed, radius, banking, friction, gravity }) {
  const theta = banking * DEG;
  // 水平方向需补足的力：>0 需要更多指向圆心的力（挤外轨），<0 挤内轨
  const need = mass * ((speed * speed) / radius - gravity * Math.tan(theta));
  const normal = mass * (gravity * Math.cos(theta) + (speed * speed / radius) * Math.sin(theta));
  const fricMax = friction * normal;
  // 精确解：静摩擦力沿斜面分量 f = need·cosθ；饱和后轮缘补足剩余量
  const fNeeded = need * Math.cos(theta);
  const frictionForce = Math.max(-fricMax, Math.min(fricMax, fNeeded));
  return { need, normal, fricMax, frictionForce, railForce: fNeeded - frictionForce };
}

/** 侧滑临界速度（m/s）；μ·tanθ ≥ 1 时轨道自锁，返回 Infinity */
export function criticalSpeed({ radius, banking, friction, gravity }) {
  const t = Math.tan(banking * DEG);
  const denom = 1 - friction * t;
  if (denom <= 1e-9) return Infinity;
  return Math.sqrt((gravity * radius * (t + friction)) / denom);
}

/** 圆心角 φ 处的轨道坐标（相对弯道中心，单位 m） */
export function arcPoint(radius, phi) {
  return { x: radius * Math.cos(phi), y: radius * Math.sin(phi) };
}

export function createTrainState(radius = 0) {
  return {
    t: 0,
    phi: ARC_START,
    x: radius * Math.cos(ARC_START),
    y: radius * Math.sin(ARC_START),
    bearing: 0,
    skidding: false,
    lateralOffset: 0,
    finished: false,
  };
}

/** 沿轨道行驶。轮缘提供额外横向约束；skidding 表示超过无轮缘临界速度，不表示脱轨。 */
export function stepTrain(state, params, dt) {
  if (state.finished) return state;
  const { speed, radius } = params;
  const remaining = Math.max(0, ARC_END - state.phi);
  const elapsed = speed > 0 ? Math.min(dt, remaining * radius / speed) : dt;
  state.t += elapsed;
  state.skidding = speed > criticalSpeed(params);
  state.phi = Math.min(ARC_END, state.phi + speed * elapsed / radius);
  const point = arcPoint(radius, state.phi);
  state.x = point.x;
  state.y = point.y;
  state.bearing = state.phi + Math.PI / 2;
  state.lateralOffset = 0;
  state.finished = state.phi >= ARC_END;
  return state;
}

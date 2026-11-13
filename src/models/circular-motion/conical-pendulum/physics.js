/**
 * 圆锥摆物理内核（纯函数，不依赖 Three.js 与 DOM，可直接单测）。
 *
 * 教材定位：人教版必修二第六章「圆周运动」——圆锥摆是向心力来源的经典模型。
 *
 * 摆动稳定后，小球在水平面内做匀速圆周运动，绳扫出一个圆锥面。
 * 设绳长 L、绳与竖直方向夹角 θ：
 *   半径      r = L·sinθ
 *   竖直方向  T·cosθ = mg        ⇒ 拉力 T = mg / cosθ
 *   水平方向  T·sinθ = m·ω²·r    ⇒ 合力 F = mg·tanθ（就是向心力）
 *   角速度    ω = √(g / (L·cosθ))
 *   周期      T₀ = 2π/ω = 2π√(L·cosθ / g)
 *   线速度    v = ω·r = sinθ·√(gL / cosθ)
 *
 * 两条容易踩坑但课堂上必须讲清的结论：
 *   1. 向心力不是「新的力」，而是重力与拉力的合力，方向水平指向圆心；
 *   2. θ 越大，cosθ 越小，转速越快、周期越短、拉力越大 —— 但高度 h = L·cosθ 越小。
 *
 * 几何约定：悬点在原点，小球相对悬点的坐标为 (r·cosφ, −L·cosθ, r·sinφ)，
 * φ 为相位角，随时间以 ω 匀速增大。
 */

export function conicalOmega({ length, angle, gravity }) {
  const theta = (angle * Math.PI) / 180;
  return Math.sqrt(gravity / (length * Math.cos(theta)));
}

export function conicalPeriod({ length, angle, gravity }) {
  return (2 * Math.PI) / conicalOmega({ length, angle, gravity });
}

/** 由参数一次性算出锥摆的全部稳态量 */
export function conicalPendulum({ length, angle, mass, gravity }) {
  const theta = (angle * Math.PI) / 180;
  const radius = length * Math.sin(theta);
  const height = length * Math.cos(theta);
  const omega = Math.sqrt(gravity / height);
  const weight = mass * gravity;

  return {
    theta,                                  // 半顶角（弧度）
    radius,                                 // 圆周半径 r = L·sinθ
    height,                                 // 悬点到圆面的高度 h = L·cosθ
    omega,                                  // 角速度 ω = √(g/h)
    period: (2 * Math.PI) / omega,          // 周期
    speed: omega * radius,                  // 线速度 v = ωr
    weight,                                 // 重力 mg
    tension: weight / Math.cos(theta),      // 拉力 T = mg/cosθ
    centripetal: weight * Math.tan(theta),  // 向心力 F = mg·tanθ
  };
}

export function createConicalState(parameters) {
  const derived = conicalPendulum(parameters);
  return {
    t: 0,
    phi: 0,
    x: derived.radius,   // 初始相位 φ=0 ⇒ 小球在 +x 轴上
    z: 0,
    ...derived,
  };
}

/** 推进 dt 秒：稳态匀速圆周运动，位置由解析解给出，不会累积相位误差 */
export function stepConical(state, dt) {
  state.t += dt;
  state.phi = state.omega * state.t;
  state.x = state.radius * Math.cos(state.phi);
  state.z = state.radius * Math.sin(state.phi);
  return state;
}

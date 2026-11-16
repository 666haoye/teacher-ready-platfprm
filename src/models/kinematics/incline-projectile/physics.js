/**
 * 斜面平抛与类平抛几何（必修二 5.3，物理内核为纯函数）
 *
 * 坐标约定：抛出点取斜面顶端为原点，x 轴水平向右，y 轴竖直「向下」为正，
 * 渲染层再取负映射到 Three.js 的 Y 轴向上。斜面方程 y = x·tanθ。
 *
 *   x = v₀t,  y = ½at²,  vₓ = v₀,  v_y = at
 *   落到斜面：½at² = v₀t·tanθ  ⇒  t落 = 2v₀tanθ/a，x落 = 2v₀²tanθ/a
 *   位移偏角 tanθ位 = y/x = at/(2v₀)；速度偏角 tanα = v_y/vₓ = at/v₀ = 2tanθ位
 *   ⇒ 落点处 tanα = 2tanθ，与初速度无关（本模型最核心的结论）
 *   离斜面的垂直距离 d = P·n = (x·sinθ − y·cosθ) = (v₀t·tanθ − ½at²)·cosθ
 *   最大值出现在 t = t落/2，即「速度方向平行于斜面」的时刻。
 *
 * a = g 为重力场中的斜面平抛；a = qE/m 时整组公式不变，即带电粒子的类平抛。
 */
const DEG = Math.PI / 180;
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/** 界面角度（度）→ 弧度，并避开 tan 的奇点 */
export function angleRad(angle) {
  return clamp(Number.isFinite(angle) ? angle : 30, 1, 89) * DEG;
}

/** 落到斜面所需时间 t落 = 2v₀tanθ/a */
export function landTimeOf({ speed, angle, acceleration }) {
  const a = Math.max(1e-6, Number.isFinite(acceleration) ? acceleration : 9.8);
  const v0 = Math.max(0, Number.isFinite(speed) ? speed : 0);
  return Math.max(1e-6, (2 * v0 * Math.tan(angleRad(angle))) / a);
}

/** 任意时刻的完整状态（解析解，不做数值积分，无累积误差） */
export function stateAt(t, parameters) {
  const { speed, angle, acceleration } = parameters;
  const a = Math.max(1e-6, Number.isFinite(acceleration) ? acceleration : 9.8);
  const v0 = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const theta = angleRad(angle);
  const landing = landTimeOf(parameters);
  const tc = clamp(Number.isFinite(t) ? t : 0, 0, landing);
  const x = v0 * tc;
  const y = 0.5 * a * tc * tc;
  const vy = a * tc;
  const distance = Math.max(0, (v0 * tc * Math.tan(theta) - 0.5 * a * tc * tc) * Math.cos(theta));
  return {
    t: tc,
    x,
    y,
    vx: v0,
    vy,
    V: Math.hypot(v0, vy),
    tanTheta: x > 1e-9 ? y / x : 0,
    tanAlpha: v0 > 1e-9 ? vy / v0 : 0,
    distance,
    landTime: landing,
    landed: tc >= landing - 1e-9,
  };
}

export function createState(parameters) {
  return stateAt(0, parameters);
}

export function stepState(state, parameters, dt) {
  Object.assign(state, stateAt(state.t + Math.max(0, dt), parameters));
  return state;
}

/** 离斜面最远的垂直距离 d_max = v₀²tan²θ·cosθ/(2a) */
export function maxDistanceOf(parameters) {
  const { speed, angle, acceleration } = parameters;
  const a = Math.max(1e-6, acceleration);
  const theta = angleRad(angle);
  return (speed * speed * Math.tan(theta) ** 2 * Math.cos(theta)) / (2 * a);
}

/** 球到斜面的垂足（物理坐标）：P − d·n，n = (sinθ, −cosθ) 为斜面法线 */
export function footOnPlane(x, y, angle) {
  const theta = angleRad(angle);
  const d = x * Math.sin(theta) - y * Math.cos(theta);
  return { x: x - d * Math.sin(theta), y: y + d * Math.cos(theta), d: Math.max(0, d) };
}

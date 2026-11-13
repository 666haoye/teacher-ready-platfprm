/**
 * 导体棒切割磁感线（选择性必修二 2.1 / 2.2）
 *
 * 长为 L 的导体棒在磁感应强度 B 的匀强磁场中以速度 v 垂直切割磁感线，
 * 产生动生电动势 ε = BLv；回路总电阻 R 时 I = BLv/R，
 * 安培力大小 F_A = BIL = B²L²v/R，方向由楞次定律决定——总是阻碍相对运动。
 *
 * 若还受沿运动方向的外力 F，则
 *   m·dv/dt = F − B²L²v/R
 * 稳态速度 v∞ = FR/(B²L²)，时间常数 τ = mR/(B²L²)，
 * 解析解 v(t) = v∞ + (v₀ − v∞)e^(−t/τ)，本模块直接用它，无积分误差。
 */

/** 时间常数 τ = mR/(B²L²)（s） */
export function timeConstant({ mass, resistance, field, length }) {
  const b2l2 = field * field * length * length;
  return (mass * resistance) / b2l2;
}

/** 稳态（终端）速度 v∞ = FR/(B²L²)（m/s） */
export function terminalSpeed({ appliedForce, resistance, field, length }) {
  const b2l2 = field * field * length * length;
  return (appliedForce * resistance) / b2l2;
}

/** 速度解析解 */
export function speedAt(t, parameters) {
  const vInf = terminalSpeed(parameters);
  const tau = timeConstant(parameters);
  return vInf + (parameters.initialSpeed - vInf) * Math.exp(-t / tau);
}

/** 位移解析解 x(t) = v∞t + (v₀−v∞)τ(1−e^(−t/τ)) */
export function positionAt(t, parameters) {
  const vInf = terminalSpeed(parameters);
  const tau = timeConstant(parameters);
  return vInf * t + (parameters.initialSpeed - vInf) * tau * (1 - Math.exp(-t / tau));
}

/** 动生电动势 ε = BLv（V） */
export function emfAt(v, { field, length }) {
  return field * length * v;
}

/** 感应电流 I = BLv/R（A） */
export function currentAt(v, parameters) {
  return emfAt(v, parameters) / parameters.resistance;
}

/** 安培力 F_A = B²L²v/R（N），方向恒与速度相反 */
export function ampereForceAt(v, parameters) {
  const { field, length, resistance } = parameters;
  return (field * field * length * length * v) / resistance;
}

/** 电功率 P = I²R = ε²/R（W） */
export function electricPowerAt(v, parameters) {
  const emf = emfAt(v, parameters);
  return (emf * emf) / parameters.resistance;
}

/** 外力功率 P = Fv（W） */
export function mechanicalPowerAt(v, parameters) {
  return parameters.appliedForce * v;
}

/** 运行时长方：取 5τ 或速度衰减到 1% 的时间 */
export function settleTime(parameters) {
  return Math.min(5 * timeConstant(parameters), 30);
}

export function createRodState() {
  return { t: 0, v: 0, x: 0, done: false };
}

export function stepRod(state, parameters, dt) {
  const limit = settleTime(parameters);
  state.t = Math.min(state.t + dt, limit);
  state.v = speedAt(state.t, parameters);
  state.x = positionAt(state.t, parameters);
  state.done = state.t >= limit - 1e-9;
  return state;
}

/** 电流方向：v > 0（向右）时为 +1，用于渲染层决定箭头朝向 */
export function currentSign(v) {
  return v >= 0 ? 1 : -1;
}

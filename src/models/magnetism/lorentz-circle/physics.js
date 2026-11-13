/**
 * 带电粒子在匀强磁场中的运动（选择性必修二 1.3）
 *
 * 洛伦兹力 F = qvB 始终垂直于速度，只改变方向不改变速率，
 * 因此粒子在垂直于 B 的平面内做匀速圆周运动：
 *   r = mv/(qB)，T = 2πm/(qB)，ω = qB/m
 * 电荷正负决定绕行方向（右手定则）：B 垂直纸面向外时，正电荷顺时针、负电荷逆时针。
 *
 * 轨迹用复数旋转精确求解，不做数值积分，因此任意时长都不会漂移。
 */

/** 可选粒子：电荷量（C）与质量（kg） */
export const PARTICLES = {
  electron: { label: '电子', q: -1.602e-19, m: 9.109e-31, sign: -1 },
  proton: { label: '质子', q: 1.602e-19, m: 1.673e-27, sign: 1 },
  alpha: { label: 'α 粒子', q: 3.204e-19, m: 6.645e-27, sign: 1 },
};

export function particleOf(name) {
  return PARTICLES[name] ?? PARTICLES.proton;
}

/** 轨道半径 r = mv/(|q|B)（m） */
export function orbitRadius({ particle, speed, field }) {
  const { q, m } = particleOf(particle);
  return (m * speed) / (Math.abs(q) * field);
}

/** 周期 T = 2πm/(|q|B)（s）——与速率、半径无关 */
export function orbitPeriod({ particle, field }) {
  const { q, m } = particleOf(particle);
  return (2 * Math.PI * m) / (Math.abs(q) * field);
}

/** 回旋角频率 ω = |q|B/m（rad/s） */
export function angularFrequency({ particle, field }) {
  const { q, m } = particleOf(particle);
  return (Math.abs(q) * field) / m;
}

/** 洛伦兹力大小 F = |q|vB（N） */
export function lorentzForce({ particle, speed, field }) {
  const { q } = particleOf(particle);
  return Math.abs(q) * speed * field;
}

/** 向心加速度 a = v²/r = |q|vB/m（m/s²） */
export function centripetalAcceleration({ particle, speed, field }) {
  const { m } = particleOf(particle);
  return lorentzForce({ particle, speed, field }) / m;
}

/**
 * 圆心位置。取 B 沿 +z（垂直纸面向外），角速度 ω = −qB/m（带符号）。
 * 由 v = iω(p − c) 得 c = p + i·v/ω。
 */
export function orbitCenter({ x, y, vx, vy }, parameters) {
  const { q, m } = particleOf(parameters.particle);
  const omega = (-q * parameters.field) / m; // 带符号角速度
  return {
    x: x + -vy / omega,
    y: y + vx / omega,
    omega,
  };
}

/** 轨迹上某时刻的位置与速度（解析旋转） */
export function positionAt(t, initial, parameters) {
  const center = orbitCenter(initial, parameters);
  const dx = initial.x - center.x;
  const dy = initial.y - center.y;
  const angle = center.omega * t;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
    vx: -center.omega * (dx * sin + dy * cos),
    vy: center.omega * (dx * cos - dy * sin),
    center,
  };
}

/** 动画用的等效角速度：让一圈固定耗时 ANIM_PERIOD 秒，便于观察 */
export const ANIM_PERIOD = 2.6;

export function createLorentzState(parameters) {
  const { speed, direction } = parameters;
  const rad = (direction * Math.PI) / 180;
  return {
    t: 0,
    x: 0,
    y: 0,
    vx: speed * Math.cos(rad),
    vy: speed * Math.sin(rad),
  };
}

export function stepLorentz(state, parameters, dt) {
  state.t += dt;
  return state;
}

/** 当前时刻的位置（半径已归一化到 sceneRadius，供渲染层直接使用） */
export function normalizedPosition(state, parameters, sceneRadius) {
  const radius = orbitRadius(parameters);
  const scale = sceneRadius / radius;
  // 真实周期映射到 ANIM_PERIOD 秒一圈，只改时间尺度、不改轨迹形状
  const effective = state.t * (orbitPeriod(parameters) / ANIM_PERIOD);
  const point = positionAt(effective, state, parameters);
  return {
    x: point.x * scale,
    y: point.y * scale,
    vx: point.vx,
    vy: point.vy,
    centerX: point.center.x * scale,
    centerY: point.center.y * scale,
    radius: sceneRadius,
  };
}

/** 轨迹采样（归一化到 sceneRadius），用于画圆或圆弧 */
export function trajectorySamples(state, parameters, sceneRadius, count = 96) {
  const radius = orbitRadius(parameters);
  const scale = sceneRadius / radius;
  const points = [];
  const period = orbitPeriod(parameters);
  for (let i = 0; i <= count; i++) {
    const p = positionAt((i / count) * period, state, parameters);
    points.push({ x: p.x * scale, y: p.y * scale });
  }
  return points;
}

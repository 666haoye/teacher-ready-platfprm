/**
 * 平行板电容器与带电粒子在电场中的偏转（必修三 10.4 / 10.5）
 *
 * 上极板带正电、下极板带负电，板间为匀强电场 E = U/d，方向竖直向下。
 * 粒子以水平初速度 v₀ 沿中线射入，在板间做「类平抛」运动：
 *   横向匀速 x = v₀t，纵向匀加速 y = ½at²，a = |q|U/(m·d)
 * 若偏转量超过 d/2 则打在极板上，否则穿出后沿直线飞行。
 *
 * 纯函数内核，不依赖 DOM / Three.js。
 */

/** 电子 / 质子 / α 粒子的电荷量与质量（SI） */
export const PARTICLES = {
  electron: { label: '电子', q: 1.602e-19, m: 9.109e-31, symbol: 'e⁻' },
  proton: { label: '质子', q: 1.602e-19, m: 1.673e-27, symbol: 'p⁺' },
  alpha: { label: 'α 粒子', q: 3.204e-19, m: 6.645e-27, symbol: 'α' },
};

/** 动画：完成一次穿越固定耗时（秒），与真实飞行时间无关 */
export const TRANSIT_ANIM = 1.7;

export function particleOf(name) {
  return PARTICLES[name] ?? PARTICLES.electron;
}

/** 板间匀强场强 E = U/d（V/m） */
export function fieldStrength({ voltage, gap }) {
  return voltage / Math.max(gap, 1e-6);
}

/** 横向加速度大小 a = |q|U/(m·d)（m/s²） */
export function transverseAcceleration(parameters) {
  const { q, m } = particleOf(parameters.particle);
  return (q * fieldStrength(parameters)) / m;
}

/** 偏转量：沿 +y（向上）为正。上极板带正电，故正电荷向下偏 */
export function deflectionAt(x, parameters) {
  const { v0 } = parameters;
  const sign = parameters.particle === 'electron' ? 1 : -1; // 电子向上、正离子向下
  const t = x / v0;
  return sign * 0.5 * transverseAcceleration(parameters) * t * t;
}

/** 打到极板时的水平位置；不撞板返回 null */
export function plateHitX(parameters) {
  const a = transverseAcceleration(parameters);
  const halfGap = parameters.gap / 2;
  const x = parameters.v0 * Math.sqrt((2 * halfGap) / a);
  return x <= parameters.length ? x : null;
}

/** 刚好擦着极板边缘飞出时的临界电压 U_c = m·d²·v₀²/(q·L²) */
export function criticalVoltage(parameters) {
  const { q, m } = particleOf(parameters.particle);
  const { gap, length, v0 } = parameters;
  return (m * gap * gap * v0 * v0) / (q * length * length);
}

/**
 * 一次完整的偏转结果。
 * exit: 'through' 穿出 / 'hit' 打板
 */
export function flightResult(parameters) {
  const { gap, length, v0 } = parameters;
  const a = transverseAcceleration(parameters);
  const sign = parameters.particle === 'electron' ? 1 : -1;
  const hitX = plateHitX(parameters);

  if (hitX !== null) {
    const t = hitX / v0;
    return {
      exit: 'hit',
      hitX,
      flightTime: t,
      deflection: sign * (gap / 2),
      transverseSpeed: a * t,
      exitSpeed: Math.hypot(v0, a * t),
      exitAngle: (Math.atan2(a * t, v0) * 180) / Math.PI,
      travelled: hitX,
    };
  }

  const t = length / v0;
  const vy = a * t;
  return {
    exit: 'through',
    hitX: null,
    flightTime: t,
    deflection: sign * 0.5 * a * t * t,
    transverseSpeed: vy,
    exitSpeed: Math.hypot(v0, vy),
    exitAngle: (Math.atan2(vy, v0) * 180) / Math.PI,
    travelled: length,
  };
}

/** 轨迹采样：板间为抛物线，板外沿切线继续直线飞行 */
export function trajectoryPoints(parameters, count = 60) {
  const { gap, length, v0 } = parameters;
  const result = flightResult(parameters);
  const a = transverseAcceleration(parameters);
  const sign = parameters.particle === 'electron' ? 1 : -1;
  const points = [];

  const inField = result.exit === 'hit' ? result.hitX : length;
  for (let i = 0; i <= count; i++) {
    const x = (inField * i) / count;
    const t = x / v0;
    points.push({ x, y: sign * 0.5 * a * t * t, inField: true });
  }

  if (result.exit === 'through') {
    // 穿出后沿切线匀速直线：再走 0.6 倍板长
    const x0 = length;
    const y0 = sign * 0.5 * a * (length / v0) ** 2;
    const slope = (sign * a * (length / v0)) / v0;
    const extra = length * 0.6;
    for (let i = 1; i <= Math.round(count * 0.4); i++) {
      const x = x0 + (extra * i) / Math.round(count * 0.4);
      points.push({ x, y: y0 + slope * (x - x0), inField: false });
    }
  }

  return points;
}

export function createDeflectionState(parameters) {
  return { t: 0, progress: 0, x: 0, y: 0, vy: 0, done: false, result: flightResult(parameters) };
}

/**
 * 按动画时间推进。极板内横向位置线性增长、纵向按解析式给出，
 * 因此不存在积分误差，参数改变后曲线立即自洽；穿出极板后沿切线匀速直飞。
 */
export function stepDeflection(state, parameters, dt) {
  const { length, v0, gap } = parameters;
  const result = state.result;
  const a = transverseAcceleration(parameters);
  const sign = parameters.particle === 'electron' ? 1 : -1;

  state.t += dt;
  state.progress = Math.min(1.6, state.progress + dt / TRANSIT_ANIM);
  const p = Math.min(1, state.progress);

  if (result.exit === 'hit') {
    state.x = result.hitX * p;
    const t = state.x / v0;
    state.y = sign * Math.min(0.5 * a * t * t, gap / 2);
    state.vy = a * t;
  } else if (state.progress <= 1) {
    state.x = length * p;
    const t = state.x / v0;
    state.y = sign * 0.5 * a * t * t;
    state.vy = a * t;
  } else {
    // 出场后匀速直线：位置沿切线延长
    const tExit = length / v0;
    const yExit = sign * 0.5 * a * tExit * tExit;
    const slope = (sign * a * tExit) / v0;
    state.x = length * state.progress;
    state.y = yExit + slope * (state.x - length);
    state.vy = a * tExit;
  }

  state.done = state.progress >= 1.6;
  return state;
}

/** 偏转量换算成毫米，便于观测量显示 */
export function deflectionMm(parameters) {
  return flightResult(parameters).deflection * 1000;
}

/**
 * 有界磁场中的带电粒子（选择性必修二 1.3，物理内核为纯函数）
 *
 * 洛伦兹力恒垂直于速度 ⇒ 速率不变、只改变方向：
 *   r = mv/(|q|B)，T = 2πm/(|q|B)，ω = |q|B/m（与速率无关）
 * 场区外 B=0，粒子匀速直线；场区内做匀速圆周运动。
 * 教学上的「一定圆心、二定半径、三定时间」：圆心由入射速度垂线确定，
 * 半径由 r=mv/(qB) 确定，在场时间 t=θT/(2π) 由圆心角确定。
 *
 * 场景用归一化单位：令轨道半径 r=1、速率 v=1（单位/秒），
 * 于是角速度 ω=±1；磁场区域尺度 R/r = sizeRatio 直接作为场景半径。
 * 半径与场区尺度换算成米。在场时间用 t = φ/ω 换算成纳秒。
 *
 * 轨迹按解析入射点、圆弧和出射切线预计算成固定长度采样数组，
 * update 只按时间索引取值，避免逐步积分漂移，也保证渲染层不重建几何。
 */
export const PARTICLES = {
  proton: { label: '质子', q: 1.602e-19, m: 1.673e-27 },
  electron: { label: '电子', q: -1.602e-19, m: 9.109e-31 },
};

export const SAMPLE_COUNT = 600;
export const VISUAL_DURATION = 6;      // 整个过程映射到 6 秒便于观察
export const FIELD_HALF_HEIGHT = 2.5;  // 条带边界的竖直半高（场景单位）

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(value) ? value : lo));
const DEG = 180 / Math.PI;

/** 真实轨道半径 r = mv/(|q|B)（m），界面速率单位是 10⁶ m/s */
export function realOrbitRadius({ field, speed, charge }) {
  const p = PARTICLES[charge] ?? PARTICLES.proton;
  const B = Math.max(1e-9, field);
  const v = Math.max(1e-3, speed) * 1e6;
  return (p.m * v) / (Math.abs(p.q) * B);
}

/** 归一化角速度大小是 1，归一化时间（圆心角）乘以 1/ω 后得到真实时间。 */
export function nanosecondsPerRadian({ field, charge }) {
  const p = PARTICLES[charge] ?? PARTICLES.proton;
  return p.m * 1e9 / (Math.abs(p.q) * Math.max(1e-9, field));
}

/** 场景中的磁场区域尺度（以轨道半径 r 为单位） */
export function sceneRadius({ sizeRatio }) {
  return clamp(sizeRatio, 0.05, 10);
}

/** 边界判定：圆形区域 / 平行直线条带 */
export function insideField(x, y, parameters) {
  const R = sceneRadius(parameters);
  if (parameters.shape === 'strip') {
    return Math.abs(x) <= R / 2 + 1e-9 && Math.abs(y) <= FIELD_HALF_HEIGHT + 1e-9;
  }
  return x * x + y * y <= R * R + 1e-9;
}

/** 角速度符号：B 垂直纸面向外时，正电荷顺时针、负电荷逆时针 */
export function spinOf({ charge }) {
  return charge === 'electron' ? 1 : -1;
}

/**
 * 预计算一条粒子的完整轨迹。
 * 返回 positions(5×N：x,y,vx,vy,inside)、extras(2×N：累计真实在场时间 ns、当前弦长)
 * 与元数据（入射点、圆心、出射点、偏转角）。
 */
export function buildTrajectory(parameters, beamIndex = 0, beamCount = 1) {
  const R = sceneRadius(parameters);
  const spin = spinOf(parameters);
  const dt = VISUAL_DURATION / (SAMPLE_COUNT - 1);
  const spread = beamCount > 1 ? (beamIndex / (beamCount - 1) - 0.5) * 1.2 : 0;
  const incidence = clamp(parameters.incidence, -0.9, 0.9);
  const startX = -(R + 1.4);
  const y0 = incidence + spread;
  const isStrip = parameters.shape === 'strip';
  const intersects = Math.abs(y0) < (isStrip ? FIELD_HALF_HEIGHT : R);
  const entryX = intersects ? (isStrip ? -R / 2 : -Math.sqrt(R * R - y0 * y0)) : startX;
  const entryTime = intersects ? entryX - startX : Infinity;
  let turn = 0;
  if (intersects && isStrip) {
    const distanceToSide = FIELD_HALF_HEIGHT - spin * y0;
    const horizontalExit = R < 1 ? Math.asin(R) : Math.PI;
    const verticalExit = distanceToSide < 2 ? Math.acos(1 - distanceToSide) : Math.PI;
    turn = Math.min(horizontalExit, verticalExit);
  } else if (intersects) {
    // 把 (entryX+sinφ, y₀+spin·(1−cosφ)) 代入圆形边界，取第一次出射根。
    turn = 2 * Math.atan2(-entryX, 1 + spin * y0);
  }
  const exitTime = entryTime + turn;
  const exitX = entryX + Math.sin(turn);
  const exitY = y0 + spin * (1 - Math.cos(turn));
  const exitVx = Math.cos(turn);
  const exitVy = spin * Math.sin(turn);
  const timeScale = nanosecondsPerRadian(parameters);
  const entered = entryTime <= VISUAL_DURATION;
  const exited = exitTime <= VISUAL_DURATION;

  const positions = new Float32Array(SAMPLE_COUNT * 5);
  const extras = new Float32Array(SAMPLE_COUNT * 2);

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i * dt;
    const angle = Math.min(turn, Math.max(0, t - entryTime));
    const nowInside = t >= entryTime && t < exitTime;
    let x = startX + t;
    let y = y0;
    if (nowInside) {
      x = entryX + Math.sin(angle);
      y = y0 + spin * (1 - Math.cos(angle));
    } else if (t >= exitTime) {
      const outsideTime = t - exitTime;
      x = exitX + exitVx * outsideTime;
      y = exitY + exitVy * outsideTime;
    }
    const base = i * 5;
    positions[base] = x;
    positions[base + 1] = y;
    positions[base + 2] = Math.cos(angle);
    positions[base + 3] = spin * Math.sin(angle);
    positions[base + 4] = nowInside ? 1 : 0;
    extras[i * 2] = angle * timeScale;
    extras[i * 2 + 1] = 2 * Math.sin(angle / 2);
  }

  const deflection = exited ? Math.acos(clamp(exitVx, -1, 1)) * DEG : 0;
  return {
    positions,
    extras,
    entry: { x: entryX, y: y0 },
    center: { x: entryX, y: y0 + spin },
    exit: { x: exitX, y: exitY },
    exitVelocity: { x: exitVx, y: exitVy },
    deflection,
    chord: Math.hypot(exitX - entryX, exitY - y0),
    inFieldTime: extras[(SAMPLE_COUNT - 1) * 2],
    entered,
    exited,
  };
}

/** 当前时刻偏转角（度）：速度与入射方向 +x 的夹角 */
export function deflectionAt(vx) {
  return Math.acos(clamp(vx, -1, 1)) * DEG;
}

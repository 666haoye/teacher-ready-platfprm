/**
 * 打点计时器测速与测加速度（物理内核：纯函数，不依赖 three / DOM）
 *
 * Δt=1/f；v_n=(x_{n+1}−x_{n−1})/(2Δt)；a=(x_{n+1}−2x_n+x_{n−1})/Δt²
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
/** 参数键（供配置审计扫描）：frequency, acceleration, initialSpeed, dotCount */
export function parameterKeys() {
  return ['frequency', 'acceleration', 'initialSpeed', 'dotCount'];
}

export function dotPosition(time, { initialSpeed, acceleration }) {
  return initialSpeed * time + 0.5 * acceleration * time ** 2;
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const interval = 1 / Math.max(p.frequency, 1e-6);
  const totalDots = Math.max(3, Math.floor(p.dotCount));
  const latest = Math.min(Math.floor(tc / interval + 1e-9), totalDots - 1);
  const elapsed = latest * interval;
  const latestPosition = dotPosition(elapsed, p);
  const previous = dotPosition(Math.max(0, latest - 1) * interval, p);
  const ready = latest >= 2;
  const first = dotPosition(Math.max(0, latest - 2) * interval, p);
  const measuredSpeed = ready ? (latestPosition - first) / (2 * interval) : 0;
  const measuredAccel = ready ? (latestPosition - 2 * previous + first) / interval ** 2 : 0;
  const trueSpeed = p.initialSpeed + p.acceleration * Math.max(0, latest - 1) * interval;
  return {
    dotIndex: latest, dotPosition: latestPosition, measuredSpeed, trueSpeed,
    measuredAccel, interval, spacing: latestPosition - previous,
    speedError: ready ? measuredSpeed - trueSpeed : 0, totalDots, elapsed,
    measurementReady: Number(ready),
  };
}

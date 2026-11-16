/**
 * 频闪照片与匀变速判据（物理内核：纯函数，不依赖 three / DOM）
 *
 * Δt 恒定；x_n=v₀nΔt+½a(nΔt)²；Δx_n−Δx_{n−1}=aΔt² 恒定
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：strobeInterval, acceleration, initialSpeed, frameCount */
export function parameterKeys() {
  return ['strobeInterval', 'acceleration', 'initialSpeed', 'frameCount'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { strobeInterval, acceleration, initialSpeed, frameCount } = p;
  const dt = Math.max(strobeInterval, 1e-6), a = acceleration, v0 = initialSpeed;
  const N = Math.max(3, Math.floor(frameCount));
  const n = Math.min(Math.max(1, Math.floor(tc / dt) + 1), N - 1);
  const pos = (k) => v0 * k * dt + 0.5 * a * Math.pow(k * dt, 2);
  const spacing = pos(n) - pos(n - 1), prev = pos(n - 1) - pos(n - 2);
  return { frameIndex: n, position: pos(n), spacing,
    spacingDiff: spacing - prev, velocity: v0 + a * n * dt,
    acceleration: a, interval: dt, expectedDiff: a * dt * dt,
    displacement: pos(n), elapsed: n * dt };
}

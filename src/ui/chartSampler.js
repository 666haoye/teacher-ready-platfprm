/**
 * 图表数据采样器（纯逻辑，不依赖 DOM 与 Chart.js，可直接在 Node 中单测）。
 *
 * 图表本身完全由 models.json 的 `charts` 描述：
 *   { id, title, x: '观测量键', series: ['观测量键', ...], window?: 秒 }
 *
 * `x` 与 `series` 都必须是模型 getState() 已声明的观测量键（注册表会校验）。
 * 采样器只做三件事：写入 [x, y] 点、维护时间窗口、在时间轴回退时自动清空。
 * 数据数组以「原地 push」方式持有，Chart.js 的 dataset.data 直接引用同一数组，
 * 因此每帧不需要复制数据，也不需要重建 dataset。
 */

export class ChartSampler {
  constructor(spec, { maxPoints = 900 } = {}) {
    this.spec = spec;
    this.maxPoints = maxPoints;
    this.lastX = -Infinity;
    this.series = Object.fromEntries(spec.series.map((key) => [key, []]));
  }

  /**
   * 写入一帧观测量。时间轴回退（重置或切换参数）时自动清空，
   * 避免曲线出现回折；缺少有限数值时跳过该帧。
   */
  push(state) {
    const x = state?.[this.spec.x];
    if (!Number.isFinite(x)) return false;

    if (x < this.lastX) this.reset();
    // 同一时刻重复采样（暂停、单步、重复渲染）不产生重复点
    if (x <= this.lastX) return false;

    let written = false;
    for (const key of this.spec.series) {
      const y = state[key];
      if (!Number.isFinite(y)) continue;
      this.series[key].push({ x, y });
      written = true;
    }
    if (!written) return false;

    this.lastX = x;
    this.#trim();
    return true;
  }

  #trim() {
    const { window } = this.spec;
    for (const key of this.spec.series) {
      const points = this.series[key];
      if (window > 0) {
        // 滚动窗口：只保留最近 window 秒，周期运动才能看清波形
        const limit = this.lastX - window;
        let drop = 0;
        while (drop < points.length && points[drop].x < limit) drop++;
        if (drop > 0) points.splice(0, drop);
      }
      if (points.length > this.maxPoints) points.splice(0, points.length - this.maxPoints);
    }
  }

  reset() {
    for (const key of this.spec.series) this.series[key].length = 0;
    this.lastX = -Infinity;
  }

  get pointCount() {
    return this.series[this.spec.series[0]]?.length ?? 0;
  }
}

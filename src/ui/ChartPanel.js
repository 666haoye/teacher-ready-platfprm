import {
  Chart,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { ChartSampler } from './chartSampler.js';

Chart.register(LineController, LineElement, PointElement, LinearScale, Legend, Tooltip);

/** 未在配置里指定颜色时的回退色板（与球体 / 矢量配色保持一致） */
const FALLBACK_COLORS = ['#1e9e50', '#f07a24', '#3b82f6', '#8b5cf6'];

/**
 * 图表坞：把 models.json 里 declarative 的 `charts` 渲染成 Chart.js 折线图。
 *
 * 内存安全的三个关键点：
 *   1. mount() 先 unmount()，切换模型时旧的 Chart 实例一律 destroy()；
 *   2. 每次 mount 都重建 canvas —— destroy 过的 canvas 不再复用，避免 Chart 内部注册表残留；
 *   3. unmount() 清空 DOM，外部可用 ChartPanel.live 断言存活实例数。
 */
export class ChartPanel {
  /** 当前存活的 Chart 实例数（用于内存泄漏自检） */
  static live = 0;
  static created = 0;
  static destroyed = 0;

  constructor(container, { maxPoints = 900, updateInterval = 100 } = {}) {
    this.container = container;
    this.maxPoints = maxPoints;
    this.updateInterval = updateInterval;
    this.charts = [];
    this.samplers = [];
    this.labels = new Map();
    this.definition = null;
    this.lastUpdate = 0;
  }

  /** 根据模型定义重建全部图表；definition.charts 为空时等于 unmount() */
  mount(definition) {
    this.unmount();
    this.definition = definition ?? null;
    this.labels = new Map((definition?.observables ?? []).map((item) => [item.key, item]));
    this.container.innerHTML = '';

    for (const spec of definition?.charts ?? []) {
      const card = document.createElement('figure');
      card.className = 'chart-card';
      card.dataset.chartId = spec.id;

      const caption = document.createElement('figcaption');
      caption.className = 'chart-caption';
      caption.textContent = spec.title;

      // Chart.js 以 canvas 的父元素尺寸为准，这里给一个定高的包裹层
      const viewport = document.createElement('div');
      viewport.className = 'chart-viewport';
      const canvas = document.createElement('canvas');
      viewport.appendChild(canvas);

      card.append(caption, viewport);
      this.container.appendChild(card);

      const sampler = new ChartSampler(spec, { maxPoints: this.maxPoints });
      const chart = new Chart(canvas, this.#config(spec, sampler));

      ChartPanel.live++;
      ChartPanel.created++;
      this.charts.push(chart);
      this.samplers.push(sampler);
    }

    this.container.dataset.chartCount = String(this.charts.length);
  }

  unmount() {
    for (const chart of this.charts) {
      chart.destroy();
      ChartPanel.live--;
      ChartPanel.destroyed++;
    }
    this.charts = [];
    this.samplers = [];
    this.definition = null;
    this.container.innerHTML = '';
    this.container.dataset.chartCount = '0';
    this.lastUpdate = 0;
  }

  #config(spec, sampler) {
    const colors = spec.colors ?? FALLBACK_COLORS;
    const dashed = spec.dashed ?? [];
    const xLabel = this.labels.get(spec.x)?.label ?? spec.x;

    return {
      type: 'line',
      data: {
        datasets: spec.series.map((key, index) => {
          const observable = this.labels.get(key);
          return {
            label: observable?.label ?? key,
            // 直接引用采样器内部数组：push 就是曲线更新，无需拷贝
            data: sampler.series[key],
            borderColor: colors[index % colors.length],
            backgroundColor: colors[index % colors.length],
            borderWidth: 1.7,
            borderDash: dashed[index] ? [5, 3] : [],
            pointRadius: 0,
            pointHitRadius: 8,
            tension: 0,
            fill: false,
            spanGaps: true,
          };
        }),
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        normalized: true,
        parsing: false,
        // 图表快速切换时，Chart.js 的延时 resize 回调可能晚于 destroy。
        resizeDelay: 0,
        layout: { padding: { top: 2, right: 6, bottom: 0, left: 0 } },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: xLabel, font: { size: 8 }, color: '#98a2aa' },
            ticks: { font: { size: 8 }, color: '#9aa3ac', maxTicksLimit: 3, maxRotation: 0 },
            grid: { color: '#eef1f3', drawTicks: false },
            border: { color: '#e2e7ea' },
          },
          y: {
            title: { display: Boolean(spec.yLabel), text: spec.yLabel ?? '', font: { size: 8 }, color: '#98a2aa' },
            ticks: { font: { size: 8 }, color: '#9aa3ac', maxTicksLimit: 3 },
            grid: { color: '#eef1f3', drawTicks: false },
            border: { color: '#e2e7ea' },
          },
        },
        plugins: {
          legend: {
            display: spec.series.length > 1,
            position: 'top',
            align: 'end',
            labels: { boxWidth: 7, boxHeight: 7, padding: 6, font: { size: 8 }, color: '#7d8892', usePointStyle: true, pointStyle: 'line' },
          },
          tooltip: { enabled: false },
        },
      },
    };
  }

  /** 写入一帧观测量（由 App 在渲染回调里按 ~30 Hz 调用） */
  sample(state) {
    if (!this.charts.length || !state) return false;
    let written = false;
    for (const sampler of this.samplers) written = sampler.push(state) || written;
    return written;
  }

  /** 节流刷新曲线：Chart.js 重绘比数据集更新贵得多，10 Hz 足够课堂观看 */
  update(now = performance.now()) {
    if (!this.charts.length) return;
    if (now - this.lastUpdate < this.updateInterval) return;
    this.lastUpdate = now;
    for (const chart of this.charts) chart.update('none');
  }

  /** 清空全部曲线（参数变更 / 重新开始） */
  reset() {
    for (const sampler of this.samplers) sampler.reset();
    this.lastUpdate = 0;
    for (const chart of this.charts) chart.update('none');
  }

  /** 容器由隐藏切回可见时，Chart.js 需要重新测量尺寸 */
  resize() {
    for (const chart of this.charts) chart.resize();
  }

  destroy() {
    this.unmount();
    this.container = null;
  }
}

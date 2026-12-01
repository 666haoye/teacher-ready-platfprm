/**
 * 通用 SVG 科学坐标系（纯原生 DOM/SVG，零外部依赖）
 * 支持：网格、多系列曲线、理论虚线、曲线下面积阴影、散点、标注点、参考线与图例
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return [0, 1];
  }
  const span = max - min;
  const rawStep = span / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  let step = mag;
  if (norm > 5) step = 10 * mag;
  else if (norm > 2) step = 5 * mag;
  else if (norm > 1) step = 2 * mag;

  const start = Math.ceil(min / step) * step;
  const ticks = [];
  for (let v = start; v <= max + step * 1e-6; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(6)));
  }
  if (ticks.length < 2) return [min, max];
  return ticks;
}

function formatTick(v) {
  if (Math.abs(v) < 1e-10) return '0';
  if (Math.abs(v) >= 1000 || Math.abs(v) < 0.01) return v.toExponential(1);
  return Number(v.toFixed(2)).toString();
}

export function renderSciPlot(container, options = {}) {
  const {
    width = 640,
    height = 250,
    padding = { top: 24, right: 20, bottom: 38, left: 54 },
    xDomain = [0, 10],
    yDomain = [0, 10],
    xLabel = 'x',
    yLabel = 'y',
    series = [],
    vLines = [],
    hLines = [],
    markers = [],
    legend = [],
  } = options;

  const plotW = Math.max(40, width - padding.left - padding.right);
  const plotH = Math.max(40, height - padding.top - padding.bottom);
  const [xMin, xMax] = xDomain;
  const [yMin, yMax] = yDomain;
  const xSpan = xMax - xMin || 1;
  const ySpan = yMax - yMin || 1;

  const sx = (x) => padding.left + ((x - xMin) / xSpan) * plotW;
  const sy = (y) => padding.top + plotH - ((y - yMin) / ySpan) * plotH;

  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': `${yLabel} 随 ${xLabel} 变化图像`,
  });

  // 裁剪区域防越界
  const clipId = `plot-clip-${Math.random().toString(36).slice(2, 8)}`;
  const defs = el('defs');
  const clip = el('clipPath', { id: clipId });
  clip.append(el('rect', { x: padding.left, y: padding.top, width: plotW, height: plotH }));
  defs.append(clip);
  svg.append(defs);

  // 背景底板
  svg.append(el('rect', {
    x: padding.left,
    y: padding.top,
    width: plotW,
    height: plotH,
    fill: '#faf9f4',
    stroke: '#d8d4c7',
    'stroke-width': 1,
  }));

  // 网格与刻度
  const xTicks = niceTicks(xMin, xMax, 6);
  const yTicks = niceTicks(yMin, yMax, 5);
  for (const xv of xTicks) {
    const px = sx(xv);
    svg.append(el('line', {
      x1: px, y1: padding.top, x2: px, y2: padding.top + plotH,
      stroke: '#e6e2d6', 'stroke-width': 1,
    }));
    svg.append(el('text', {
      x: px, y: padding.top + plotH + 15,
      'text-anchor': 'middle', fill: '#6c7673', 'font-size': 11, 'font-family': 'var(--font-mono)',
    }, formatTick(xv)));
  }
  for (const yv of yTicks) {
    const py = sy(yv);
    svg.append(el('line', {
      x1: padding.left, y1: py, x2: padding.left + plotW, y2: py,
      stroke: '#e6e2d6', 'stroke-width': 1,
    }));
    svg.append(el('text', {
      x: padding.left - 7, y: py + 4,
      'text-anchor': 'end', fill: '#6c7673', 'font-size': 11, 'font-family': 'var(--font-mono)',
    }, formatTick(yv)));
  }

  // 零轴加粗
  if (yMin < 0 && yMax > 0) {
    const y0 = sy(0);
    svg.append(el('line', {
      x1: padding.left, y1: y0, x2: padding.left + plotW, y2: y0,
      stroke: '#8a9490', 'stroke-width': 1.2,
    }));
  }

  const content = el('g', { 'clip-path': `url(#${clipId})` });

  // 水平/垂直参考线
  for (const vl of vLines) {
    if (!Number.isFinite(vl.x)) continue;
    const px = sx(vl.x);
    content.append(el('line', {
      x1: px, y1: padding.top, x2: px, y2: padding.top + plotH,
      stroke: vl.color || '#b45309',
      'stroke-width': 1.2,
      'stroke-dasharray': vl.dash || '4 4',
    }));
    if (vl.label) {
      svg.append(el('text', {
        x: Math.min(padding.left + plotW - 6, Math.max(padding.left + 6, px + 4)),
        y: padding.top + 13,
        fill: vl.color || '#b45309',
        'font-size': 11,
        'font-weight': 600,
      }, vl.label));
    }
  }
  for (const hl of hLines) {
    if (!Number.isFinite(hl.y)) continue;
    const py = sy(hl.y);
    content.append(el('line', {
      x1: padding.left, y1: py, x2: padding.left + plotW, y2: py,
      stroke: hl.color || '#6c7673',
      'stroke-width': 1.1,
      'stroke-dasharray': hl.dash || '4 4',
    }));
  }

  // 数据系列
  for (const s of series) {
    const pts = (s.points ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
    if (!pts.length) continue;

    if (s.fill && pts.length >= 2) {
      const baseY = sy(Math.max(yMin, Math.min(yMax, s.baseline ?? 0)));
      const d = [
        `M ${sx(pts[0].x).toFixed(2)} ${baseY.toFixed(2)}`,
        ...pts.map((p) => `L ${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`),
        `L ${sx(pts[pts.length - 1].x).toFixed(2)} ${baseY.toFixed(2)}`,
        'Z',
      ].join(' ');
      content.append(el('path', {
        d,
        fill: s.fill,
        opacity: s.fillOpacity ?? 0.2,
      }));
    }

    if (s.type === 'scatter') {
      for (const p of pts) {
        content.append(el('circle', {
          cx: sx(p.x), cy: sy(p.y), r: s.radius ?? 3.5,
          fill: s.color || '#205749', stroke: '#ffffff', 'stroke-width': 1,
        }));
      }
    } else if (pts.length >= 2) {
      const d = pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`)
        .join(' ');
      content.append(el('path', {
        d,
        fill: 'none',
        stroke: s.color || '#205749',
        'stroke-width': s.width ?? 2.2,
        'stroke-dasharray': s.dash || null,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }));
    }
  }

  // 高亮标记点
  for (const m of markers) {
    if (!Number.isFinite(m?.x) || !Number.isFinite(m?.y)) continue;
    const px = sx(m.x);
    const py = sy(m.y);
    content.append(el('circle', {
      cx: px, cy: py, r: m.radius ?? 4.5,
      fill: m.color || '#1A2B4C', stroke: '#ffffff', 'stroke-width': 1.6,
    }));
  }

  svg.append(content);

  // 坐标轴标题
  svg.append(el('text', {
    x: padding.left + plotW / 2,
    y: height - 6,
    'text-anchor': 'middle',
    fill: '#1A2B4C',
    'font-size': 12,
    'font-weight': 600,
  }, xLabel));

  svg.append(el('text', {
    x: 15,
    y: padding.top + plotH / 2,
    'text-anchor': 'middle',
    fill: '#1A2B4C',
    'font-size': 12,
    'font-weight': 600,
    transform: `rotate(-90 15 ${padding.top + plotH / 2})`,
  }, yLabel));

  // 右上角图例
  if (legend.length) {
    let lx = padding.left + plotW;
    for (let i = legend.length - 1; i >= 0; i -= 1) {
      const item = legend[i];
      const textWidth = item.label.length * 10 + 24;
      lx -= textWidth;
      svg.append(el('line', {
        x1: lx, y1: 12, x2: lx + 14, y2: 12,
        stroke: item.color || '#205749',
        'stroke-width': 2.4,
        'stroke-dasharray': item.dash || null,
      }));
      svg.append(el('text', {
        x: lx + 18, y: 16,
        fill: '#4a5552', 'font-size': 11, 'font-weight': 600,
      }, item.label));
    }
  }

  container.replaceChildren(svg);
  return svg;
}

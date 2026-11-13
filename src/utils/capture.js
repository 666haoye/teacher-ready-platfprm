const FONT_STACK = "'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif";

function roundRectPath(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function fitText(context, text, maxWidth) {
  if (context.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && context.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

/**
 * 把 WebGL 画面 + 图表 + 标题信息合成为一张可下载的 PNG。
 *
 * 关键点：WebGL 画布用 `preserveDrawingBuffer: true` 创建，且调用方在截图前
 * 手动重绘过一帧，否则 `drawImage` 拿到的是被清空的缓冲区（黑屏 / 透明）。
 *
 * @returns {Promise<Blob>}
 */
export function composeSceneImage({
  glCanvas,
  charts = [],
  title = '物理演示',
  subtitle = '',
  meta = [],
  accent = '#0f766e',
  footer = '物理沙盒 · 高中力学 3D 演示',
}) {
  const OUT_W = 1600;
  const PAD = 44;
  const inner = OUT_W - PAD * 2;
  const ratio = glCanvas.height / Math.max(1, glCanvas.width);
  const stageH = Math.round(inner * Math.min(Math.max(ratio, 0.42), 0.86));
  const headerH = 120;
  const chartGap = charts.length ? 26 : 0;
  const chartH = charts.length ? 216 : 0;
  const footerH = 56;
  const outH = headerH + stageH + chartGap + chartH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = OUT_W;
  canvas.height = outH;
  const context = canvas.getContext('2d');
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // ── 背景：与界面一致的浅色竖向渐变 ─────────────────────────
  const background = context.createLinearGradient(0, 0, 0, outH);
  background.addColorStop(0, '#ffffff');
  background.addColorStop(0.55, '#f6f9fc');
  background.addColorStop(1, '#eaf0f7');
  context.fillStyle = background;
  context.fillRect(0, 0, OUT_W, outH);

  // 顶部品牌色细条
  const accentBar = context.createLinearGradient(0, 0, OUT_W, 0);
  accentBar.addColorStop(0, accent);
  accentBar.addColorStop(0.45, accent);
  accentBar.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = accentBar;
  context.fillRect(0, 0, OUT_W, 4);

  // ── 标题区 ────────────────────────────────────────────────
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#0f172a';
  context.font = `600 30px ${FONT_STACK}`;
  context.fillText(fitText(context, title, inner - 240), PAD, 58);

  if (subtitle) {
    context.fillStyle = '#64748b';
    context.font = `400 15px ${FONT_STACK}`;
    context.fillText(fitText(context, subtitle, inner - 240), PAD, 88);
  }

  context.textAlign = 'right';
  context.fillStyle = '#94a3b8';
  context.font = `500 13px ${FONT_STACK}`;
  meta.slice(0, 2).forEach((line, index) => {
    context.fillText(line, OUT_W - PAD, 52 + index * 22);
  });
  context.fillText(stamp, OUT_W - PAD, 52 + Math.min(meta.length, 2) * 22);

  // ── 3D 画面 ───────────────────────────────────────────────
  const stageX = PAD;
  const stageY = headerH;
  context.save();
  context.shadowColor = 'rgba(15, 23, 42, 0.20)';
  context.shadowBlur = 28;
  context.shadowOffsetY = 12;
  context.fillStyle = '#f2f6fb';
  roundRectPath(context, stageX, stageY, inner, stageH, 18);
  context.fill();
  context.restore();

  context.save();
  roundRectPath(context, stageX, stageY, inner, stageH, 18);
  context.clip();
  // 与 CSS 中的舞台渐变同色标，避免透明 WebGL 画布下方露白
  const stageGradient = context.createLinearGradient(0, stageY, 0, stageY + stageH);
  stageGradient.addColorStop(0, '#ffffff');
  stageGradient.addColorStop(0.5, '#f1f6fb');
  stageGradient.addColorStop(1, '#e2ebf4');
  context.fillStyle = stageGradient;
  context.fillRect(stageX, stageY, inner, stageH);
  try {
    context.drawImage(glCanvas, stageX, stageY, inner, stageH);
  } catch {
    /* WebGL 缓冲区被回收时保留渐变底，不影响其余排版 */
  }
  context.restore();

  context.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  context.lineWidth = 1;
  roundRectPath(context, stageX + 0.5, stageY + 0.5, inner - 1, stageH - 1, 18);
  context.stroke();

  // ── 图表卡片 ──────────────────────────────────────────────
  if (charts.length) {
    const gap = 18;
    const cardW = (inner - gap * (charts.length - 1)) / charts.length;
    const cardY = stageY + stageH + chartGap;
    charts.forEach((chart, index) => {
      const cardX = PAD + index * (cardW + gap);
      context.save();
      context.shadowColor = 'rgba(15, 23, 42, 0.08)';
      context.shadowBlur = 18;
      context.shadowOffsetY = 6;
      context.fillStyle = '#ffffff';
      roundRectPath(context, cardX, cardY, cardW, chartH, 14);
      context.fill();
      context.restore();

      context.strokeStyle = 'rgba(15, 23, 42, 0.06)';
      context.lineWidth = 1;
      roundRectPath(context, cardX + 0.5, cardY + 0.5, cardW - 1, chartH - 1, 14);
      context.stroke();

      context.textAlign = 'left';
      context.fillStyle = '#475569';
      context.font = `600 13px ${FONT_STACK}`;
      context.fillText(fitText(context, chart.title ?? '', cardW - 36), cardX + 18, cardY + 28);

      if (chart.canvas && chart.canvas.width > 0) {
        const boxX = cardX + 16;
        const boxY = cardY + 40;
        const boxW = cardW - 32;
        const boxH = chartH - 56;
        try {
          context.drawImage(chart.canvas, boxX, boxY, boxW, boxH);
        } catch {
          /* 图表尚未绘制时留空 */
        }
      }
    });
  }

  // ── 页脚 ─────────────────────────────────────────────────
  const footerY = headerH + stageH + chartGap + chartH + 30;
  context.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  context.beginPath();
  context.moveTo(PAD, footerY - 18);
  context.lineTo(OUT_W - PAD, footerY - 18);
  context.stroke();

  context.textAlign = 'left';
  context.fillStyle = '#94a3b8';
  context.font = `400 12px ${FONT_STACK}`;
  context.fillText(footer, PAD, footerY + 12);
  context.textAlign = 'right';
  context.fillText('physics-sandbox.local', OUT_W - PAD, footerY + 12);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('画面导出失败：浏览器未能生成 PNG'));
    }, 'image/png');
  });
}

/** 触发浏览器下载，并回收 objectURL */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

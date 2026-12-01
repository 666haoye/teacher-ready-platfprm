// 教师备课「导入已有 HTML 演示」弹窗与智能解析器
// - 支持电脑选择 .html/.htm 文件与微信扫码从手机上传（复用 /api/mobile-upload/sessions?kind=html）
// - 自动区分本平台导出的备课 HTML（完整还原原题与 sceneCode）与外部/自建单文件 HTML
// - 提供 compactSceneCodeForAi()：在二次修改传给大模型前自动剥离超大的内联 Three.js 压缩库，防止 Token 溢出

import {
  createMobileUploadSession,
  deleteMobileUploadImage,
  deleteMobileUploadSession,
  getMobileUploadImage,
  getMobileUploadSession,
} from '../services/mobileUpload.js';
import { mobileUploadBase } from '../ui/mobileUploadUrl.js';
import { parseHtmlBackup } from './htmlExport.js';
import { parsePrepFile } from './prepRecords.js';

const MAX_HTML_BYTES = 64 * 1024 * 1024;
const MAX_AI_SCENE_CODE_CHARS = 150_000;
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js';
const ORBIT_CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js';

/**
 * 在将已有 HTML 作为 previousSceneCode 发给后端 AI 二次修改前，
 * 自动把内联的巨大 Three.js / OrbitControls 压缩库替换为标准 CDN 占位标签（导出时会自动重新内联），
 * 避免 600KB+ 压缩库撑爆模型上下文。
 */
export function compactSceneCodeForAi(html) {
  if (typeof html !== 'string' || !html) return '';
  let strippedThree = false;
  let strippedOrbit = false;

  const compacted = html.replace(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi, (full, body) => {
    const len = body.length;
    if (len > 40_000 && (/threejs\.org\/license|THREE\.REVISION|WebGLRenderer/i.test(body))) {
      strippedThree = true;
      return `<script src="${THREE_CDN}"></script>`;
    }
    if (len > 8_000 && (/THREE\.OrbitControls|OrbitControls\s*=\s*function/i.test(body))) {
      strippedOrbit = true;
      return `<script src="${ORBIT_CDN}"></script>`;
    }
    return full;
  });

  if (compacted.length > MAX_AI_SCENE_CODE_CHARS) {
    throw new Error(
      `当前 HTML 业务代码体积过大（${Math.round(compacted.length / 1024)} KB，超出 AI 二次修改上限 150 KB），`
      + '请精简其中内联的大体积图片/音频或外部库后再尝试 AI 修改。',
    );
  }
  if (strippedThree || strippedOrbit) {
    console.info('[prep-html-import] 已自动折叠内联 Three.js 运行库后再送入 AI 二次修改');
  }
  return compacted;
}

/**
 * 解析上传的 HTML 文件：
 * - 若是本平台「教师备课」导出的文件，返回 { kind: 'record', record }
 * - 若是老师自建或外部生成的 HTML 演示，返回 { kind: 'html', title, dimension, sceneCode, fileName }
 */
export async function parseImportedHtmlFile(file) {
  if (!file || !/\.html?$/i.test(file.name) || !file.size || file.size > MAX_HTML_BYTES) {
    throw new Error('请选择不超过 64 MB 的 .html / .htm 文件。');
  }
  const rawHtml = await file.text();
  const cleanHtml = rawHtml.replace(/^\uFEFF/, '');
  if (!/^\s*(?:<!doctype\s+html\b[^>]*>\s*)?<html\b/i.test(cleanHtml) || cleanHtml.includes('\0')) {
    throw new Error('文件内容不是有效的 HTML 文档。');
  }

  // 1. 优先识别本平台导出的备课 HTML（避免把外层备份壳子当普通 HTML 套娃）
  if (/<meta\s+name="physics-prep-html"\s+content="1"\s*\/?\s*>/i.test(cleanHtml)) {
    const record = await parseHtmlBackup(file, parsePrepFile);
    return { kind: 'record', record, fileName: file.name };
  }

  // 2. 普通自建/外部单文件 HTML 演示
  const titleMatch = cleanHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const fallbackTitle = file.name.replace(/\.html?$/i, '').trim() || '导入的 HTML 演示';
  const title = (rawTitle || fallbackTitle).slice(0, 80);

  const is3D = /\bTHREE\b|WebGLRenderer|PerspectiveCamera|three\.min\.js/i.test(cleanHtml);
  const dimension = is3D ? '3D' : '2D';

  return {
    kind: 'html',
    title,
    dimension,
    sceneCode: cleanHtml,
    fileName: file.name,
  };
}

export class PrepHtmlImport {
  constructor({ onImport } = {}) {
    this.onImport = onImport || (() => {});
    this.sequence = 0;
    this.token = null;
    this.timer = null;

    this.dialog = document.createElement('dialog');
    this.dialog.className = 'prep-html-import-dialog';
    this.dialog.style.cssText = 'width:min(560px,94vw);border:1px solid #cfe0dd;border-radius:16px;padding:22px 24px;background:#ffffff;color:#15252b;box-shadow:0 24px 64px rgba(12,42,40,.18)';
    this.dialog.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px">
        <h2 style="margin:0;font-size:18px;color:#0f2428">导入已有 HTML 演示进行二次更改</h2>
        <button data-close type="button" style="border:1px solid #d5e2e0;background:#fff;border-radius:8px;padding:4px 10px;cursor:pointer;font:inherit">关闭</button>
      </div>
      <p style="margin:0 0 14px;font-size:13px;line-height:1.65;color:#556b70">
        支持导入您自己创建的单文件 HTML 演示，或本平台之前导出的备课 HTML。导入后将直接载入 1280×720 教学舞台，可立即使用 AI「修改场景」做二次增量调整并重新导出。
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <button data-pick type="button" class="prep-primary">电脑选择 HTML 文件</button>
        <button data-phone type="button" class="prep-secondary">微信扫码上传 HTML</button>
        <input data-file type="file" accept=".html,.htm,text/html" hidden />
      </div>
      <div data-phone-panel hidden style="margin:12px 0;padding:14px;border:1px solid #d8e7e4;border-radius:12px;background:#f7fbfa;text-align:center">
        <p data-status role="status" style="margin:0 0 8px;font-size:13px;color:#1b4d48"></p>
        <img data-qr alt="手机上传二维码" width="200" hidden style="display:block;margin:8px auto;border-radius:8px;border:1px solid #dfece9" />
        <label data-address-label hidden style="display:block;margin:8px 0;font-size:12px;color:#4a6164">
          电脑网络地址 <select data-address style="margin-left:6px;padding:4px 8px;border:1px solid #cfe0dd;border-radius:6px"></select>
        </label>
        <p data-expiry style="margin:6px 0 0;font-size:12px;color:#6b7f82"></p>
      </div>
      <p data-message role="status" style="margin:8px 0 0;font-size:13px;color:#0f6d65;min-height:1.4em"></p>
    `;
    document.body.append(this.dialog);

    this.q = (sel) => this.dialog.querySelector(sel);
    this.q('[data-close]').addEventListener('click', () => this.dialog.close());
    this.q('[data-pick]').addEventListener('click', () => this.q('[data-file]').click());
    this.q('[data-file]').addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) void this.handleFile(file);
    });
    this.q('[data-phone]').addEventListener('click', () => void this.startPhone());
    this.dialog.addEventListener('close', () => this.stopPhone());
  }

  show() {
    this.q('[data-message]').textContent = '';
    this.q('[data-message]').style.color = '#0f6d65';
    this.q('[data-phone-panel]').hidden = true;
    this.dialog.showModal();
  }

  async handleFile(file) {
    const msg = this.q('[data-message]');
    msg.style.color = '#0f6d65';
    msg.textContent = `正在解析「${file.name}」…`;
    try {
      const parsed = await parseImportedHtmlFile(file);
      await this.onImport(parsed);
      this.stopPhone();
      this.dialog.close();
    } catch (error) {
      msg.style.color = '#b9382c';
      msg.textContent = error?.message || '无法导入该 HTML 文件。';
    }
  }

  stopPhone() {
    this.sequence += 1;
    clearTimeout(this.timer);
    if (this.token) {
      void deleteMobileUploadSession(this.token).catch(() => {});
      this.token = null;
    }
  }

  async startPhone() {
    this.stopPhone();
    const seq = this.sequence;
    const panel = this.q('[data-phone-panel]');
    const status = this.q('[data-status]');
    const qr = this.q('[data-qr]');
    panel.hidden = false;
    qr.hidden = true;
    status.textContent = '正在创建手机上传会话…';
    try {
      const data = await createMobileUploadSession('html');
      if (seq !== this.sequence) {
        void deleteMobileUploadSession(data.pcToken).catch(() => {});
        return;
      }
      this.token = data.pcToken;
      const { base, addresses } = mobileUploadBase(data.baseUrl, window.location.origin, data.addresses);
      const select = this.q('[data-address]');
      select.replaceChildren();
      addresses.forEach((address) => select.add(new Option(address, address)));
      this.q('[data-address-label]').hidden = addresses.length < 2;
      const QRCode = await import('qrcode');
      const update = async () => {
        const origin = new URL(base);
        if (addresses.length) origin.hostname = select.value;
        const url = new URL('/mobile-upload.html?kind=html', origin);
        url.hash = data.mobileToken;
        const result = await QRCode.toDataURL(url.href, { width: 200, margin: 2, errorCorrectionLevel: 'M' });
        if (seq === this.sequence) {
          qr.src = result;
          qr.hidden = false;
        }
      };
      select.onchange = () => void update().catch(() => { status.textContent = '二维码生成失败，请重试。'; });
      await update();
      this.q('[data-expiry]').textContent = `有效期至 ${new Date(data.expiresAt).toLocaleTimeString('zh-CN')}`;
      status.textContent = '请使用微信扫一扫上传手机中的 HTML 演示文件。';
      this.pollPhone(seq);
    } catch (error) {
      if (seq === this.sequence) status.textContent = error.message || '创建会话失败。';
    }
  }

  async pollPhone(seq) {
    if (seq !== this.sequence || !this.token) return;
    const status = this.q('[data-status]');
    try {
      const data = await getMobileUploadSession(this.token);
      if (seq !== this.sequence) return;
      for (const id of data.images || []) {
        const blob = await getMobileUploadImage(this.token, id);
        if (seq !== this.sequence) return;
        await deleteMobileUploadImage(this.token, id).catch(() => {});
        await this.handleFile(new File([blob], '手机上传的演示.html', { type: 'text/html' }));
        return;
      }
      status.textContent = ({
        waiting: '请使用微信扫一扫上传手机中的 HTML 演示文件。',
        connected: '手机已连接，请选择要上传的 HTML 文件。',
        uploading: '文件正在上传…',
        finished: '手机已结束上传。',
      })[data.state] || '';
      if (data.state === 'finished' && !(data.images || []).length) return;
      this.timer = setTimeout(() => void this.pollPhone(seq), 1000);
    } catch (error) {
      if (seq !== this.sequence) return;
      status.textContent = error.status === 410
        ? '二维码已过期，请重新点击「微信扫码上传 HTML」。'
        : `接收失败：${error.message}，正在重试。`;
      if (error.status !== 410) this.timer = setTimeout(() => void this.pollPhone(seq), 3000);
    }
  }

  dispose() {
    this.stopPhone();
    this.dialog.remove();
  }
}

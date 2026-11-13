import { createMobileUploadSession, deleteMobileUploadSession, getMobileUploadSession, getMobileUploadImage, deleteMobileUploadImage } from '../services/mobileUpload.js';
import { mobileUploadBase } from './mobileUploadUrl.js';

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'self' blob: data:";
const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

export class HtmlDemoView {
  constructor() {
    this.dialog = document.createElement('dialog');
    this.dialog.style.cssText = 'width:min(1100px,95vw);max-height:94vh;border:1px solid #c9d8e8;border-radius:14px;padding:20px;background:#f7faff;color:#182b40';
    this.dialog.innerHTML = `<div style="display:flex;justify-content:space-between;gap:1em"><h2>打开已有 HTML 演示</h2><button data-close type="button">关闭</button></div>
      <p>选择 HTML 文件，或用微信扫码从手机上传。</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button data-pick type="button">电脑选择 HTML</button><button data-phone type="button">微信扫码上传</button><input data-file type="file" accept=".html,.htm,text/html" hidden></div>
      <div data-phone-panel hidden><p data-status role="status"></p><img data-qr alt="手机上传二维码" width="200" hidden><label data-address-label hidden>电脑网络地址 <select data-address></select></label><p data-expiry></p></div>
      <p data-message role="status"></p><iframe data-frame title="HTML 演示预览" sandbox="allow-scripts" referrerpolicy="no-referrer" style="width:100%;height:65vh;border:1px solid #c9d8e8;background:white" hidden></iframe>`;
    document.body.append(this.dialog);
    this.q = selector => this.dialog.querySelector(selector);
    this.q('[data-close]').onclick = () => this.dialog.close();
    this.q('[data-pick]').onclick = () => this.q('[data-file]').click();
    this.q('[data-file]').onchange = event => {
      const file = event.target.files?.[0]; event.target.value = '';
      if (file) this.openFile(file);
    };
    this.q('[data-phone]').onclick = () => this.startPhone();
    this.dialog.addEventListener('close', () => { this.stopPhone(); this.q('[data-frame]').removeAttribute('srcdoc'); this.q('[data-frame]').hidden = true; });
    this.sequence = 0;
  }

  show() { this.dialog.showModal(); }

  async openFile(file) {
    const message = this.q('[data-message]');
    try {
      if (!/\.html?$/i.test(file.name) || !file.size || file.size > 64 * 1024 * 1024) throw new Error('请选择不超过 64 MB 的 HTML 文件。');
      const html = await file.text();
      if (!/^\s*(?:<!doctype\s+html\b[^>]*>\s*)?<html\b/i.test(html.replace(/^\uFEFF/, '')) || html.includes('\0')) throw new Error('文件内容不是有效的 HTML。');
      const frame = this.q('[data-frame]');
      frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${escape(CSP)}"><meta name="referrer" content="no-referrer">${html}`;
      frame.hidden = false;
      message.textContent = `正在隔离预览：${file.name}。`;
    } catch (error) { message.textContent = error.message || '无法打开此文件。'; }
  }

  stopPhone() {
    this.sequence++;
    clearTimeout(this.timer);
    if (this.token) deleteMobileUploadSession(this.token);
    this.token = null;
  }

  async startPhone() {
    this.stopPhone();
    const sequence = this.sequence;
    const panel = this.q('[data-phone-panel]'), status = this.q('[data-status]'), qr = this.q('[data-qr]');
    panel.hidden = false; qr.hidden = true; status.textContent = '正在创建上传会话…';
    try {
      const data = await createMobileUploadSession('html');
      if (sequence !== this.sequence) { deleteMobileUploadSession(data.pcToken); return; }
      this.token = data.pcToken;
      const { base, addresses } = mobileUploadBase(data.baseUrl, window.location.origin, data.addresses);
      const select = this.q('[data-address]'); select.replaceChildren();
      addresses.forEach(address => select.add(new Option(address, address)));
      this.q('[data-address-label]').hidden = addresses.length < 2;
      const QRCode = await import('qrcode');
      const update = async () => {
        const origin = new URL(base); if (addresses.length) origin.hostname = select.value;
        const url = new URL('/mobile-upload.html?kind=html', origin); url.hash = data.mobileToken;
        const result = await QRCode.toDataURL(url.href, { width: 220, margin: 2, errorCorrectionLevel: 'M' });
        if (sequence === this.sequence) { qr.src = result; qr.hidden = false; }
      };
      select.onchange = () => update().catch(() => { status.textContent = '二维码生成失败，请重试。'; });
      await update();
      this.q('[data-expiry]').textContent = `有效期至 ${new Date(data.expiresAt).toLocaleTimeString('zh-CN')}`;
      status.textContent = '等待手机扫码。';
      this.pollPhone(sequence);
    } catch (error) { if (sequence === this.sequence) status.textContent = error.message || '创建会话失败。'; }
  }

  async pollPhone(sequence) {
    if (sequence !== this.sequence || !this.token) return;
    const status = this.q('[data-status]');
    try {
      const data = await getMobileUploadSession(this.token);
      if (sequence !== this.sequence) return;
      for (const id of data.images || []) {
        const blob = await getMobileUploadImage(this.token, id);
        if (sequence !== this.sequence) return;
        await this.openFile(new File([blob], '手机上传的演示.html', { type: 'text/html' }));
        await deleteMobileUploadImage(this.token, id);
      }
      status.textContent = ({ waiting: '等待手机扫码。', connected: '手机已连接，可以选择 HTML 文件。', uploading: '文件正在上传…', finished: '手机已结束上传。' })[data.state] || '';
      if (data.state === 'finished' && !(data.images || []).length) return;
      this.timer = setTimeout(() => this.pollPhone(sequence), 1000);
    } catch (error) {
      if (sequence !== this.sequence) return;
      status.textContent = error.status === 410 ? '二维码已过期，请重新点击微信扫码上传。' : `接收失败：${error.message}，正在重试。`;
      if (error.status !== 410) this.timer = setTimeout(() => this.pollPhone(sequence), 3000);
    }
  }
}

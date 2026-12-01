import { downloadBlob } from '../utils/capture.js';
import { exportPrepHtml, parseHtmlBackup } from './htmlExport.js';
import {
  deletePrepRecord, importPrepRecord, listPrepRecords,
  parsePrepFile, prepStorageError, readPrepRecord,
} from './prepRecords.js';

const dateLabel = value => new Date(value).toLocaleString('zh-CN', { hour12: false });

export class PrepRecordsView {
  constructor(host, toggle, { onOpen, onDelete }) {
    this.host = host;
    this.toggle = toggle;
    this.onOpen = onOpen;
    this.onDelete = onDelete;
    this.records = [];
    this.busy = false;
    host.innerHTML = `
      <div class="prep-card-head">
        <div><h2>本地备课记录</h2><p class="prep-inline-note" data-count>正在读取记录…</p></div>
        <button class="prep-text-button" type="button" data-close>收起</button>
      </div>
      <div class="prep-record-tools">
        <label class="prep-field"><span>搜索记录</span><input type="search" placeholder="标题、题目或演示名称" data-search /></label>
        <button class="prep-secondary" type="button" data-import>导入备课 HTML</button>
        <input class="prep-file" type="file" accept=".html,.htm,.json,text/html,application/json" data-file />
      </div>
      <p class="prep-inline-note">文件包含题目图片和演示数据。请导入来自可信来源的文件。</p>
      <p class="prep-record-status" role="status" data-status></p>
      <ul class="prep-record-list" data-list></ul>`;
    const q = selector => host.querySelector(selector);
    this.count = q('[data-count]');
    this.list = q('[data-list]');
    this.search = q('[data-search]');
    this.status = q('[data-status]');
    this.file = q('[data-file]');
    this.importButton = q('[data-import]');
    toggle?.addEventListener('click', () => host.hidden ? this.show() : this.hide());
    q('[data-close]').addEventListener('click', () => { this.hide(); toggle?.focus(); });
    this.search.addEventListener('input', () => this.renderList());
    this.importButton.addEventListener('click', () => this.file.click());
    this.file.addEventListener('change', () => {
      const file = this.file.files?.[0];
      this.file.value = '';
      if (file) this.perform('正在检查备课文件…', () => this.importFile(file));
    });
  }

  show() {
    this.host.hidden = false;
    this.toggle?.setAttribute('aria-expanded', 'true');
    this.host.scrollIntoView({ block: 'start' });
    if (!this.busy) this.refresh();
  }

  hide() {
    this.host.hidden = true;
    this.toggle?.setAttribute('aria-expanded', 'false');
  }

  setStatus(message, error = false) {
    this.status.textContent = message;
    this.status.classList.toggle('is-error', error);
  }

  async refresh() {
    const request = this.refreshRequest = (this.refreshRequest || 0) + 1;
    try {
      const records = await listPrepRecords();
      if (request !== this.refreshRequest) return;
      this.records = records;
      this.count.textContent = `共 ${records.length} 条 · 按最近修改排序`;
      if (this.toggle) this.toggle.textContent = `备课记录（${records.length}）`;
      this.renderList();
      if (this.readError) this.setStatus('');
      this.readError = false;
    } catch (error) {
      if (request !== this.refreshRequest) return;
      this.count.textContent = '暂时无法读取记录';
      this.setStatus(prepStorageError(error), true);
      this.readError = true;
    }
  }

  renderList() {
    const term = this.search.value.trim().toLocaleLowerCase();
    const matches = this.records.filter(record =>
      [record.title, record.questionText, record.name].some(value => value.toLocaleLowerCase().includes(term)));
    this.list.replaceChildren();
    for (const record of matches) {
      const row = document.createElement('li');
      row.innerHTML = '<div class="prep-record-copy"><strong></strong><span></span><small></small></div>';
      row.querySelector('strong').textContent = record.title;
      const scheme = record.kind === 'model' ? '已有模型' : 'AI 生成';
      row.querySelector('span').textContent = [record.dimension, scheme, record.name].filter(Boolean).join(' · ');
      row.querySelector('small').textContent = `创建 ${dateLabel(record.createdAt)} · 修改 ${dateLabel(record.modifiedAt)}`;
      const actions = document.createElement('div');
      actions.className = 'prep-record-actions';
      const button = (label, handler) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'prep-secondary';
        element.textContent = label;
        element.disabled = this.busy;
        element.addEventListener('click', handler);
        actions.append(element);
      };
      button('打开', () => this.perform('正在打开备课…', async () => {
        const saved = await this.getRecord(record.id);
        if (await this.onOpen(saved)) this.hide();
        this.setStatus('');
      }));
      button('导出 HTML 演示', () => this.perform('正在打包 HTML 演示及运行依赖…', async () => {
        const saved = await this.getRecord(record.id);
        const filename = saved.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 80);
        downloadBlob(await exportPrepHtml(saved), `${filename}.html`);
        this.setStatus('已交给浏览器下载。');
      }));
      button('删除', () => {
        if (!window.confirm(`确认永久删除「${record.title}」及其图片和演示数据？`)) return;
        this.perform('正在删除备课…', async () => {
          await deletePrepRecord(record.id);
          this.onDelete(record.id);
          this.setStatus('已删除。');
          await this.refresh();
        });
      });
      row.append(actions);
      this.list.append(row);
    }
    if (!matches.length) {
      const empty = document.createElement('li');
      empty.className = 'prep-inline-note';
      empty.textContent = term ? '没有符合搜索条件的记录。' : '还没有备课记录。';
      this.list.append(empty);
    }
  }

  async getRecord(id) {
    const record = await readPrepRecord(id);
    if (record) return record;
    await this.refresh();
    throw new Error('这条记录已删除。');
  }

  async perform(message, action) {
    if (this.busy) return;
    this.busy = true;
    this.importButton.disabled = true;
    this.list.querySelectorAll('button').forEach(button => { button.disabled = true; });
    this.setStatus(message);
    try { await action(); }
    catch (error) { this.setStatus(prepStorageError(error), true); }
    finally {
      this.busy = false;
      this.importButton.disabled = false;
      this.list.querySelectorAll('button').forEach(button => { button.disabled = false; });
    }
  }

  async importFile(file) {
    const record = /\.html?$/i.test(file.name) ? await parseHtmlBackup(file, parsePrepFile) : await parsePrepFile(file);
    try {
      await importPrepRecord(record);
    } catch (error) {
      if (error.name !== 'ConstraintError') throw error;
      if (!window.confirm(`已存在相同编号的备课记录。是否将「${record.title}」导入为独立副本？`)) {
        this.setStatus('已取消导入，原有记录保留。');
        return;
      }
      await importPrepRecord(record, true);
    }
    this.search.value = '';
    this.setStatus(`已导入「${record.title}」。点击“打开”可继续备课。`);
    await this.refresh();
  }
}

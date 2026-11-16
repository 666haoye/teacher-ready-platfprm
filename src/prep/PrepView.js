import './prep.css';
import { PrepDemo } from './PrepDemo.js';
import { PrepRecordsView } from './PrepRecordsView.js';
import { newPrepId, prepStorageError, savePrepRecord, validatePrepRecord } from './prepRecords.js';
import { GENERATION_LABELS, PrepTasks, latestAttempt, taskPhase, taskTitle } from './PrepTasks.js';
import { recognizePaper, DEFAULT_VISION_TIMEOUT_MS } from '../services/vision.js';
import { structureRecognition } from '../vision/structure.js';
import {
  createMobileUploadSession,
  getMobileUploadSession,
  deleteMobileUploadSession,
  getMobileUploadImage,
  deleteMobileUploadImage,
} from '../services/mobileUpload.js';
import { mobileUploadBase } from '../ui/mobileUploadUrl.js';
import { exportPrepHtml } from './htmlExport.js';
import { downloadBlob } from '../utils/capture.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VISION_TIMEOUT_MS = DEFAULT_VISION_TIMEOUT_MS;
const PHONE_POLL_MS = 1000;
const PHONE_RETRY_MS = 3000;

const STEPS = [
  { id: 1, title: '上传题目', note: 'PC 图片 / 微信扫码' },
  { id: 2, title: 'AI 识图与确认', note: '真实 Qwen · 可编辑' },
  { id: 3, title: '选择演示方案', note: '已有模型 / AI 生成 · T4' },
  { id: 4, title: '预览与保存', note: '本地 IndexedDB · T5' },
];

const clone = (value) => JSON.parse(JSON.stringify(value));
const esc = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function seconds(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms > 0 && ms < 100) return '< 0.1 s';
  return `${(ms / 1000).toFixed(1)} s`;
}

function bytes(value) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`;
}

function timeLabel(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function blankQuantity() {
  return { symbol: '', value: '', unit: '', context: '' };
}

function baselineFrom(structured) {
  const normalized = structured.questionText?.normalized || '';
  return {
    questionText: normalized,
    quantities: (structured.quantities || []).map((q) => ({
      symbol: q.symbol || '',
      value: q.value === undefined || q.value === null ? '' : String(q.value),
      unit: q.unit || '',
      context: q.context || '',
    })),
    objects: (structured.objects || []).map((o) => ({ name: o.name || '', context: o.context || '' })),
    motionConditions: (structured.motionConditions || []).map((c) => ({ text: c.text || '', keywords: [...(c.keywords || [])] })),
    geometryRelations: (structured.geometryRelations || []).map((c) => ({ text: c.text || '', keywords: [...(c.keywords || [])] })),
  };
}

function cleanDraft(draft) {
  const clean = clone(draft);
  clean.questionText = clean.questionText.trim();
  clean.quantities = clean.quantities
    .map((q) => ({ symbol: q.symbol.trim(), value: q.value.trim(), unit: q.unit.trim(), context: q.context || '' }))
    .filter((q) => q.symbol || q.value || q.unit || q.context);
  clean.objects = clean.objects.map((o) => ({ name: o.name.trim(), context: o.context || '' })).filter((o) => o.name);
  for (const key of ['motionConditions', 'geometryRelations']) {
    clean[key] = clean[key]
      .map((c) => ({ text: c.text.trim(), keywords: [...(c.keywords || [])] }))
      .filter((c) => c.text);
  }
  return clean;
}

function unitList(draft) {
  return [...new Set(draft.quantities.map((q) => q.unit.trim()).filter(Boolean))];
}

export class PrepView {
  constructor(container, { onHome, definitions, onOpenModel } = {}) {
    this.container = container;
    this.onHome = onHome || (() => {});
    this.imagePreviewUrl = '';
    this.tasks = new PrepTasks(task => {
      if (task === this.task) this.updateStepStates();
      this.renderTasks();
    });
    this.recognitionRequests = new Map();
    this.savingRecords = new Set();
    this.listeners = new AbortController();
    this.phone = {
      sequence: 0,
      token: null,
      timer: null,
      received: new Map(),
      addresses: [],
      base: null,
    };
    this.render();
    this.cache();
    this.bind();
    this.records = new PrepRecordsView(this.el.records, this.el.recordsToggle, {
      onOpen: record => this.openRecord(record),
      onDelete: id => {
        for (const task of this.tasks.tasks.values()) {
          if (task.record?.id !== id) continue;
          task.record = null;
          task.recordMessage = '';
          task.recordError = false;
          this.tasks.change(task);
        }
      },
    });
    this.demo = new PrepDemo(this.container.querySelector('#prep-demo'), {
      definitions, onOpenModel, tasks: this.tasks, onChange: task => this.tasks.change(task),
      onGenerate: () => this.prepareInitialGeneration(),
    });
    const demoHost = this.container.querySelector('#prep-demo');
    const operations = document.createElement('div');
    operations.className = 'prep-operation-column';
    const preview = document.createElement('div');
    preview.className = 'prep-preview-column';
    const result = demoHost.querySelector('#prep-demo-result');
    const modification = result.querySelector('.prep-field');
    const previewChoice = demoHost.querySelector('#prep-preview-choice');
    const previewStatus = demoHost.querySelector('#prep-demo-status');
    for (const node of [...demoHost.childNodes]) {
      if (node === result || node === previewChoice || node === previewStatus) continue;
      operations.append(node);
    }
    operations.prepend(this.container.querySelector('.prep-workbench'), this.el.editor);
    operations.append(modification, this.el.savePanel);
    preview.innerHTML = '<h2>演示预览</h2>';
    preview.append(previewChoice, previewStatus, result);
    demoHost.append(operations, preview);
  }

  get image() { return this.task?.image?.blob; }
  get recognition() { return this.task?.recognition ?? { status: 'idle' }; }
  get original() { return this.task?.original; }
  get draft() { return this.task?.draft; }
  get confirmed() { return Boolean(this.task?.confirmationValid); }
  get lastConfirmed() { return this.task?.confirmed; }

  render() {
    this.container.innerHTML = `
      <div class="prep-shell">
        <header class="prep-topbar">
          <div class="prep-brand">
            <span class="prep-mark">P</span>
            <div><strong>教师备课工作台</strong><small>物理沙盒 · 备课模式</small></div>
          </div>
          <div class="prep-top-actions">
            <button type="button" class="prep-secondary" id="prep-top-save">保存备课</button>
            <button type="button" class="prep-secondary" id="prep-top-export">导出 HTML</button>
            <button type="button" class="prep-secondary" id="prep-records-toggle" aria-controls="prep-records" aria-expanded="false">备课记录</button>
            <button type="button" class="prep-ghost" data-action="home">← 返回模型广场</button>
          </div>
        </header>

        <main class="prep-main">
          <section class="prep-hero">
            <h1>备课工作台</h1>
            <p class="prep-lead">上传题目、核对识图结果，再选择演示。AI 生成期间可继续准备其他题目。</p>
          </section>

          <section class="prep-card prep-records" aria-label="备课任务">
            <div class="prep-card-head"><h2>备课任务</h2><button type="button" class="prep-primary" id="prep-task-new" disabled>新建备课</button></div>
            <p class="prep-record-status" id="prep-task-status" role="status">正在读取任务…</p>
            <ul class="prep-record-list prep-task-list" id="prep-task-list"></ul>
          </section>

          <ol class="prep-steps" aria-label="备课流程">
            ${STEPS.map((step) => `
              <li class="prep-step" data-step="${step.id}">
                <span class="prep-step-no">${String(step.id).padStart(2, '0')}</span>
                <span class="prep-step-copy"><strong>${step.title}</strong><small>${step.note}</small></span>
              </li>`).join('')}
          </ol>

          <section class="prep-card prep-records" id="prep-records" aria-label="本地备课记录" hidden></section>

          <div id="prep-active-task" hidden>
          <div class="prep-workbench">
            <section class="prep-card prep-intake" aria-label="上传题目">
              <div class="prep-card-head">
                <div><span class="prep-kicker">初始演示生成</span><h2>上传题目与文字描述</h2></div>
                <span class="prep-tag" id="prep-upload-tag">等待图片</span>
              </div>

              <label class="prep-field prep-description"><span>文字描述物理情境（可与图片同时使用）</span><textarea id="prep-description" rows="4" placeholder="请输入题目内容或物理情境"></textarea></label>
              <input id="prep-file" class="prep-file" type="file" accept="image/jpeg,image/png,image/webp" />
              <div class="prep-dropzone" id="prep-dropzone" role="button" tabindex="0" aria-label="点击选择或拖入题目图片">
                <div class="prep-drop-empty" id="prep-drop-empty">
                  <span class="prep-drop-icon">↑</span>
                  <strong>点击选择题目图片</strong>
                  <p>支持 JPEG / PNG / WebP，不超过 10 MB；也可以直接拖入或粘贴图片。</p>
                </div>
                <div class="prep-preview" id="prep-preview" hidden>
                  <img id="prep-image" alt="当前题目图片预览" />
                  <div class="prep-preview-meta">
                    <strong id="prep-image-name">题目图片</strong>
                    <span id="prep-image-size"></span>
                    <span id="prep-image-source"></span>
                  </div>
                </div>
              </div>

              <div class="prep-upload-status" id="prep-upload-status" role="status" aria-live="polite">尚未选择图片。</div>
              <div class="prep-error" id="prep-upload-error" role="alert" hidden></div>

              <div class="prep-upload-actions">
                <button type="button" class="prep-primary" id="prep-pick">选择图片</button>
                <button type="button" class="prep-secondary" id="prep-phone-toggle">手机扫码上传</button>
                <button type="button" class="prep-text-button" id="prep-clear" hidden>清除图片</button>
              </div>

              <div class="prep-phone" id="prep-phone" hidden>
                <div class="prep-phone-head">
                  <strong>微信扫码 / 手机拍照</strong>
                  <button type="button" class="prep-text-button" id="prep-phone-cancel">取消</button>
                </div>
                <div class="prep-phone-body">
                  <div class="prep-qr-wrap"><img id="prep-qr" alt="手机上传二维码" hidden /><span id="prep-qr-empty">正在生成二维码…</span></div>
                  <div class="prep-phone-copy">
                    <p id="prep-phone-status" role="status">正在创建上传会话…</p>
                    <p id="prep-phone-expiry" class="prep-phone-expiry"></p>
                    <label id="prep-address-label" class="prep-address-label" hidden>电脑网络地址
                      <select id="prep-address"></select>
                    </label>
                    <p class="prep-phone-hint">手机与电脑需能互相访问。连续上传的题目可在备课任务中分别打开。</p>
                    <button type="button" class="prep-secondary" id="prep-phone-retry" hidden>重新生成二维码</button>
                  </div>
                </div>
              </div>

              <p class="prep-inline-note">图片上传后自动识图；扫码会话与原有 AI 现场生成互不影响。</p>
            </section>

            <section class="prep-card prep-recognize" aria-label="真实识图">
              <div class="prep-card-head">
                <div><span class="prep-kicker">STEP 02</span><h2>AI 识图与确认</h2></div>
                <span class="prep-tag" id="prep-recognize-tag">未开始</span>
              </div>

              <div class="prep-recognize-state" id="prep-recognize-state" data-state="idle">
                <span class="prep-state-dot"></span>
                <div><strong id="prep-recognize-title">尚未识别</strong><p id="prep-recognize-copy">上传题目图片后自动识图，完成后请教师核对确认。</p></div>
              </div>

              <dl class="prep-metrics" id="prep-metrics" hidden>
                <div><dt>HTTP</dt><dd id="prep-metric-http">—</dd></div>
                <div><dt>耗时</dt><dd id="prep-metric-time">—</dd></div>
                <div><dt>响应大小</dt><dd id="prep-metric-bytes">—</dd></div>
                <div><dt>run_id</dt><dd id="prep-metric-run">—</dd></div>
              </dl>

              <div class="prep-recognize-actions">
                <button type="button" class="prep-primary" id="prep-recognize" hidden disabled>开始识图</button>
                <button type="button" class="prep-text-button" id="prep-cancel-recognize" hidden>取消识图</button>
              </div>

              <div class="prep-error" id="prep-recognize-error" role="alert" hidden>
                <strong id="prep-error-title">识图失败</strong>
                <p id="prep-error-copy"></p>
                <button type="button" class="prep-secondary" id="prep-recognize-retry">重试识图</button>
              </div>

              <details class="prep-raw" id="prep-raw-details" hidden>
                <summary>查看 Qwen 原始响应</summary>
                <pre id="prep-raw"></pre>
              </details>

              <p class="prep-inline-note">识图结果只是原文证据，不是物理语义理解；原文没有的信息不会自动补全。</p>
            </section>
          </div>

          <section class="prep-card prep-editor" id="prep-editor" aria-label="题目与物理信息确认" hidden>
            <div class="prep-card-head prep-editor-head">
              <div><span class="prep-kicker">TEACHER CHECK</span><h2>题目与物理信息确认</h2></div>
              <span class="prep-tag" id="prep-editor-badge">AI 已识别 · 待确认</span>
            </div>

            <div class="prep-editor-tabs" role="tablist" aria-label="识图结果视图">
              <button type="button" class="prep-tab is-active" data-tab="edit" role="tab" aria-selected="true">题目文字</button>
              <button type="button" class="prep-tab" data-tab="original" role="tab" aria-selected="false">AI 原始结果</button>
            </div>

            <div class="prep-pane" id="prep-pane-edit" role="tabpanel">
              <label class="prep-field">
                <span>题目文字 <small>可修改识别错误的文字；原始识图结果仍保留在“AI 原始结果”中</small></span>
                <textarea id="prep-question-text" rows="5" spellcheck="false"></textarea>
              </label>

              <div class="prep-pane-actions">
                <button hidden type="button" class="prep-secondary" id="prep-reextract">按当前题文重新抽取</button>
                <button type="button" class="prep-text-button" id="prep-restore">恢复 AI 原始结果</button>
              </div>

              <div hidden><section class="prep-field-group" aria-label="物理量">
                <div class="prep-group-head"><h3>物理量</h3><button type="button" class="prep-text-button" data-add="quantity">+ 添加物理量</button></div>
                <div class="prep-table-wrap">
                  <table class="prep-table">
                    <thead><tr><th>符号</th><th>数值</th><th>单位</th><th>原文上下文</th><th></th></tr></thead>
                    <tbody id="prep-quantities"></tbody>
                  </table>
                </div>
                <div class="prep-units" id="prep-units"></div>
              </section>

              <section class="prep-field-group" aria-label="涉及物体">
                <div class="prep-group-head"><h3>涉及物体</h3><button type="button" class="prep-text-button" data-add="object">+ 添加物体</button></div>
                <div class="prep-list" id="prep-objects"></div>
              </section>

              <section class="prep-field-group" aria-label="运动条件">
                <div class="prep-group-head"><h3>运动状态与条件</h3><button type="button" class="prep-text-button" data-add="motion">+ 添加条件</button></div>
                <div class="prep-list" id="prep-motion"></div>
              </section>

              <section class="prep-field-group" aria-label="几何关系">
                <div class="prep-group-head"><h3>几何关系</h3><button type="button" class="prep-text-button" data-add="geometry">+ 添加几何关系</button></div>
                <div class="prep-list" id="prep-geometry"></div>
              </section>

              <p class="prep-unknown-summary" id="prep-unknown-summary"></p></div>
            </div>

            <div class="prep-pane" id="prep-pane-original" role="tabpanel" hidden>
              <h3 class="prep-original-title">Qwen 返回的题目原文</h3>
              <pre class="prep-original" id="prep-original-question"></pre>
              <h3 class="prep-original-title">本次识图的结构化快照</h3>
              <pre class="prep-original" id="prep-original-structured"></pre>
              <p class="prep-inline-note">该快照用于核对教师修改。对本题重新识图后会更新。</p>
            </div>

            <div class="prep-confirm-bar">
              <div class="prep-confirm-copy">
                <strong id="prep-edit-state">AI 已识别 · 待教师确认</strong>
                <p id="prep-confirm-note">请核对并确认题目文字。</p>
              </div>
              <button type="button" class="prep-primary prep-confirm" id="prep-confirm">确认题目信息</button>
            </div>
            <div class="prep-confirmed" id="prep-confirmed" hidden>
              <strong>教师已确认，可以选择演示方案</strong>
              <p id="prep-confirmed-copy"></p>
              <p class="prep-inline-note">若继续修改，确认状态会失效并要求重新确认。</p>
            </div>
          </section>

          <section class="prep-card" id="prep-demo" hidden></section>

          <section class="prep-card prep-save" id="prep-save" aria-label="保存备课">
            <div class="prep-card-head"><div><span class="prep-kicker">STEP 04</span><h2>保存备课</h2></div></div>
            <div class="prep-record-tools">
              <label class="prep-field"><span>备课标题</span><input type="text" id="prep-record-title" maxlength="120" /></label>
              <button type="button" class="prep-primary" id="prep-save-button" disabled>保存备课</button>
              <button type="button" class="prep-secondary" id="prep-save-copy" hidden>另存为新记录</button>
            </div>
            <p class="prep-inline-note" id="prep-task-save-state"></p>
            <p class="prep-inline-note" id="prep-save-hint"></p>
            <p class="prep-record-status" id="prep-save-status" role="status"></p>
          </section>

          </div>
        </main>
      </div>`;
  }

  cache() {
    const q = (selector) => this.container.querySelector(selector);
    this.el = {
      steps: q('.prep-steps'),
      activeTask: q('#prep-active-task'),
      taskNew: q('#prep-task-new'),
      taskStatus: q('#prep-task-status'),
      taskList: q('#prep-task-list'),
      recordsToggle: q('#prep-records-toggle'),
      records: q('#prep-records'),
      savePanel: q('#prep-save'),
      title: q('#prep-record-title'),
      save: q('#prep-save-button'),
      saveCopy: q('#prep-save-copy'),
      saveHint: q('#prep-save-hint'),
      taskSaveState: q('#prep-task-save-state'),
      saveStatus: q('#prep-save-status'),
      file: q('#prep-file'),
      dropzone: q('#prep-dropzone'),
      dropEmpty: q('#prep-drop-empty'),
      preview: q('#prep-preview'),
      image: q('#prep-image'),
      imageName: q('#prep-image-name'),
      imageSize: q('#prep-image-size'),
      imageSource: q('#prep-image-source'),
      uploadTag: q('#prep-upload-tag'),
      uploadStatus: q('#prep-upload-status'),
      uploadError: q('#prep-upload-error'),
      pick: q('#prep-pick'),
      phoneToggle: q('#prep-phone-toggle'),
      clear: q('#prep-clear'),
      phone: q('#prep-phone'),
      qr: q('#prep-qr'),
      qrEmpty: q('#prep-qr-empty'),
      phoneStatus: q('#prep-phone-status'),
      phoneExpiry: q('#prep-phone-expiry'),
      phoneRetry: q('#prep-phone-retry'),
      phoneCancel: q('#prep-phone-cancel'),
      address: q('#prep-address'),
      addressLabel: q('#prep-address-label'),
      recognizeTag: q('#prep-recognize-tag'),
      recognizeState: q('#prep-recognize-state'),
      recognizeTitle: q('#prep-recognize-title'),
      recognizeCopy: q('#prep-recognize-copy'),
      recognize: q('#prep-recognize'),
      cancelRecognize: q('#prep-cancel-recognize'),
      metrics: q('#prep-metrics'),
      metricHttp: q('#prep-metric-http'),
      metricTime: q('#prep-metric-time'),
      metricBytes: q('#prep-metric-bytes'),
      metricRun: q('#prep-metric-run'),
      recognizeError: q('#prep-recognize-error'),
      errorTitle: q('#prep-error-title'),
      errorCopy: q('#prep-error-copy'),
      retry: q('#prep-recognize-retry'),
      rawDetails: q('#prep-raw-details'),
      raw: q('#prep-raw'),
      editor: q('#prep-editor'),
      editorBadge: q('#prep-editor-badge'),
      questionText: q('#prep-question-text'),
      reextract: q('#prep-reextract'),
      restore: q('#prep-restore'),
      quantities: q('#prep-quantities'),
      units: q('#prep-units'),
      objects: q('#prep-objects'),
      motion: q('#prep-motion'),
      geometry: q('#prep-geometry'),
      unknownSummary: q('#prep-unknown-summary'),
      originalQuestion: q('#prep-original-question'),
      originalStructured: q('#prep-original-structured'),
      editState: q('#prep-edit-state'),
      confirmNote: q('#prep-confirm-note'),
      confirm: q('#prep-confirm'),
      confirmed: q('#prep-confirmed'),
      confirmedCopy: q('#prep-confirmed-copy'),
    };
  }

  bind() {
    const on = (node, event, handler) => node?.addEventListener(event, handler);
    on(this.el.taskNew, 'click', () => this.newTask());
    on(this.container.querySelector('#prep-description'), 'input', event => {
      if (!this.task) return;
      this.task.description = event.target.value;
      this.task.confirmationValid = false;
      this.tasks.change(this.task);
    });
    on(this.el.taskList, 'click', event => {
      const button = event.target.closest('button[data-task]');
      const task = this.tasks.tasks.get(button?.dataset.task);
      if (!task) return;
      if (button.dataset.delete !== undefined) void this.deleteTask(task);
      else void this.switchTask(task);
    });
    on(this.el.save, 'click', () => this.saveRecord());
    on(this.container.querySelector('#prep-top-save'), 'click', () => this.saveRecord());
    on(this.container.querySelector('#prep-top-export'), 'click', async () => {
      const record = await this.saveRecord();
      if (!record) return;
      try {
        const filename = record.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 80);
        downloadBlob(await exportPrepHtml(record), `${filename}.html`);
        this.setSaveStatus('HTML 已交给浏览器下载。');
      } catch (error) { this.setSaveStatus(prepStorageError(error), true); }
    });
    on(this.el.saveCopy, 'click', () => this.saveRecord(true));
    on(this.el.title, 'input', () => {
      this.task.title = this.el.title.value;
      this.tasks.change(this.task);
    });
    on(this.el.pick, 'click', () => this.el.file.click());
    on(this.el.dropzone, 'click', (event) => { if (event.target.closest('button')) return; this.el.file.click(); });
    on(this.el.dropzone, 'keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.el.file.click(); }
    });
    on(this.el.file, 'change', () => {
      const file = this.el.file.files?.[0];
      this.el.file.value = '';
      if (file) this.acceptImage(file, 'pc');
    });
    on(this.el.dropzone, 'dragover', (event) => { event.preventDefault(); this.el.dropzone.classList.add('is-drag'); });
    on(this.el.dropzone, 'dragleave', () => this.el.dropzone.classList.remove('is-drag'));
    on(this.el.dropzone, 'drop', (event) => {
      event.preventDefault();
      this.el.dropzone.classList.remove('is-drag');
      const file = event.dataTransfer?.files?.[0];
      if (file) this.acceptImage(file, 'pc');
    });
    document.addEventListener('paste', (event) => {
      if (!this.visible || !this.task) return;
      const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'));
      if (file) this.acceptImage(file, 'paste');
    }, { signal: this.listeners.signal });
    window.addEventListener('pagehide', () => { void this.saveActiveTask(); }, { signal: this.listeners.signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.saveActiveTask();
    }, { signal: this.listeners.signal });
    on(this.el.clear, 'click', () => this.clearImage());
    on(this.el.phoneToggle, 'click', () => this.startPhoneUpload());
    on(this.el.phoneRetry, 'click', () => this.startPhoneUpload());
    on(this.el.phoneCancel, 'click', () => { this.stopPhoneUpload({ hide: true, message: '已取消手机上传。' }); });
    on(this.el.address, 'change', () => this.updateQr().catch(() => this.setPhoneStatus('二维码生成失败，请重试。', true)));
    on(this.el.recognize, 'click', () => this.recognize());
    on(this.el.retry, 'click', () => this.recognize());
    on(this.el.cancelRecognize, 'click', () => this.recognitionRequests.get(this.task?.taskId)?.abort());
    on(this.el.reextract, 'click', () => this.reextract());
    on(this.el.restore, 'click', () => this.restoreBaseline());
    on(this.el.confirm, 'click', () => this.confirm());
    on(this.el.questionText, 'input', () => {
      if (!this.draft) return;
      this.draft.questionText = this.el.questionText.value;
      this.touchDraft();
    });
    this.el.editor.addEventListener('input', (event) => this.onEditorInput(event));
    this.el.editor.addEventListener('click', (event) => this.onEditorClick(event));
    this.el.editor.querySelectorAll('[data-tab]').forEach((button) => {
      on(button, 'click', () => this.selectTab(button.dataset.tab));
    });
    this.container.querySelectorAll('[data-action="home"]').forEach((button) => {
      on(button, 'click', () => this.onHome());
    });
  }

  async loadTasks() {
    this.el.taskNew.disabled = true;
    try {
      await this.tasks.load();
      if (this.listeners.signal.aborted) return;
      let activeId;
      try { activeId = sessionStorage.getItem('physics-lab-prep-active'); } catch {}
      const first = this.sortedTasks()[0];
      this.activateTask(this.tasks.tasks.get(activeId) ?? first ?? this.tasks.create());
      this.el.taskStatus.textContent = '';
    } catch (error) {
      this.el.taskStatus.textContent = prepStorageError(error);
      this.el.taskStatus.classList.add('is-error');
    } finally {
      this.el.taskNew.disabled = false;
    }
  }

  sortedTasks() {
    return [...this.tasks.tasks.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  renderTasks() {
    const focus = this.el.taskList.contains(document.activeElement) ? document.activeElement.dataset : null;
    this.el.taskList.innerHTML = this.sortedTasks().map(task => {
      const active = task === this.task;
      const attempt = latestAttempt(task);
      const selection = this.demo.selection(task);
      const usable = selection && (selection.kind === 'ai' || !this.demo.modelIssue(selection));
      const dimension = task.model ? '3D' : task.dimension || '未选维度';
      const generation = attempt ? GENERATION_LABELS[attempt.status] : '尚未生成';
      const phase = taskPhase(task);
      const availability = usable ? '演示可用'
        : task.attempts.some(item => item.status === 'success') ? '有历史演示' : '暂无可用演示';
      const issue = this.tasks.errors.get(task.taskId);
      return `<li class="${active ? 'is-current' : ''}">
        <button class="prep-task-open prep-record-copy" type="button" data-task="${task.taskId}" aria-current="${active ? 'true' : 'false'}">
          <strong>${esc(taskTitle(task))}</strong>
          <span>${[phase, dimension, generation === phase ? '' : generation].filter(Boolean).join(' · ')}</span>
          <small>${availability} · ${timeLabel(task.modifiedAt)}</small>
          ${issue ? '<small class="prep-task-error">本地保存失败</small>' : ''}
        </button>
        <button class="prep-text-button prep-task-delete" type="button" data-task="${task.taskId}" data-delete aria-label="删除 ${esc(taskTitle(task))}">删除</button>
      </li>`;
    }).join('') || '<li>还没有备课任务。</li>';
    if (focus) {
      [...this.el.taskList.querySelectorAll('button')].find(button =>
        button.dataset.task === focus.task && button.dataset.delete === focus.delete)?.focus({ preventScroll: true });
    }
  }

  newTask() {
    if (this.switching || this.el.taskNew.disabled) return;
    const title = window.prompt('请输入备课名称');
    if (title === null || !title.trim()) return;
    void this.switchTask(this.tasks.create({ title: title.trim().slice(0, 120) }));
  }

  async switchTask(task) {
    if (this.switching || task === this.task || this.tasks.deleting.has(task.taskId)) return false;
    this.switching = true;
    try {
      await this.saveActiveTask();
      if (this.tasks.tasks.get(task.taskId) !== task || this.tasks.deleting.has(task.taskId)) return false;
      this.activateTask(task);
      return true;
    } finally {
      this.switching = false;
    }
  }

  async saveActiveTask() {
    const task = this.task;
    // A failed write stays in memory and is marked on its task card.
    if (task) await this.tasks.flush(task).catch(() => {});
  }

  activateTask(task) {
    this.task = task;
    this.el.activeTask.hidden = !task;
    this.el.steps.hidden = !task;
    try {
      if (task) sessionStorage.setItem('physics-lab-prep-active', task.taskId);
      else sessionStorage.removeItem('physics-lab-prep-active');
    } catch {}
    this.el.title.value = task?.title ?? '';
    this.container.querySelector('#prep-description').value = task?.description ?? '';
    if (task && !task.dimension) task.dimension = '3D';
    this.el.rawDetails.open = false;
    this.hideUploadError();
    this.selectTab('edit');
    this.renderImage();
    this.renderRecognition();
    this.updateStepStates();
    this.renderTasks();
  }

  async deleteTask(task) {
    if (this.tasks.deleting.has(task.taskId)) return;
    if (!window.confirm(`删除「${taskTitle(task)}」及该任务的图片和生成结果？`)) return;
    try {
      if (!await this.tasks.remove(task)) return;
      this.el.taskStatus.textContent = '';
      this.recognitionRequests.get(task.taskId)?.abort();
      this.recognitionRequests.delete(task.taskId);
      if (task === this.task) {
        this.activateTask(this.sortedTasks()[0]);
      } else this.renderTasks();
    } catch (error) {
      this.el.taskStatus.textContent = prepStorageError(error);
      this.el.taskStatus.classList.add('is-error');
    }
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible) this.ready ??= this.loadTasks();
    else void this.saveActiveTask();
    this.updateStepStates();
  }

  dispose() {
    this.listeners.abort();
    this.tasks.detach();
    void this.saveActiveTask();
    this.stopPhoneUpload();
    this.revokePreview();
    this.demo.stopPreview();
    this.demo.preview.dispose();
  }

  // ---------- image ----------
  acceptImage(file, source = 'pc') {
    if (!this.task || this.switching) return;
    const error = this.validateImage(file);
    if (error) { this.showUploadError(error); return; }
    this.hideUploadError();
    const image = { blob: file, name: file.name || '题目图片', source };
    const title = (file.name || '').slice(0, 120);
    if (this.image) {
      const task = this.tasks.create({ image, title });
      void this.switchTask(task);
      void this.recognize(task);
      return;
    }
    this.task.image = image;
    if (!this.task.title) this.el.title.value = this.task.title = title;
    this.renderImage();
    this.renderRecognition();
    this.tasks.change(this.task);
    void this.recognize(this.task);
  }

  renderImage() {
    this.revokePreview();
    const image = this.task?.image;
    this.el.preview.hidden = !image;
    this.el.dropEmpty.hidden = Boolean(image);
    this.el.clear.hidden = !image;
    if (!image) {
      this.el.image.removeAttribute('src');
      this.el.uploadTag.textContent = '等待图片';
      this.el.uploadStatus.textContent = '尚未选择图片。';
      return;
    }
    const { blob, name, source } = image;
    this.imagePreviewUrl = URL.createObjectURL(blob);
    this.el.image.src = this.imagePreviewUrl;
    this.el.imageName.textContent = name;
    this.el.imageSize.textContent = bytes(blob.size);
    this.el.imageSource.textContent = { pc: '电脑上传', phone: '手机上传', paste: '粘贴上传' }[source] || '上传';
    this.el.uploadTag.textContent = source === 'phone' ? '手机图片已接收' : '图片已选择';
    this.el.uploadStatus.textContent = `已选择 ${name}（${bytes(blob.size)}），正在准备识图。`;
  }

  validateImage(file) {
    if (!file || !file.type || !ACCEPTED_TYPES.includes(file.type)) return '请选择 JPEG、PNG 或 WebP 图片。';
    if (file.size > MAX_IMAGE_BYTES) return '图片不能超过 10 MB，请压缩或重新拍摄。';
    if (!file.size) return '图片文件为空，请重新选择。';
    return '';
  }

  readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  clearImage() {
    const task = this.task;
    if (!task?.image) return;
    if ((task.draft || task.recognition.status === 'loading') &&
        !window.confirm('清除这道题的图片和识图草稿？')) return;
    this.recognitionRequests.get(task.taskId)?.abort();
    this.recognitionRequests.delete(task.taskId);
    Object.assign(task, {
      image: null, recognition: { status: 'idle' }, original: null, draft: null,
      confirmationValid: false, model: null, dimension: null,
    });
    this.renderImage();
    this.renderRecognition();
    this.tasks.change(task);
  }

  revokePreview() {
    if (this.imagePreviewUrl) URL.revokeObjectURL(this.imagePreviewUrl);
    this.imagePreviewUrl = '';
  }

  showUploadError(message) {
    this.el.uploadError.hidden = false;
    this.el.uploadError.textContent = message;
    this.el.uploadStatus.textContent = '图片未接受，请重新选择。';
  }

  hideUploadError() { this.el.uploadError.hidden = true; this.el.uploadError.textContent = ''; }

  // ---------- recognition ----------
  async recognize(task = this.task) {
    if (!task?.image || this.recognitionRequests.has(task.taskId)) return;
    if (task.original && task.draft && !window.confirm('重新识图会替换这道题的识图结果和编辑草稿。继续吗？')) return;
    const controller = new AbortController();
    this.recognitionRequests.set(task.taskId, controller);
    const previous = task.recognition;
    task.recognition = { ...previous, status: 'loading' };
    if (task === this.task) this.renderRecognition();
    this.tasks.change(task);
    const image = task.image;
    const current = () => this.tasks.tasks.get(task.taskId) === task &&
      this.recognitionRequests.get(task.taskId) === controller && task.image === image;
    try {
      const dataUrl = await this.readFile(task.image.blob);
      if (!current() || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const result = await recognizePaper(dataUrl, { signal: controller.signal, timeoutMs: VISION_TIMEOUT_MS });
      if (!current()) return;
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const structured = structureRecognition(result.questionText);
      task.recognition = { status: 'success', result };
      task.original = { rawQuestion: result.questionText, structured };
      task.draft = baselineFrom(structured);
      task.confirmationValid = false;
      task.model = null;
    } catch (error) {
      if (!current()) return;
      task.recognition = error.name === 'AbortError'
        ? { status: 'canceled', result: previous.result }
        : { ...previous, status: 'error', error: { message: error.message, code: error.code }, errorResult: error.result };
    } finally {
      if (current()) {
        this.recognitionRequests.delete(task.taskId);
        if (task === this.task && !this.listeners.signal.aborted) this.renderRecognition();
        this.tasks.change(task);
      }
    }
  }

  renderRecognition() {
    const { status, result, error, errorResult } = this.recognition;
    const loading = status === 'loading';
    const errorState = status === 'error';
    const metrics = errorResult ?? result;
    this.el.editor.hidden = loading || !this.draft || !this.original;
    this.el.metrics.hidden = !metrics || loading;
    this.el.rawDetails.hidden = this.el.metrics.hidden;
    this.el.recognizeError.hidden = !errorState;
    this.el.recognize.hidden = !['canceled', 'interrupted'].includes(status);
    this.el.recognize.disabled = !this.image || loading;
    this.el.recognize.textContent = this.draft ? '重新识图' : '开始识图';
    this.el.cancelRecognize.hidden = !loading;
    this.el.recognizeTag.classList.toggle('is-ok', status === 'success');
    this.el.recognizeTag.classList.toggle('is-error', errorState);
    const states = {
      idle: ['未开始', '尚未识别', '上传题目图片后自动识图。'],
      loading: ['识图中', '正在调用 Qwen 识图', '识图期间可继续准备其他题目。'],
      success: ['识图成功', '已获取题目信息', '请核对题文、物理量、单位、物体与条件。'],
      canceled: ['已取消', '识图已取消', '图片仍保留，可重新开始识图。'],
      interrupted: ['待重新识图', '上次识图尚未完成', '可使用保存的图片重新识图。'],
      error: ['识图失败', '识图失败', '请检查错误信息后重试。'],
    };
    const [label, title, copy] = states[status];
    this.el.recognizeTag.textContent = label;
    this.setRecognizeState(errorState || loading || status === 'success' ? status : 'idle', title, copy);
    if (errorState) {
      this.el.errorTitle.textContent = error?.code === 'VISION_TIMEOUT' ? '识图超时' : '识图失败';
      this.el.errorCopy.textContent = error?.message || '识图服务返回失败，请重试。';
    }
    if (metrics && !loading) {
      this.el.metricHttp.textContent = metrics.httpStatus ?? '—';
      this.el.metricTime.textContent = seconds(metrics.elapsedMs);
      this.el.metricBytes.textContent = bytes(metrics.bytes);
      this.el.metricRun.textContent = metrics.runId || '未返回';
      this.showRaw(metrics);
    }
    if (!this.el.editor.hidden) this.renderEditor();
  }

  setRecognizeState(state, title, copy) {
    this.el.recognizeState.dataset.state = state;
    this.el.recognizeTitle.textContent = title;
    this.el.recognizeCopy.textContent = copy;
  }

  showRaw(result) {
    const raw = result.raw ?? result.rawText ?? null;
    this.el.rawDetails.hidden = false;
    this.el.raw.textContent = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
  }

  // ---------- editor ----------
  renderEditor() {
    if (!this.draft) return;
    this.el.questionText.value = this.draft.questionText;
    this.el.quantities.innerHTML = this.draft.quantities.map((q, index) => `
      <tr data-quantity="${index}">
        <td><input data-q-field="symbol" value="${esc(q.symbol)}" placeholder="unknown" aria-label="第 ${index + 1} 项符号" /></td>
        <td><input data-q-field="value" value="${esc(q.value)}" placeholder="unknown" aria-label="第 ${index + 1} 项数值" inputmode="decimal" /></td>
        <td><input data-q-field="unit" value="${esc(q.unit)}" placeholder="unknown" aria-label="第 ${index + 1} 项单位" /></td>
        <td><span class="prep-context" title="${esc(q.context)}">${esc(q.context || 'unknown')}</span></td>
        <td><button type="button" class="prep-icon-button" data-remove="quantity" data-index="${index}" aria-label="删除第 ${index + 1} 项物理量">×</button></td>
      </tr>`).join('') || '<tr><td colspan="5" class="prep-empty-cell">unknown — 原文未识别到物理量</td></tr>';
    this.el.objects.innerHTML = this.renderTextRows('object', this.draft.objects, 'object');
    this.el.motion.innerHTML = this.renderTextRows('motion', this.draft.motionConditions, 'motion', true);
    this.el.geometry.innerHTML = this.renderTextRows('geometry', this.draft.geometryRelations, 'geometry', true);
    this.renderOriginal();
    this.refreshEditingMeta();
  }

  renderTextRows(kind, items, field, multiline = false) {
    if (!items.length) return '<p class="prep-unknown">unknown — 原文未识别到该项</p>';
    return items.map((item, index) => {
      const value = field === 'object' ? item.name : item.text;
      const keywords = (item.keywords || []).map((k) => `<span>${esc(k)}</span>`).join('');
      const input = multiline
        ? `<textarea rows="2" data-${field}-index="${index}" data-field="text">${esc(value)}</textarea>`
        : `<input data-object-index="${index}" data-field="name" value="${esc(value)}" placeholder="unknown" />`;
      return `<div class="prep-edit-row" data-${kind}-row="${index}">
        ${input}
        ${field === 'object' ? `<span class="prep-context">${esc(item.context || 'unknown')}</span>` : `<span class="prep-keywords">${keywords || 'unknown'}</span>`}
        <button type="button" class="prep-icon-button" data-remove="${kind}" data-index="${index}" aria-label="删除第 ${index + 1} 项">×</button>
      </div>`;
    }).join('');
  }

  renderOriginal() {
    if (!this.original) return;
    this.el.originalQuestion.textContent = this.original.rawQuestion;
    this.el.originalStructured.textContent = JSON.stringify(this.original.structured, null, 2);
  }

  onEditorInput(event) {
    if (!this.draft) return;
    const target = event.target;
    if (target === this.el.questionText) return;
    const quantity = target.closest('[data-quantity]');
    if (quantity) {
      const index = Number(quantity.dataset.quantity);
      const field = target.dataset.qField;
      if (this.draft.quantities[index] && field) this.draft.quantities[index][field] = target.value;
      this.touchDraft();
      return;
    }
    const object = target.closest('[data-object-row]');
    if (object) {
      const index = Number(object.dataset.objectRow);
      if (this.draft.objects[index] && target.dataset.field === 'name') this.draft.objects[index].name = target.value;
      this.touchDraft();
      return;
    }
    const motion = target.closest('[data-motion-row]');
    if (motion) {
      const index = Number(motion.dataset.motionRow);
      if (this.draft.motionConditions[index] && target.dataset.field === 'text') this.draft.motionConditions[index].text = target.value;
      this.touchDraft();
      return;
    }
    const geometry = target.closest('[data-geometry-row]');
    if (geometry) {
      const index = Number(geometry.dataset.geometryRow);
      if (this.draft.geometryRelations[index] && target.dataset.field === 'text') this.draft.geometryRelations[index].text = target.value;
      this.touchDraft();
    }
  }

  onEditorClick(event) {
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      const index = Number(remove.dataset.index);
      const type = remove.dataset.remove;
      if (type === 'quantity') this.draft.quantities.splice(index, 1);
      if (type === 'object') this.draft.objects.splice(index, 1);
      if (type === 'motion') this.draft.motionConditions.splice(index, 1);
      if (type === 'geometry') this.draft.geometryRelations.splice(index, 1);
      this.renderEditor();
      this.touchDraft();
      return;
    }
    const add = event.target.closest('[data-add]');
    if (add) {
      const type = add.dataset.add;
      if (type === 'quantity') this.draft.quantities.push(blankQuantity());
      if (type === 'object') this.draft.objects.push({ name: '', context: '' });
      if (type === 'motion') this.draft.motionConditions.push({ text: '', keywords: [] });
      if (type === 'geometry') this.draft.geometryRelations.push({ text: '', keywords: [] });
      this.renderEditor();
      this.touchDraft();
    }
  }

  touchDraft() {
    this.task.confirmationValid = false;
    this.task.model = null;
    this.refreshEditingMeta();
    this.tasks.change(this.task);
  }

  isDirty() {
    if (!this.original || !this.draft) return false;
    return JSON.stringify(cleanDraft(this.draft)) !== JSON.stringify(cleanDraft(baselineFrom(this.original.structured)));
  }

  refreshEditingMeta() {
    if (!this.draft) return;
    const units = unitList(this.draft);
    this.el.units.innerHTML = units.length
      ? `<span class="prep-units-label">单位</span>${units.map((unit) => `<code>${esc(unit)}</code>`).join('')}`
      : '<span class="prep-units-label">单位</span><span class="prep-unknown">unknown — 原文未明确单位</span>';
    const unknownQuantities = this.draft.quantities.filter((q) => !q.symbol.trim() || !q.unit.trim()).length;
    const unknowns = [];
    if (unknownQuantities) unknowns.push(`${unknownQuantities} 项物理量缺符号或单位`);
    if (!this.draft.objects.length) unknowns.push('物体');
    if (!this.draft.motionConditions.length) unknowns.push('运动条件');
    if (!this.draft.geometryRelations.length) unknowns.push('几何关系');
    this.el.unknownSummary.textContent = unknowns.length
      ? `unknown 状态：${unknowns.join('、')}。确认后仍保持 unknown，不会自动补全。`
      : '所有已展示字段均来自原文；未出现的物理信息不会被补全。';
    const edited = this.isDirty();
    const state = this.confirmed ? 'confirmed' : edited ? 'edited' : 'recognized';
    this.el.editor.dataset.state = state;
    if (this.confirmed) {
      this.el.editorBadge.textContent = '教师已确认';
      this.el.editorBadge.className = 'prep-tag is-ok';
      this.el.editState.textContent = '教师已确认';
      this.el.confirmNote.textContent = '确认结果已锁定给下一阶段；继续修改会重新变为“教师已修改”。';
      this.el.confirm.textContent = '重新确认题目信息';
      this.el.confirmed.hidden = false;
      this.el.confirmedCopy.textContent = `确认时间：${timeLabel(this.lastConfirmed.source.confirmedAt)}。`;
    } else if (edited) {
      this.el.editorBadge.textContent = '教师已修改 · 待确认';
      this.el.editorBadge.className = 'prep-tag is-warn';
      this.el.editState.textContent = '教师已修改 · 需要重新确认';
      this.el.confirmNote.textContent = '检测到修改，请重新核对后再确认；未确认的数据不会进入 T4。';
      this.el.confirm.textContent = '确认修改后的题目信息';
      this.el.confirmed.hidden = true;
    } else {
      this.el.editorBadge.textContent = 'AI 已识别 · 待确认';
      this.el.editorBadge.className = 'prep-tag';
      this.el.editState.textContent = 'AI 已识别 · 待教师确认';
      this.el.confirmNote.textContent = '请核对并确认题目文字。';
      this.el.confirm.textContent = '确认题目信息';
      this.el.confirmed.hidden = true;
    }
    this.el.confirm.disabled = !this.draft.questionText.trim();
    this.updateStepStates();
  }

  async reextract() {
    if (!this.draft) return;
    const text = this.draft.questionText.trim();
    if (!text) { this.el.confirmNote.textContent = '题目文字为空，无法重新抽取。'; return; }
    if (!window.confirm('将按当前题文重新抽取，手工修改的物理量/物体/条件会被替换。继续？')) return;
    const structured = structureRecognition(text);
    const fresh = baselineFrom(structured);
    this.draft.quantities = fresh.quantities;
    this.draft.objects = fresh.objects;
    this.draft.motionConditions = fresh.motionConditions;
    this.draft.geometryRelations = fresh.geometryRelations;
    this.touchDraft();
    this.renderEditor();
  }

  restoreBaseline() {
    if (!this.original) return;
    this.task.draft = baselineFrom(this.original.structured);
    this.touchDraft();
    this.renderEditor();
  }

  prepareInitialGeneration() {
    const task = this.task;
    if (!task) return false;
    const description = (task.description || '').trim();
    if (task.image && task.recognition.status !== 'success') {
      this.container.querySelector('#prep-generation-status').textContent = '请等待图片识别完成，或重试识图。';
      return false;
    }
    const questionText = task.image ? (task.draft?.questionText || '').trim() : '';
    if (!questionText && !description) {
      this.container.querySelector('#prep-generation-status').textContent = '请上传题目图片或输入文字描述。';
      return false;
    }
    if (!task.confirmationValid) {
      const draft = task.image && task.draft ? cleanDraft(task.draft) : baselineFrom(structureRecognition(description));
      if (!task.image) draft.questionText = '';
      task.draft = draft;
      task.confirmationId = newPrepId();
      task.confirmed = {
        questionText, description,
        structured: { quantities: clone(draft.quantities), units: unitList(draft), objects: clone(draft.objects), motionConditions: clone(draft.motionConditions), geometryRelations: clone(draft.geometryRelations) },
        source: { recognizedQuestionText: task.original?.rawQuestion || '', runId: task.recognition.result?.runId || null, confirmedAt: new Date().toISOString(), edited: this.isDirty() },
      };
      task.confirmationValid = true;
      this.tasks.change(task);
    }
    return true;
  }

  confirm() {
    if (!this.prepareInitialGeneration()) return;
    if (this.original) this.renderEditor();
  }

  selectTab(name) {
    this.el.editor.querySelectorAll('[data-tab]').forEach((button) => {
      const active = button.dataset.tab === name;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    this.container.querySelector('#prep-pane-edit').hidden = name !== 'edit';
    this.container.querySelector('#prep-pane-original').hidden = name !== 'original';
  }

  // ---------- steps ----------
  updateStepStates() {
    const task = this.task;
    this.demo?.sync(task, this.visible);
    const selection = this.demo?.selection(task);
    const canSave = Boolean(task?.confirmationValid && selection);
    const saving = this.savingRecords.has(task?.taskId);
    this.el.save.disabled = !canSave || saving;
    for (const id of ['prep-top-save', 'prep-top-export']) {
      const button = this.container.querySelector(`#${id}`);
      if (button) button.disabled = !canSave || saving;
    }
    this.el.save.textContent = saving ? '正在保存…' : task?.record ? '更新备课记录' : '保存成果到备课记录';
    this.el.saveCopy.hidden = !task?.record;
    this.el.saveCopy.disabled = this.el.save.disabled;
    this.el.saveHint.textContent = canSave
      ? '将当前成果保存到备课记录，可在记录中导出 HTML。'
      : '确认题目并选定模型或生成演示后，可以将成果保存到备课记录。';
    const error = this.tasks.errors.get(task?.taskId);
    this.el.taskSaveState.textContent = '';
    if (task && !error) {
      this.el.taskSaveState.textContent = this.tasks.isSaved(task) ? '任务已保存到此浏览器。' : '任务保存中…';
    }
    this.setSaveStatus(error ? `本地保存失败：${error}` : task?.recordMessage || '', Boolean(error || task?.recordError));
    const states = [
      this.image ? 'done' : 'active',
      this.confirmed ? 'done' : this.image ? 'active' : 'pending',
      selection ? 'done' : this.confirmed ? 'active' : 'pending',
      canSave ? task.record ? 'done' : 'active' : 'pending',
    ];
    this.el.steps.querySelectorAll('[data-step]').forEach((node, index) => {
      node.classList.toggle('is-done', states[index] === 'done');
      node.classList.toggle('is-active', states[index] === 'active');
    });
  }

  setSaveStatus(message, error = false) {
    this.el.saveStatus.textContent = message;
    this.el.saveStatus.classList.toggle('is-error', error);
  }

  async saveRecord(asNew = false) {
    const task = this.task;
    const demo = this.demo.selection();
    if (!task?.confirmationValid || !demo || this.savingRecords.has(task.taskId)) return;
    const content = {
      title: task.title.trim() || (task.confirmed.questionText || task.confirmed.description).replace(/\s+/g, ' ').slice(0, 60),
      description: task.confirmed.description ?? '', image: task.image, recognition: task.recognition.result || null, original: task.original,
      draft: clone(task.draft), confirmed: { ...task.confirmed, description: task.confirmed.description ?? '' }, demo, sceneVersions: clone(task.attempts.filter(item => item.confirmationId === task.confirmationId && item.status === 'success')), activeSceneId: task.activeSceneId || null,
    };
    this.savingRecords.add(task.taskId);
    task.recordError = false;
    task.recordMessage = '';
    this.updateStepStates();
    try {
      const record = await savePrepRecord(content, asNew ? null : task.record);
      if (this.tasks.tasks.get(task.taskId) === task) {
        task.record = { id: record.id, createdAt: record.createdAt, modifiedAt: record.modifiedAt };
        task.recordMessage = `已保存「${record.title}」。`;
        this.tasks.change(task);
      }
      void this.records.refresh();
      return record;
    } catch (error) {
      task.recordError = true;
      task.recordMessage = prepStorageError(error);
    } finally {
      this.savingRecords.delete(task.taskId);
      if (task === this.task) this.updateStepStates();
    }
  }

  async openRecord(record) {
    await this.ready;
    if (this.switching) return false;
    const existing = [...this.tasks.tasks.values()].find(task => task.record?.id === record.id);
    if (existing) return existing === this.task || this.switchTask(existing);
    validatePrepRecord(record);
    const { image, recognition, original, draft, confirmed, demo } = record;
    const confirmationId = newPrepId();
    const task = this.tasks.create({
      title: record.title, description: record.description ?? confirmed.description ?? '', image, original, draft, confirmed, confirmationId,
      recognition: recognition ? { status: 'success', result: recognition } : { status: 'idle' },
      confirmationValid: true,
      dimension: demo.dimension,
      model: demo.kind === 'model' ? demo : null,
      record: { id: record.id, createdAt: record.createdAt, modifiedAt: record.modifiedAt },
    });
    if (demo.kind === 'ai' && Array.isArray(record.sceneVersions) && record.sceneVersions.length) {
      task.attempts = record.sceneVersions.map(attempt => ({ ...attempt, taskId: task.taskId, confirmationId }));
      task.activeSceneId = record.activeSceneId || null;
      this.tasks.change(task);
    } else if (demo.kind === 'ai') {
      const requestId = newPrepId();
      task.attempts.push({
        taskId: task.taskId, requestId, confirmationId, confirmed,
        status: 'success', dimension: demo.dimension, finishedAt: record.modifiedAt,
        scene: { sceneCode: demo.sceneCode, sceneMetadata: demo.sceneMetadata },
        response: demo.generation,
      });
      task.previewSettings[requestId] = { speed: demo.speed, cameraMode: demo.cameraMode };
      this.tasks.change(task);
    }
    return this.switchTask(task);
  }

  useModel(selection, confirmed, taskId) {
    const task = this.tasks.tasks.get(taskId);
    if (!task?.confirmationValid || task.confirmed !== confirmed) return;
    if (JSON.stringify(task.model) === JSON.stringify(selection)) return;
    task.model = selection;
    this.tasks.change(task);
  }

  showSavePanel() {
    this.el.savePanel.scrollIntoView({ block: 'start' });
    this.el.title.focus({ preventScroll: true });
  }

  // ---------- phone upload ----------
  async startPhoneUpload() {
    const target = this.task;
    this.stopPhoneUpload({ hide: false });
    const sequence = ++this.phone.sequence;
    this.el.phone.hidden = false;
    this.el.qr.hidden = true;
    this.el.qrEmpty.hidden = false;
    this.el.qrEmpty.textContent = '正在生成二维码…';
    this.el.phoneRetry.hidden = true;
    this.el.phoneExpiry.textContent = '';
    this.el.addressLabel.hidden = true;
    this.setPhoneStatus('正在创建上传会话…');
    try {
      const data = await createMobileUploadSession();
      if (sequence !== this.phone.sequence) {
        deleteMobileUploadSession(data.pcToken);
        return;
      }
      this.phone.token = data.pcToken;
      this.phone.received = new Map();
      this.phone.target = target;
      const { base, addresses } = mobileUploadBase(data.baseUrl, window.location.origin, data.addresses);
      this.phone.base = base;
      this.phone.addresses = addresses;
      this.el.address.replaceChildren();
      for (const address of addresses) this.el.address.add(new Option(address, address));
      this.el.addressLabel.hidden = addresses.length < 2;
      this.el.phoneExpiry.textContent = `有效期至 ${new Date(data.expiresAt).toLocaleTimeString('zh-CN')}`;
      this.phone.mobileToken = data.mobileToken;
      await this.updateQr();
      if (sequence !== this.phone.sequence) return;
      this.setPhoneStatus('等待手机扫码。扫码后可直接拍照或从相册选择。');
      this.pollPhoneUpload(sequence);
    } catch (error) {
      if (sequence !== this.phone.sequence) return;
      this.el.qrEmpty.hidden = false;
      this.el.qrEmpty.textContent = '二维码不可用';
      this.el.phoneRetry.hidden = false;
      this.setPhoneStatus(error.message || '创建手机上传会话失败，请重试。', true);
    }
  }

  async updateQr() {
    if (!this.phone.base || !this.phone.mobileToken) return;
    const sequence = this.phone.sequence;
    const base = new URL(this.phone.base.href);
    if (this.phone.addresses.length) base.hostname = this.el.address.value || this.phone.addresses[0];
    const mobileUrl = new URL('/mobile-upload.html', base);
    mobileUrl.hash = this.phone.mobileToken;
    const { default: QRCode } = await import('qrcode');
    const qr = await QRCode.toDataURL(mobileUrl.href, { width: 220, margin: 2, errorCorrectionLevel: 'M' });
    if (sequence !== this.phone.sequence) return;
    this.el.qr.src = qr;
    this.el.qr.hidden = false;
    this.el.qrEmpty.hidden = true;
  }

  setPhoneStatus(message, error = false) {
    this.el.phoneStatus.textContent = message;
    this.el.phoneStatus.classList.toggle('is-error', error);
  }

  async pollPhoneUpload(sequence) {
    const token = this.phone.token;
    if (sequence !== this.phone.sequence || !token) return;
    try {
      const data = await getMobileUploadSession(token);
      if (sequence !== this.phone.sequence) return;
      for (const id of data.images || []) {
        if (sequence !== this.phone.sequence) return;
        let task = this.phone.received.get(id);
        if (!task) {
          const blob = await getMobileUploadImage(token, id);
          if (sequence !== this.phone.sequence) return;
          const name = `手机题目 ${this.phone.received.size + 1}`;
          const image = { blob, name, source: 'phone' };
          const target = this.phone.target;
          if (target && this.tasks.tasks.get(target.taskId) === target && !target.image && !this.tasks.deleting.has(target.taskId)) {
            task = target;
            task.image = image;
            task.title ||= name;
            this.tasks.change(task);
            if (task === this.task) this.activateTask(task);
          } else {
            task = this.tasks.create({ image, title: name });
            if (!this.task) this.activateTask(task);
          }
          this.phone.received.set(id, task);
          void this.recognize(task);
          this.phone.target = null;
        }
        await this.tasks.flush(task);
        if (sequence !== this.phone.sequence) return;
        const removed = await deleteMobileUploadImage(token, id);
        if (!removed?.ok) throw new Error('手机图片已保存，等待确认接收。');
      }
      if (sequence !== this.phone.sequence) return;
      const labels = { waiting: '等待手机扫码', connected: `手机已连接，已上传 ${data.count || 0} 张`, uploading: '手机正在上传图片', finished: '手机已结束上传' };
      this.setPhoneStatus(labels[data.state] || '等待手机扫码');
      if (data.state === 'finished') return;
      this.phone.timer = setTimeout(() => this.pollPhoneUpload(sequence), PHONE_POLL_MS);
    } catch (error) {
      if (sequence !== this.phone.sequence) return;
      if (error.status === 410) {
        this.el.phoneRetry.hidden = false;
        this.setPhoneStatus('二维码已过期，请重新生成。', true);
        return;
      }
      this.setPhoneStatus(`接收图片失败：${error.message || '连接中断'}，正在重试…`, true);
      this.phone.timer = setTimeout(() => this.pollPhoneUpload(sequence), PHONE_RETRY_MS);
    }
  }

  stopPhoneUpload({ hide = true, message = '' } = {}) {
    this.phone.sequence++;
    clearTimeout(this.phone.timer);
    this.phone.timer = null;
    if (this.phone.token) deleteMobileUploadSession(this.phone.token);
    this.phone.token = null;
    this.phone.mobileToken = null;
    this.phone.target = null;
    this.phone.received = new Map();
    if (hide) this.el.phone.hidden = true;
    if (message) this.setPhoneStatus(message);
  }
}

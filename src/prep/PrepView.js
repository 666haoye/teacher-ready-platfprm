import './prep.css';
import { PrepDemo } from './PrepDemo.js';
import { PrepRecordsView } from './PrepRecordsView.js';
import { newPrepId, prepStorageError, savePrepRecord, validatePrepRecord } from './prepRecords.js';
import { currentAiResult, GENERATION_LABELS, PrepTasks, latestAttempt, taskPhase, taskTitle } from './PrepTasks.js';
import { recognizePaper, DEFAULT_VISION_TIMEOUT_MS } from '../services/vision.js';
import { hashBlobSha256, lookupImageCache, storeImageCache } from '../services/sceneCache.js';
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
import { PrepHtmlImport } from './PrepHtmlImport.js';
import { downloadBlob } from '../utils/capture.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VISION_TIMEOUT_MS = DEFAULT_VISION_TIMEOUT_MS;
const PHONE_POLL_MS = 1000;
const PHONE_RETRY_MS = 3000;

const STEP_HEADINGS = {
  1: '输入题目',
  2: '核对题目',
  3: '演示舞台',
};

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
    this.currentStep = 1;
    this.drawerOpen = false;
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
      root: this.container,
      definitions,
      onOpenModel,
      tasks: this.tasks,
      onChange: task => this.tasks.change(task),
      onGenerate: () => this.prepareInitialGeneration(),
      onPrepareModel: (modelName) => this.prepareModelSelection(modelName),
      modelsSlot: this.container.querySelector('#prep-models-slot'),
    });
    if (this.demo.saveSlot && this.el.savePanel) {
      this.demo.saveSlot.append(this.el.savePanel);
    }
    this.htmlImport = new PrepHtmlImport({
      onImport: (parsed) => this.importHtmlForEdit(parsed),
    });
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
          <div class="prep-top-left">
            <button type="button" class="prep-drawer-toggle" id="prep-drawer-toggle" aria-controls="prep-drawer" aria-expanded="false">
              <span class="prep-drawer-icon" aria-hidden="true">☰</span>
              <span>备课任务</span>
              <span class="prep-drawer-count" id="prep-drawer-count">0</span>
            </button>
            <div class="prep-brand">
              <span class="prep-mark">P</span>
              <div>
                <strong>教师备课工作台</strong>
                <small id="prep-current-task-name">加载中…</small>
              </div>
            </div>
          </div>
          <div class="prep-top-actions">
            <button type="button" class="prep-primary" id="prep-top-import-html">修改我的 HTML 课件</button>
            <button type="button" class="prep-primary" id="prep-top-export">导出 HTML</button>
            <button type="button" class="prep-ghost" data-action="home">← 返回模型广场</button>
          </div>
        </header>

        <div class="prep-drawer-scrim" id="prep-drawer-scrim" hidden></div>
        <aside class="prep-drawer" id="prep-drawer" aria-label="备课任务列表" aria-hidden="true">
          <section class="prep-task-panel" aria-label="备课任务">
            <div class="prep-card-head">
              <div>
                <span class="prep-kicker">TASKS</span>
                <h2>备课任务</h2>
              </div>
              <div class="prep-drawer-head-actions">
                <button type="button" class="prep-danger-button" id="prep-task-clear-all" disabled>一键清空</button>
                <button type="button" class="prep-primary" id="prep-task-new" disabled>新建备课</button>
                <button type="button" class="prep-icon-button" id="prep-drawer-close" aria-label="关闭任务抽屉">×</button>
              </div>
            </div>
            <form class="prep-task-new" id="prep-task-new-form" hidden>
              <input type="text" id="prep-task-name" maxlength="120" placeholder="输入备课名称，回车创建" autocomplete="off" aria-label="备课名称" />
              <button type="submit" class="prep-primary" id="prep-task-create">创建</button>
              <button type="button" class="prep-text-button" id="prep-task-cancel">取消</button>
            </form>
            <p class="prep-record-status" id="prep-task-status" role="status">正在读取任务…</p>
            <ul class="prep-record-list prep-task-list" id="prep-task-list"></ul>
          </section>
        </aside>

        <main class="prep-main">
          <section class="prep-card prep-records" id="prep-records" aria-label="本地备课记录" hidden></section>

          <div class="prep-backbar" id="prep-wizard-nav" hidden>
            <button type="button" class="prep-secondary prep-back-btn" id="prep-step-prev">← 返回上一步</button>
            <span class="prep-backbar-title" id="prep-step-heading"></span>
          </div>

          <div id="prep-active-task" hidden>
            <!-- 第 ① 步：输入题目 -->
            <div class="prep-step-panel prep-step-narrow" data-step-panel="1">
              <section class="prep-card prep-intake" aria-label="输入题目">
                <div class="prep-card-head">
                  <h2>输入题目</h2>
                </div>

                <label class="prep-field prep-description">
                  <span>文字描述</span>
                  <textarea id="prep-description" rows="4" placeholder="例如：小车以 5 m/s 通过半径 20 m 的凹形桥最低点，求桥面对小车的支持力"></textarea>
                </label>
                <div class="prep-text-generate">
                  <button type="button" class="prep-primary" id="prep-generate-text">生成演示 →</button>
                </div>

                <div class="prep-divider"><span>或上传题目图片</span></div>

                <input id="prep-file" class="prep-file" type="file" accept="image/jpeg,image/png,image/webp" />
                <div class="prep-dropzone" id="prep-dropzone" role="button" tabindex="0" aria-label="点击选择或拖入题目图片">
                  <div class="prep-drop-empty" id="prep-drop-empty">
                    <span class="prep-drop-icon">↑</span>
                    <strong>点击、拖入或 Ctrl+V 粘贴图片</strong>
                    <p>支持 JPEG / PNG / WebP（10 MB 以内）</p>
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

                <div class="prep-upload-status" id="prep-upload-status" role="status" aria-live="polite" hidden></div>
                <div class="prep-error" id="prep-upload-error" role="alert" hidden></div>

                <div class="prep-upload-actions">
                  <button type="button" class="prep-secondary" id="prep-phone-toggle">手机扫码上传</button>
                  <button type="button" class="prep-primary" id="prep-step-next" hidden>继续核对题目 →</button>
                  <button type="button" class="prep-text-button" id="prep-clear" hidden>清除图片</button>
                </div>

                <div class="prep-phone" id="prep-phone" hidden>
                  <div class="prep-phone-head">
                    <strong>手机扫码拍照上传</strong>
                    <button type="button" class="prep-text-button" id="prep-phone-cancel">取消</button>
                  </div>
                  <div class="prep-phone-body">
                    <div class="prep-qr-wrap"><img id="prep-qr" alt="手机上传二维码" hidden /><span id="prep-qr-empty">正在生成二维码…</span></div>
                    <div class="prep-phone-copy">
                      <p id="prep-phone-status" role="status">正在准备二维码…</p>
                      <p id="prep-phone-expiry" class="prep-phone-expiry"></p>
                      <label id="prep-address-label" class="prep-address-label" hidden>电脑网络地址
                        <select id="prep-address"></select>
                      </label>
                      <p class="prep-phone-hint">使用本机地址时，手机与电脑须连接同一 WiFi；连续上传的题目可在左上角「备课任务」中切换。</p>
                      <button type="button" class="prep-secondary" id="prep-phone-retry" hidden>重新生成二维码</button>
                    </div>
                  </div>
                </div>
              </section>

              <div id="prep-models-slot"></div>
            </div>

            <!-- 第 ② 步：核对题目（仅图片） -->
            <div class="prep-step-panel prep-step-narrow" data-step-panel="2" hidden>
              <section class="prep-card prep-recognize" id="prep-recognize-card" aria-label="题目识别状态">
                <div class="prep-recognize-state" id="prep-recognize-state" data-state="idle">
                  <span class="prep-state-dot"></span>
                  <div><strong id="prep-recognize-title">正在读取题目文字…</strong><p id="prep-recognize-copy"></p></div>
                </div>

                <div class="prep-recognize-actions">
                  <button type="button" class="prep-primary" id="prep-recognize" hidden disabled>重新读取</button>
                  <button type="button" class="prep-text-button" id="prep-cancel-recognize" hidden>取消</button>
                </div>

                <div class="prep-error" id="prep-recognize-error" role="alert" hidden>
                  <strong id="prep-error-title">读取失败</strong>
                  <p id="prep-error-copy"></p>
                  <button type="button" class="prep-secondary" id="prep-recognize-retry">重试</button>
                </div>
              </section>

              <section class="prep-card prep-editor" id="prep-editor" aria-label="核对题目" hidden>
                <div class="prep-card-head prep-editor-head">
                  <h2>核对题目</h2>
                  <span class="prep-tag" id="prep-editor-badge">待确认</span>
                </div>

                <div class="prep-editor-tabs" role="tablist" aria-label="题目文字视图">
                  <button type="button" class="prep-tab is-active" data-tab="edit" role="tab" aria-selected="true">编辑题文</button>
                  <button type="button" class="prep-tab" data-tab="original" role="tab" aria-selected="false">识别原文</button>
                </div>

                <div class="prep-pane" id="prep-pane-edit" role="tabpanel">
                  <label class="prep-field">
                    <span>题目文字</span>
                    <textarea id="prep-question-text" rows="5" spellcheck="false"></textarea>
                  </label>

                  <div class="prep-pane-actions">
                    <button hidden type="button" class="prep-secondary" id="prep-reextract">重新提取</button>
                    <button type="button" class="prep-text-button" id="prep-restore">恢复原文</button>
                  </div>

                  <div hidden>
                    <section class="prep-field-group" aria-label="物理量">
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
                    <p class="prep-unknown-summary" id="prep-unknown-summary"></p>
                  </div>
                </div>

                <div class="prep-pane" id="prep-pane-original" role="tabpanel" hidden>
                  <pre class="prep-original" id="prep-original-question"></pre>
                  <pre class="prep-original" id="prep-original-structured" hidden></pre>
                </div>

                <div class="prep-confirm-bar">
                  <div class="prep-confirm-copy">
                    <strong id="prep-edit-state">请核对题目文字</strong>
                    <p id="prep-confirm-note"></p>
                  </div>
                  <button type="button" class="prep-primary prep-confirm" id="prep-confirm">确认并生成演示 →</button>
                </div>
                <div class="prep-confirmed" id="prep-confirmed" hidden>
                  <strong>题目已确认</strong>
                  <p id="prep-confirmed-copy"></p>
                </div>
              </section>
            </div>

            <!-- 第 ③ 步：演示舞台（左画布 + 右功能栏） -->
            <div class="prep-step-panel prep-step-wide" data-step-panel="3" hidden>
              <section id="prep-demo" hidden></section>

              <!-- 挂载到 PrepDemo 右侧功能栏 #prep-sidebar-save-slot 中 -->
              <section class="prep-side-card prep-save" id="prep-save" aria-label="课件名称">
                <div class="prep-side-card-head"><h3>课件名称</h3></div>
                <div class="prep-record-tools">
                  <label class="prep-field">
                    <input type="text" id="prep-record-title" maxlength="120" placeholder="输入课件名称（导出 HTML 时作为文件名）" aria-label="课件名称" />
                  </label>
                </div>
                <p class="prep-inline-note" id="prep-task-save-state" hidden></p>
                <p class="prep-inline-note" id="prep-save-hint" hidden></p>
                <p class="prep-record-status" id="prep-save-status" role="status"></p>
              </section>
            </div>
          </div>
        </main>
      </div>`;
  }

  cache() {
    const q = (selector) => this.container.querySelector(selector);
    this.el = {
      wizardNav: q('#prep-wizard-nav'),
      stepPrev: q('#prep-step-prev'),
      stepNext: q('#prep-step-next'),
      stepHeading: q('#prep-step-heading'),
      drawer: q('#prep-drawer'),
      drawerScrim: q('#prep-drawer-scrim'),
      drawerToggle: q('#prep-drawer-toggle'),
      drawerClose: q('#prep-drawer-close'),
      drawerCount: q('#prep-drawer-count'),
      currentTaskName: q('#prep-current-task-name'),
      activeTask: q('#prep-active-task'),
      taskNew: q('#prep-task-new'),
      taskClearAll: q('#prep-task-clear-all'),
      taskNewForm: q('#prep-task-new-form'),
      taskName: q('#prep-task-name'),
      taskCancel: q('#prep-task-cancel'),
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
      uploadStatus: q('#prep-upload-status'),
      generateText: q('#prep-generate-text'),
      uploadError: q('#prep-upload-error'),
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
      recognizeCard: q('#prep-recognize-card'),
      recognizeState: q('#prep-recognize-state'),
      recognizeTitle: q('#prep-recognize-title'),
      recognizeCopy: q('#prep-recognize-copy'),
      recognize: q('#prep-recognize'),
      cancelRecognize: q('#prep-cancel-recognize'),
      recognizeError: q('#prep-recognize-error'),
      errorTitle: q('#prep-error-title'),
      errorCopy: q('#prep-error-copy'),
      retry: q('#prep-recognize-retry'),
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
    on(this.el.drawerToggle, 'click', () => this.toggleDrawer());
    on(this.el.drawerClose, 'click', () => this.setDrawerOpen(false));
    on(this.el.drawerScrim, 'click', () => this.setDrawerOpen(false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.drawerOpen) this.setDrawerOpen(false);
    }, { signal: this.listeners.signal });

    on(this.el.stepPrev, 'click', () => this.prevStep());
    on(this.el.stepNext, 'click', () => this.nextStep());

    on(this.container.querySelector('#prep-top-import-html'), 'click', () => this.htmlImport.show());
    on(this.el.taskNew, 'click', () => this.newTask());
    on(this.el.taskClearAll, 'click', () => void this.clearAllTasks());
    on(this.el.taskNewForm, 'submit', event => { event.preventDefault(); this.createTaskFromForm(); });
    on(this.el.taskCancel, 'click', () => { this.closeTaskForm(); this.el.taskNew.focus(); });
    on(this.el.taskName, 'keydown', event => {
      if (event.key === 'Escape') { this.closeTaskForm(); this.el.taskNew.focus(); }
    });
    on(this.container.querySelector('#prep-description'), 'input', event => {
      if (!this.task) return;
      this.task.description = event.target.value;
      this.task.confirmationValid = false;
      this.tasks.change(this.task);
    });
    on(this.el.generateText, 'click', () => this.generateFromText());
    on(this.el.taskList, 'click', event => {
      const button = event.target.closest('button[data-task]');
      const task = this.tasks.tasks.get(button?.dataset.task);
      if (!task) return;
      if (button.dataset.delete !== undefined) void this.deleteTask(task);
      else if (button.dataset.rename !== undefined) void this.renameTask(task);
      else {
        void this.switchTask(task).then(ok => {
          if (ok) this.setDrawerOpen(false);
        });
      }
    });
    on(this.container.querySelector('#prep-top-export'), 'click', async () => {
      const task = this.task;
      const demo = task ? this.demo.selection(task) : null;
      if (!task?.confirmationValid || !demo) {
        this.setSaveStatus('请先完成演示生成后再导出 HTML。', true);
        return;
      }

      const rawTitle = (this.el.title?.value || task.title || taskTitle(task) || '物理备课课件').trim();
      const safeFilename = `${rawTitle.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 80) || '物理备课课件'}.html`;

      // 优先拉起系统「另存为」对话框（支持自由选择 D/E 盘、桌面或 U 盘），必须在点击手势有效期内第一时间调用
      let fileHandle = null;
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          fileHandle = await window.showSaveFilePicker({
            suggestedName: safeFilename,
            types: [{
              description: 'HTML 离线课件',
              accept: { 'text/html': ['.html', '.htm'] },
            }],
          });
        } catch (error) {
          if (error?.name === 'AbortError') {
            this.setSaveStatus('已取消导出 HTML。');
            return;
          }
          fileHandle = null;
        }
      }

      try {
        await this.tasks.flush(task).catch(() => {});
        const record = this.buildExportRecord(task, demo);
        const blob = await exportPrepHtml(record);
        if (fileHandle) {
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          this.setSaveStatus(`已保存至所选位置：${fileHandle.name}`);
        } else {
          downloadBlob(blob, safeFilename);
          this.setSaveStatus('当前环境不支持自选保存目录，HTML 已交由浏览器默认下载。');
        }
      } catch (error) { this.setSaveStatus(prepStorageError(error), true); }
    });
    on(this.el.title, 'input', () => {
      this.task.title = this.el.title.value;
      this.tasks.change(this.task);
    });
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

  // ---------- drawer ----------
  toggleDrawer() {
    this.setDrawerOpen(!this.drawerOpen);
  }

  setDrawerOpen(open) {
    this.drawerOpen = Boolean(open);
    this.el.drawer.classList.toggle('is-open', this.drawerOpen);
    this.el.drawer.setAttribute('aria-hidden', String(!this.drawerOpen));
    this.el.drawerScrim.hidden = !this.drawerOpen;
    this.el.drawerToggle.setAttribute('aria-expanded', String(this.drawerOpen));
  }

  // ---------- wizard ----------
  inferStepForTask(task) {
    if (!task) return 1;
    const attempt = latestAttempt(task);
    const busy = ['queued', 'running'].includes(attempt?.status);
    if (busy || task.model || currentAiResult(task) || (task.confirmationValid && attempt)) return 3;
    if (task.image) {
      if (task.confirmationValid) return 3;
      return 2;
    }
    if (task.confirmationValid) return 3;
    return 1;
  }

  canEnterStep(step) {
    const task = this.task;
    if (!task) return step === 1;
    const hasImage = Boolean(task.image);
    const hasText = Boolean((task.description || '').trim());
    if (step === 1) return true;
    if (step === 2) return hasImage;
    if (step === 3) {
      if (hasImage) return Boolean(task.confirmationValid || task.recognition?.status === 'success' || currentAiResult(task) || task.model);
      return Boolean(hasText || task.confirmationValid || currentAiResult(task) || task.model);
    }
    return false;
  }

  goToStep(step) {
    if (step < 1 || step > 3) return;
    if (step === 2 && !this.image) {
      step = this.currentStep < 2 ? 3 : 1;
    }
    if (step === 3 && !this.task?.confirmationValid) {
      if (this.image && this.recognition.status === 'success' && this.draft?.questionText?.trim()) {
        this.prepareInitialGeneration();
        if (this.original) this.renderEditor();
      } else if (!this.image && (this.task?.description || '').trim()) {
        this.prepareInitialGeneration();
      }
    }
    if (!this.canEnterStep(step) && step !== 1) return;
    this.currentStep = step;
    this.renderStepVisibility();
    this.updateStepStates();
    if (step === 3) this.demo?.refreshScale();
  }

  prevStep() {
    if (this.currentStep <= 1) return;
    if (this.currentStep === 3 && !this.image) {
      this.goToStep(1);
    } else {
      this.goToStep(this.currentStep - 1);
    }
  }

  nextStep() {
    if (this.currentStep === 1) {
      if (this.image) {
        this.goToStep(2);
      } else if ((this.task?.description || '').trim()) {
        this.prepareInitialGeneration();
        this.goToStep(3);
      }
      return;
    }
    if (this.currentStep === 2) {
      if (!this.confirmed && this.recognition.status === 'success' && this.draft?.questionText?.trim()) {
        if (!this.prepareInitialGeneration()) return;
        if (this.original) this.renderEditor();
      }
      if (this.confirmed) this.goToStep(3);
    }
  }

  renderStepVisibility() {
    this.container.querySelectorAll('[data-step-panel]').forEach(panel => {
      panel.hidden = Number(panel.dataset.stepPanel) !== this.currentStep;
    });
    this.container.dataset.prepStep = String(this.currentStep);
  }

  // ---------- tasks ----------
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
    const sorted = this.sortedTasks();
    if (this.el.drawerCount) this.el.drawerCount.textContent = String(sorted.length);
    if (this.el.taskClearAll) {
      this.el.taskClearAll.disabled = Boolean(this.clearingAll || sorted.length === 0);
    }
    if (this.el.currentTaskName) {
      this.el.currentTaskName.textContent = this.task ? `当前任务：${taskTitle(this.task)}` : '暂无备课任务';
    }
    const focus = this.el.taskList.contains(document.activeElement) ? document.activeElement.dataset : null;
    this.el.taskList.innerHTML = sorted.map(task => {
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
        <div class="prep-task-actions">
          <button class="prep-text-button prep-task-rename" type="button" data-task="${task.taskId}" data-rename aria-label="重命名 ${esc(taskTitle(task))}">重命名</button>
          <button class="prep-text-button prep-task-delete" type="button" data-task="${task.taskId}" data-delete aria-label="删除 ${esc(taskTitle(task))}">删除</button>
        </div>
      </li>`;
    }).join('') || '<li>还没有备课任务。</li>';
    if (focus) {
      [...this.el.taskList.querySelectorAll('button')].find(button =>
        button.dataset.task === focus.task
        && button.dataset.rename === focus.rename
        && button.dataset.delete === focus.delete)?.focus({ preventScroll: true });
    }
  }

  newTask() {
    if (this.switching || this.el.taskNew.disabled) return;
    this.el.taskNewForm.hidden = false;
    this.el.taskName.value = '';
    this.el.taskName.focus();
  }

  closeTaskForm() {
    this.el.taskNewForm.hidden = true;
    this.el.taskName.value = '';
  }

  createTaskFromForm() {
    if (this.switching || this.el.taskNew.disabled) return;
    const title = this.el.taskName.value.trim().slice(0, 120);
    this.closeTaskForm();
    void this.switchTask(this.tasks.create({ title })).then(ok => {
      if (ok) this.setDrawerOpen(false);
    });
  }

  generateFromText() {
    const task = this.task;
    if (!task || this.switching) return;
    if (!(task.description || '').trim()) return;
    if (!task.dimension) task.dimension = '3D';
    this.prepareInitialGeneration();
    this.currentStep = 3;
    this.renderStepVisibility();
    this.demo.generate();
    this.updateStepStates();
    this.demo.refreshScale();
  }

  renderIntakeHints() {
    const task = this.task;
    const hasImage = Boolean(this.image);
    const text = (task?.description || '').trim();
    if (!hasImage) {
      this.el.uploadStatus.hidden = true;
      this.el.uploadStatus.textContent = '';
    }
    const busy = ['queued', 'running'].includes(latestAttempt(task)?.status);
    this.el.generateText.hidden = hasImage;
    this.el.generateText.disabled = !text || busy || Boolean(this.switching);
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
    if (task) await this.tasks.flush(task).catch(() => {});
  }

  activateTask(task) {
    this.task = task;
    this.el.taskNewForm.hidden = true;
    this.el.activeTask.hidden = !task;
    try {
      if (task) sessionStorage.setItem('physics-lab-prep-active', task.taskId);
      else sessionStorage.removeItem('physics-lab-prep-active');
    } catch {}
    this.el.title.value = task?.title ?? '';
    this.container.querySelector('#prep-description').value = task?.description ?? '';
    if (task && !task.dimension) task.dimension = '3D';
    this.hideUploadError();
    this.selectTab('edit');
    this.renderImage();
    this.renderRecognition();
    this.currentStep = this.inferStepForTask(task);
    this.renderStepVisibility();
    this.updateStepStates();
    this.renderTasks();
    if (this.currentStep === 3) this.demo?.refreshScale();
  }

  async renameTask(task) {
    if (this.clearingAll || this.tasks.deleting.has(task.taskId)) return;
    const prevTitle = task.title;
    const currentLabel = taskTitle(task);
    const input = window.prompt('重命名备课任务', currentLabel);
    if (input === null) return;
    const nextTitle = input.trim().slice(0, 120);
    if (!nextTitle || nextTitle === currentLabel) return;

    task.title = nextTitle;
    if (task === this.task && this.el.title) this.el.title.value = nextTitle;
    this.el.taskStatus.classList.remove('is-error');
    try {
      this.tasks.change(task);
      await this.tasks.flush(task);
      this.el.taskStatus.textContent = `已将备课任务重命名为「${taskTitle(task)}」。`;
    } catch (error) {
      // 存储失败时自动回滚原标题，避免界面与本地存储状态分裂
      task.title = prevTitle;
      if (task === this.task && this.el.title) this.el.title.value = prevTitle;
      this.el.taskStatus.textContent = `重命名失败：${prepStorageError(error)}`;
      this.el.taskStatus.classList.add('is-error');
    } finally {
      this.renderTasks();
    }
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

  async clearAllTasks() {
    if (this.clearingAll || this.switching) return;
    const all = this.sortedTasks();
    if (all.length === 0) return;
    const ok = window.confirm(
      `确定清空全部 ${all.length} 个备课任务及其缓存的图片与演示结果？\n（已导出的离线 HTML 课件不受影响）`,
    );
    if (!ok) return;

    this.clearingAll = true;
    this.el.taskClearAll.disabled = true;
    const prevNewDisabled = this.el.taskNew.disabled;
    this.el.taskNew.disabled = true;
    this.el.taskStatus.classList.remove('is-error');
    this.el.taskStatus.textContent = `正在清空 ${all.length} 个备课任务…`;

    this.stopPhoneUpload();
    let failed = 0;
    let lastError = null;
    try {
      for (const task of all) {
        this.recognitionRequests.get(task.taskId)?.abort();
        this.recognitionRequests.delete(task.taskId);
        try {
          await this.tasks.remove(task);
        } catch (error) {
          failed += 1;
          lastError = error;
        }
      }
      this.activateTask(this.sortedTasks()[0]);
      if (failed > 0) {
        this.el.taskStatus.textContent = `部分任务清空失败（剩余 ${failed} 项）：${prepStorageError(lastError)}`;
        this.el.taskStatus.classList.add('is-error');
      } else {
        this.el.taskStatus.textContent = `已清空全部 ${all.length} 个备课任务。`;
      }
    } finally {
      this.clearingAll = false;
      this.el.taskNew.disabled = prevNewDisabled;
      this.renderTasks();
    }
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible) this.ready ??= this.loadTasks();
    else void this.saveActiveTask();
    this.updateStepStates();
    if (visible && this.currentStep === 3) this.demo?.refreshScale();
  }

  dispose() {
    this.listeners.abort();
    this.tasks.detach();
    void this.saveActiveTask();
    this.stopPhoneUpload();
    this.revokePreview();
    this.htmlImport?.dispose();
    this.demo.dispose();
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
    this.currentStep = 2;
    this.renderStepVisibility();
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
      this.el.uploadStatus.hidden = true;
      this.el.uploadStatus.textContent = '';
      return;
    }
    const { blob, name, source } = image;
    this.imagePreviewUrl = URL.createObjectURL(blob);
    this.el.image.src = this.imagePreviewUrl;
    this.el.imageName.textContent = name;
    this.el.imageSize.textContent = bytes(blob.size);
    this.el.imageSource.textContent = { pc: '电脑上传', phone: '手机上传', paste: '粘贴上传' }[source] || '上传';
    this.el.uploadStatus.hidden = true;
    this.el.uploadStatus.textContent = '';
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
      confirmationValid: false, model: null, dimension: task.dimension || '3D',
    });
    this.renderImage();
    this.renderRecognition();
    if (this.currentStep === 2) {
      this.currentStep = 1;
      this.renderStepVisibility();
    }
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
      const imageHash = await hashBlobSha256(task.image.blob);
      if (!current() || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      let result = null;
      if (imageHash) {
        const cached = await lookupImageCache(imageHash, { signal: controller.signal });
        if (!current() || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (cached?.questionText) {
          result = {
            questionText: cached.questionText,
            recognizedAt: cached.cachedAt || new Date().toISOString(),
            httpStatus: cached.httpStatus ?? 200,
            elapsedMs: cached.elapsedMs ?? 1,
            bytes: cached.bytes ?? cached.questionText.length,
            runId: cached.runId ? `${cached.runId} (缓存命中)` : 'local-image-cache',
            raw: { cached: true, hash: imageHash, questionText: cached.questionText },
            cached: true,
          };
        }
      }
      if (!result) {
        const dataUrl = await this.readFile(task.image.blob);
        if (!current() || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        result = await recognizePaper(dataUrl, { signal: controller.signal, timeoutMs: VISION_TIMEOUT_MS });
        if (!current()) return;
        if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (imageHash && result?.questionText) {
          void storeImageCache(imageHash, {
            questionText: result.questionText,
            runId: result.runId ?? null,
            model: 'qwen3.8-flash',
          });
        }
      }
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
    const editorReady = !loading && Boolean(this.draft && this.original);
    this.el.editor.hidden = !editorReady;
    if (this.el.recognizeCard) {
      this.el.recognizeCard.hidden = editorReady && status === 'success';
    }
    this.el.recognizeError.hidden = !errorState;
    this.el.recognize.hidden = !['canceled', 'interrupted'].includes(status);
    this.el.recognize.disabled = !this.image || loading;
    this.el.recognize.textContent = '重新读取';
    this.el.cancelRecognize.hidden = !loading;
    const states = {
      idle: ['请上传题目图片', '上传后将自动提取题目文字。'],
      loading: ['正在读取题目文字…', '读取完成后可直接核对修改，期间可随时切换其他备课任务。'],
      success: ['已读取题目文字', '请核对下方题目内容。'],
      canceled: ['已取消读取', '图片仍保留，可点击重新读取。'],
      interrupted: ['读取未完成', '请点击重新读取题目文字。'],
      error: ['题目读取失败', '请检查网络或图片清晰度后重试。'],
    };
    const [title, copy] = states[status] || states.idle;
    this.setRecognizeState(errorState || loading || status === 'success' ? status : 'idle', title, copy);
    if (errorState) {
      this.el.errorTitle.textContent = error?.code === 'VISION_TIMEOUT' ? '读取超时' : '读取失败';
      this.el.errorCopy.textContent = error?.message || '题目文字读取失败，请重试。';
    }
    if (metrics && !loading) {
      console.debug('[prep-vision]', {
        httpStatus: metrics.httpStatus,
        elapsedMs: metrics.elapsedMs,
        bytes: metrics.bytes,
        runId: metrics.runId,
        cached: Boolean(metrics.cached),
      });
    }
    if (editorReady) this.renderEditor();
  }

  setRecognizeState(state, title, copy) {
    this.el.recognizeState.dataset.state = state;
    this.el.recognizeTitle.textContent = title;
    this.el.recognizeCopy.textContent = copy;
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
      this.el.editorBadge.textContent = '已确认';
      this.el.editorBadge.className = 'prep-tag is-ok';
      this.el.editState.textContent = '题目已确认';
      this.el.confirmNote.textContent = '';
      this.el.confirm.textContent = '进入演示舞台 →';
      this.el.confirmed.hidden = true;
      this.el.confirmedCopy.textContent = '';
    } else if (edited) {
      this.el.editorBadge.textContent = '已修改';
      this.el.editorBadge.className = 'prep-tag is-warn';
      this.el.editState.textContent = '题目已修改，请确认';
      this.el.confirmNote.textContent = '';
      this.el.confirm.textContent = '确认并生成演示 →';
      this.el.confirmed.hidden = true;
    } else {
      this.el.editorBadge.textContent = '待确认';
      this.el.editorBadge.className = 'prep-tag';
      this.el.editState.textContent = '核对无误后即可生成演示';
      this.el.confirmNote.textContent = '';
      this.el.confirm.textContent = '确认并生成演示 →';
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
      const statusEl = this.container.querySelector('#prep-generation-status');
      if (statusEl) statusEl.textContent = '请等待图片识别完成，或重试识图。';
      return false;
    }
    const questionText = task.image ? (task.draft?.questionText || '').trim() : '';
    if (!questionText && !description) {
      const statusEl = this.container.querySelector('#prep-generation-status');
      if (statusEl) statusEl.textContent = '请上传题目图片或输入文字描述。';
      return false;
    }
    if (!task.confirmationValid) {
      const draft = task.image && task.draft ? cleanDraft(task.draft) : baselineFrom(structureRecognition(description));
      if (!task.image) draft.questionText = '';
      task.draft = draft;
      task.confirmationId = newPrepId();
      task.confirmed = {
        questionText,
        description,
        structured: {
          quantities: clone(draft.quantities),
          units: unitList(draft),
          objects: clone(draft.objects),
          motionConditions: clone(draft.motionConditions),
          geometryRelations: clone(draft.geometryRelations),
        },
        source: {
          recognizedQuestionText: task.original?.rawQuestion || '',
          runId: task.recognition.result?.runId || null,
          confirmedAt: new Date().toISOString(),
          edited: this.isDirty(),
        },
      };
      task.confirmationValid = true;
      this.tasks.change(task);
    }
    return true;
  }

  confirm() {
    if (!this.prepareInitialGeneration()) return;
    if (this.original) this.renderEditor();
    this.goToStep(3);
  }

  prepareModelSelection(modelName = '') {
    const task = this.task;
    if (!task) return false;
    if (task.confirmationValid) return true;
    const hasText = Boolean((task.description || '').trim());
    const hasRecognizedImage = Boolean(task.image && task.recognition.status === 'success' && task.draft?.questionText?.trim());
    if (hasText || hasRecognizedImage) {
      return this.prepareInitialGeneration();
    }
    const label = String(modelName || '已有物理模型').trim();
    const description = `直接选用已有模型：${label}`;
    const draft = baselineFrom(structureRecognition(description));
    draft.questionText = '';
    task.draft = draft;
    task.confirmationId = newPrepId();
    task.confirmed = {
      questionText: '',
      description,
      structured: {
        quantities: [],
        units: [],
        objects: [],
        motionConditions: [],
        geometryRelations: [],
      },
      source: {
        recognizedQuestionText: '',
        runId: null,
        confirmedAt: new Date().toISOString(),
        edited: false,
      },
    };
    task.confirmationValid = true;
    if (!task.title?.trim()) {
      task.title = label.slice(0, 120);
      if (this.el.title) this.el.title.value = task.title;
    }
    this.tasks.change(task);
    return true;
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
    this.demo?.sync(task, Boolean(this.visible && this.currentStep === 3));
    this.renderIntakeHints();
    const selection = this.demo?.selection(task);
    const canExport = Boolean(task?.confirmationValid && selection);
    const exportBtn = this.container.querySelector('#prep-top-export');
    if (exportBtn) exportBtn.disabled = !canExport;
    const error = this.tasks.errors.get(task?.taskId);
    this.setSaveStatus(error ? `保存失败：${error}` : '', Boolean(error));

    const hasImage = Boolean(this.image);
    // 顶部极简返回栏：第 1 步隐藏，第 2/3 步仅显示「← 返回上一步」与当前页面名
    if (this.el.wizardNav) {
      this.el.wizardNav.hidden = !task || this.currentStep <= 1;
    }
    if (this.el.stepHeading) {
      this.el.stepHeading.textContent = STEP_HEADINGS[this.currentStep] || '';
    }
    if (this.el.stepNext) {
      this.el.stepNext.hidden = !(this.currentStep === 1 && hasImage);
      this.el.stepNext.disabled = !hasImage;
    }
  }

  buildExportRecord(task, demo) {
    const now = new Date().toISOString();
    return {
      schemaVersion: '1.0',
      id: task.record?.id || task.taskId || newPrepId(),
      createdAt: task.createdAt || now,
      modifiedAt: task.modifiedAt || now,
      title: (this.el.title?.value || task.title || '').trim()
        || (task.confirmed.questionText || task.confirmed.description || '物理备课课件').replace(/\s+/g, ' ').slice(0, 60),
      description: task.confirmed.description ?? '',
      image: task.image ?? null,
      recognition: task.recognition?.result || null,
      original: task.original ?? null,
      draft: task.draft ? clone(task.draft) : null,
      confirmed: { ...task.confirmed, description: task.confirmed.description ?? '' },
      demo,
      sceneVersions: clone((task.attempts || []).filter(item => item.confirmationId === task.confirmationId && item.status === 'success')),
      activeSceneId: task.activeSceneId || null,
    };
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
      description: task.confirmed.description ?? '',
      image: task.image,
      recognition: task.recognition.result || null,
      original: task.original,
      draft: clone(task.draft),
      confirmed: { ...task.confirmed, description: task.confirmed.description ?? '' },
      demo,
      sceneVersions: clone(task.attempts.filter(item => item.confirmationId === task.confirmationId && item.status === 'success')),
      activeSceneId: task.activeSceneId || null,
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
      title: record.title,
      description: record.description ?? confirmed.description ?? '',
      image,
      original,
      draft,
      confirmed,
      confirmationId,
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
        taskId: task.taskId,
        requestId,
        confirmationId,
        confirmed,
        status: 'success',
        dimension: demo.dimension,
        finishedAt: record.modifiedAt,
        scene: { sceneCode: demo.sceneCode, sceneMetadata: demo.sceneMetadata },
        response: demo.generation,
        localAsset: demo.localAsset ?? null,
      });
      task.previewSettings[requestId] = { speed: demo.speed, cameraMode: demo.cameraMode };
      this.tasks.change(task);
    }
    return this.switchTask(task);
  }

  async importHtmlForEdit(parsed) {
    await this.ready;
    if (parsed.kind === 'record') {
      await this.openRecord(parsed.record);
      this.goToStep(3);
      return;
    }

    const now = new Date().toISOString();
    const title = parsed.title || '导入的 HTML 演示';
    const description = `基于已有 HTML 演示「${title}」（${parsed.fileName || '自定义 HTML'}）进行二次更改`;
    const structured = {
      questionText: { raw: description, normalized: description },
      quantities: [],
      objects: [{ name: title, context: '' }],
      motionConditions: [],
      geometryRelations: [],
    };
    const confirmed = {
      questionText: description,
      description,
      structured,
      confirmedAt: now,
    };
    const confirmationId = newPrepId();
    const requestId = newPrepId();
    const sceneMetadata = {
      title: title.slice(0, 20),
      objects: [title],
      parameters: [],
      description,
      presentationBounds: { min: [-10, -2, -10], max: [10, 10, 10] },
    };

    const task = this.tasks.create({
      title,
      description,
      confirmed,
      confirmationId,
      confirmationValid: true,
      dimension: parsed.dimension || '3D',
      recognition: { status: 'idle' },
      model: null,
    });
    task.attempts.push({
      taskId: task.taskId,
      requestId,
      confirmationId,
      confirmed,
      status: 'success',
      dimension: task.dimension,
      queuedAt: now,
      startedAt: now,
      finishedAt: now,
      importedHtml: true,
      scene: { sceneCode: parsed.sceneCode, sceneMetadata },
      response: {
        requestedModel: 'imported-html',
        model: 'imported-html',
        httpStatus: 200,
        elapsedMs: 0,
        usage: null,
        rawText: `已导入本地 HTML：${parsed.fileName || title}（${parsed.sceneCode.length} 字符）`,
        content: null,
      },
      progress: { stage: 'done', label: '已载入外部 HTML，可在右侧输入修改意见进行二次更改' },
    });
    task.activeSceneId = requestId;
    this.tasks.change(task);
    await this.switchTask(task);
    this.goToStep(3);
    requestAnimationFrame(() => {
      this.container.querySelector('#prep-modification')?.focus({ preventScroll: true });
    });
  }

  useModel(selection, confirmed, taskId) {
    const task = this.tasks.tasks.get(taskId);
    if (!task?.confirmationValid || task.confirmed !== confirmed) return;
    if (JSON.stringify(task.model) === JSON.stringify(selection)) return;
    task.model = selection;
    this.tasks.change(task);
  }

  showSavePanel() {
    this.goToStep(3);
    this.el.savePanel.scrollIntoView({ block: 'nearest' });
    this.el.title.focus({ preventScroll: true });
  }

  async prefillFromSearch(text) {
    const query = String(text || '').trim();
    if (!query) return;
    await this.ready;
    const current = this.task;
    const needsNewTask = !current || Boolean(current.image) || Boolean(current.model) || Boolean(current.attempts?.length);
    if (needsNewTask) {
      const created = this.tasks.create({ title: query.slice(0, 60), description: query });
      await this.switchTask(created);
    } else {
      current.description = query;
      current.confirmationValid = false;
      if (!current.title?.trim()) {
        current.title = query.slice(0, 60);
        if (this.el.title) this.el.title.value = current.title;
      }
      const descEl = this.container.querySelector('#prep-description');
      if (descEl) descEl.value = query;
      this.tasks.change(current);
    }
    this.goToStep(1);
    const descEl = this.container.querySelector('#prep-description');
    descEl?.focus({ preventScroll: true });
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

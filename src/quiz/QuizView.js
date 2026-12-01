// 全页「✦ AI 出题」工作台视图（路由 ?quiz=1）
// 支持：
// 1. 按人教版教材章节 / 自由知识点出题；
// 2. 上传参考题图片（本地选图 + 微信扫码拍照）识图后生成「举一反三」同类型变式题；
// 3. 题型数量组合（单选/多选/填空/实验/计算）与难度分级（基础巩固/同步提高/高考压轴）；
// 4. 右侧 A4 试卷实时预览、一键切换「学生版 / 教师版」、打印存 PDF、导出 100% 离线单文件 HTML。

import './quiz.css';
import curriculum from '../data/curriculum.json';
import { requestGenerateQuiz } from '../services/quiz.js';
import { recognizePaper } from '../services/vision.js';
import {
  createMobileUploadSession,
  deleteMobileUploadImage,
  deleteMobileUploadSession,
  getMobileUploadImage,
  getMobileUploadSession,
} from '../services/mobileUpload.js';
import { mobileUploadBase } from '../ui/mobileUploadUrl.js';
import { downloadQuizHtml, escapeHtml, renderQuizPaperHtml } from './quizExport.js';

const STORAGE_KEY = 'physics_lab_last_quiz_v1';
const MAX_TOTAL_QUESTIONS = 6;

const TYPE_ITEMS = [
  { id: 'single', label: '单选题', unitScore: 4, defaultCount: 3 },
  { id: 'multiple', label: '多选题', unitScore: 6, defaultCount: 1 },
  { id: 'fill', label: '填空题', unitScore: 4, defaultCount: 1 },
  { id: 'experiment', label: '实验题', unitScore: 8, defaultCount: 0 },
  { id: 'calculation', label: '计算题', unitScore: 12, defaultCount: 1 },
];

const DIFFICULTY_ITEMS = [
  { id: 'basic', label: '基础巩固' },
  { id: 'standard', label: '同步提高' },
  { id: 'gaokao', label: '高考压轴' },
];

const QUICK_TOPICS = [
  '平抛运动与斜面结合的临界问题',
  '板块模型与传送带动力学综合',
  '带电粒子在匀强磁场中的有界圆周运动',
  '闭合电路欧姆定律与动态电路分析',
];

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}

function loadSavedQuiz() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) return parsed;
  } catch {
    // 忽略损坏的本地缓存
  }
  return null;
}

function saveQuizToStorage(quiz) {
  try {
    if (quiz) localStorage.setItem(STORAGE_KEY, JSON.stringify(quiz));
  } catch {
    // 存储空间不足时静默忽略
  }
}

export class QuizView {
  constructor(container, { onHome } = {}) {
    this.container = container;
    this.onHome = onHome;

    this.mode = 'topic'; // 'topic' | 'variant'
    this.bookId = '';
    this.chapterId = '';
    this.difficulty = 'standard';
    this.counts = Object.fromEntries(TYPE_ITEMS.map((item) => [item.id, item.defaultCount]));
    this.edition = 'student'; // 'student' | 'teacher'
    this.currentQuiz = loadSavedQuiz();
    this.lastMeta = null;

    this.busy = false;
    this.recognizing = false;
    this.abortController = null;
    this.visionAbort = null;

    this.phoneSequence = 0;
    this.phoneToken = null;
    this.phoneTimer = null;
    this.refPreviewUrl = null;

    this.renderShell();
    this.bindEvents();
    this.syncCountsUI();
    this.renderPreview();
  }

  renderShell() {
    const bookOptions = [
      '<option value="">不限教材（自由输入知识点）</option>',
      ...curriculum.books.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.label)}</option>`),
    ].join('');

    const typeRows = TYPE_ITEMS.map((item) => `
      <div class="quiz-type-row" data-type-row="${item.id}">
        <span class="quiz-type-info">
          <strong>${item.label}</strong>
          <small>约 ${item.unitScore} 分/题</small>
        </span>
        <span class="quiz-stepper">
          <button type="button" class="quiz-step-btn" data-step="${item.id}" data-delta="-1" aria-label="减少${item.label}">−</button>
          <span class="quiz-step-val" data-count-val="${item.id}">${this.counts[item.id]}</span>
          <button type="button" class="quiz-step-btn" data-step="${item.id}" data-delta="1" aria-label="增加${item.label}">+</button>
        </span>
      </div>`).join('');

    const diffButtons = DIFFICULTY_ITEMS.map((d) => `
      <button type="button" class="quiz-diff-btn${d.id === this.difficulty ? ' is-active' : ''}" data-difficulty="${d.id}">
        ${d.label}
      </button>`).join('');

    const quickChips = QUICK_TOPICS.map((text) => `
      <button type="button" class="quiz-chip-btn" data-quick-topic="${escapeHtml(text)}">${escapeHtml(text)}</button>
    `).join('');

    this.container.innerHTML = `
      <div class="quiz-shell">
        <header class="quiz-topbar">
          <div class="quiz-topbar-left">
            <button type="button" class="quiz-back-btn" data-quiz-home>← 返回模型广场</button>
            <div class="quiz-title-wrap">
              <strong>✦ AI 出题工作台</strong>
              <small>定向命题 · 参考图举一反三 · 学生版/教师版一键导出</small>
            </div>
          </div>
          <span class="quiz-topbar-badge">人教版（2019）高中物理</span>
        </header>

        <div class="quiz-workspace">
          <form class="quiz-config" id="quiz-form" novalidate>
            <div class="quiz-mode-tabs" role="tablist" aria-label="出题模式">
              <button type="button" role="tab" class="quiz-mode-tab is-active" data-quiz-mode="topic" aria-selected="true">按知识点出题</button>
              <button type="button" role="tab" class="quiz-mode-tab" data-quiz-mode="variant" aria-selected="false">参考图举一反三</button>
            </div>

            <div class="quiz-field" id="quiz-topic-section">
              <div class="quiz-field-label">
                <span>教材章节（可选）</span>
                <span class="quiz-field-hint">自动限定考查范围</span>
              </div>
              <div class="quiz-row-2">
                <select class="quiz-select" id="quiz-book" aria-label="选择教材">${bookOptions}</select>
                <select class="quiz-select" id="quiz-chapter" aria-label="选择章节" disabled>
                  <option value="">请先选择教材</option>
                </select>
              </div>
            </div>

            <div class="quiz-field" id="quiz-topic-input-section">
              <label class="quiz-field-label" for="quiz-topic">
                <span>知识点与出题要求</span>
                <span class="quiz-field-hint">支持自由输入</span>
              </label>
              <textarea id="quiz-topic" class="quiz-textarea" placeholder="例如：高一必修二平抛运动，侧重斜面平抛与速度偏角关系，适合 20 分钟随堂小测"></textarea>
              <div class="quiz-quick-chips">${quickChips}</div>
            </div>

            <div class="quiz-field" id="quiz-variant-section" hidden>
              <div class="quiz-field-label">
                <span>参考原题图片（举一反三变式）</span>
                <span class="quiz-field-hint">识图后自动换情境出变式</span>
              </div>
              <div class="quiz-ref-box">
                <div class="quiz-ref-actions">
                  <label class="quiz-upload-btn">
                    📷 上传参考题图片
                    <input type="file" id="quiz-ref-file" accept="image/*" />
                  </label>
                  <button type="button" class="quiz-upload-btn" id="quiz-phone-btn">📱 手机扫码拍照</button>
                  <button type="button" class="quiz-upload-btn" id="quiz-clear-ref" hidden>清空图片</button>
                </div>
                <img id="quiz-ref-thumb" class="quiz-ref-thumb" alt="参考原题预览" hidden />
                <div id="quiz-phone-panel" class="quiz-phone-panel" hidden>
                  <p id="quiz-phone-status" role="status"></p>
                  <img id="quiz-phone-qr" alt="手机上传二维码" hidden />
                  <label id="quiz-phone-addr-wrap" hidden>
                    电脑地址 <select id="quiz-phone-addr" class="quiz-select"></select>
                  </label>
                  <p id="quiz-phone-expiry"></p>
                  <button type="button" class="quiz-chip-btn" id="quiz-phone-close">关闭扫码</button>
                </div>
              </div>
              <label class="quiz-field-label" for="quiz-ref-text">
                <span>参考原题内容（可手动修正或直接粘贴）</span>
              </label>
              <textarea id="quiz-ref-text" class="quiz-textarea" placeholder="上传参考题图片后会自动识图填入此处，您也可以直接粘贴一道原题，AI 将命制同考点的变式题"></textarea>
            </div>

            <div class="quiz-field">
              <div class="quiz-field-label">
                <span>题型与数量</span>
                <span class="quiz-field-hint" id="quiz-total-summary">共 6 题 · 约 38 分</span>
              </div>
              <div class="quiz-type-grid">${typeRows}</div>
            </div>

            <div class="quiz-field">
              <div class="quiz-field-label">
                <span>难度定位</span>
                <span class="quiz-field-hint">高考压轴自动启用深度推理</span>
              </div>
              <div class="quiz-diff-group">${diffButtons}</div>
            </div>

            <div class="quiz-field">
              <label class="quiz-field-label" for="quiz-extra">
                <span>补充要求（可选）</span>
              </label>
              <input id="quiz-extra" class="quiz-input" type="text" placeholder="例如：结合贵州生活情境 / 强化受力分析与图像考查" />
            </div>

            <div class="quiz-submit-row">
              <button type="submit" class="quiz-submit-btn" id="quiz-submit">✦ 开始 AI 出题</button>
              <button type="button" class="quiz-cancel-btn" id="quiz-cancel" hidden>取消</button>
            </div>
            <p class="quiz-status" id="quiz-status" role="status" aria-live="polite">配置好知识点或参考原题后，点击即可生成标准试卷。</p>
          </form>

          <section class="quiz-preview-col" aria-label="试卷预览">
            <div class="quiz-preview-bar">
              <div class="quiz-edition-switch" role="group" aria-label="切换试卷版本">
                <button type="button" class="quiz-edition-btn is-active" data-edition="student">学生版（无答案）</button>
                <button type="button" class="quiz-edition-btn" data-edition="teacher">教师版（含答案解析）</button>
              </div>
              <div class="quiz-export-actions">
                <button type="button" class="quiz-action-btn" id="quiz-print-btn" disabled>🖨 打印 / 存 PDF</button>
                <button type="button" class="quiz-action-btn quiz-action-btn-primary" id="quiz-export-btn" disabled>⬇ 导出离线 HTML</button>
              </div>
            </div>

            <div id="quiz-preview-body"></div>
          </section>
        </div>
      </div>`;

    this.q = (sel) => this.container.querySelector(sel);
  }

  bindEvents() {
    this.q('[data-quiz-home]').addEventListener('click', () => {
      this.stopPhoneSession();
      this.onHome?.();
    });

    // 出题模式切换
    this.container.addEventListener('click', (event) => {
      const modeBtn = event.target.closest('[data-quiz-mode]');
      if (modeBtn) {
        this.setMode(modeBtn.dataset.quizMode);
        return;
      }

      const quickBtn = event.target.closest('[data-quick-topic]');
      if (quickBtn) {
        const input = this.q('#quiz-topic');
        input.value = quickBtn.dataset.quickTopic;
        input.focus();
        return;
      }

      const stepBtn = event.target.closest('[data-step]');
      if (stepBtn) {
        const typeId = stepBtn.dataset.step;
        const delta = Number(stepBtn.dataset.delta || 0);
        this.adjustCount(typeId, delta);
        return;
      }

      const diffBtn = event.target.closest('[data-difficulty]');
      if (diffBtn) {
        this.difficulty = diffBtn.dataset.difficulty;
        this.container.querySelectorAll('[data-difficulty]').forEach((b) => {
          b.classList.toggle('is-active', b === diffBtn);
        });
        return;
      }

      const edBtn = event.target.closest('[data-edition]');
      if (edBtn) {
        this.edition = edBtn.dataset.edition === 'teacher' ? 'teacher' : 'student';
        this.container.querySelectorAll('[data-edition]').forEach((b) => {
          b.classList.toggle('is-active', b === edBtn);
        });
        const paperHost = this.q('#quiz-paper-host');
        if (paperHost) paperHost.setAttribute('data-edition', this.edition);
      }
    });

    // 教材与章节联动
    this.q('#quiz-book').addEventListener('change', (event) => {
      this.bookId = event.target.value;
      this.chapterId = '';
      const chapterSelect = this.q('#quiz-chapter');
      const book = curriculum.books.find((b) => b.id === this.bookId);
      if (!book) {
        chapterSelect.innerHTML = '<option value="">请先选择教材</option>';
        chapterSelect.disabled = true;
        return;
      }
      chapterSelect.disabled = false;
      chapterSelect.innerHTML = [
        '<option value="">全册综合</option>',
        ...book.chapters.map((c) => `<option value="${c.id}">第 ${c.id} 章 ${escapeHtml(c.title)}</option>`),
      ].join('');
    });

    this.q('#quiz-chapter').addEventListener('change', (event) => {
      this.chapterId = event.target.value;
    });

    // 参考图本地上传
    this.q('#quiz-ref-file').addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) void this.handleReferenceImage(file);
    });

    this.q('#quiz-clear-ref').addEventListener('click', () => {
      this.clearReferenceImage();
    });

    // 手机扫码上传参考图
    this.q('#quiz-phone-btn').addEventListener('click', () => {
      void this.startPhoneSession();
    });
    this.q('#quiz-phone-close').addEventListener('click', () => {
      this.stopPhoneSession();
      this.q('#quiz-phone-panel').hidden = true;
    });

    // 生成与取消
    this.q('#quiz-form').addEventListener('submit', (event) => {
      event.preventDefault();
      void this.submitGenerate();
    });

    this.q('#quiz-cancel').addEventListener('click', () => {
      this.abortController?.abort();
    });

    // 打印与离线导出
    this.q('#quiz-print-btn').addEventListener('click', () => {
      if (!this.currentQuiz) return;
      window.print();
    });

    this.q('#quiz-export-btn').addEventListener('click', () => {
      if (!this.currentQuiz) return;
      downloadQuizHtml(this.currentQuiz, this.edition);
      this.setStatus(`已导出离线 HTML 试卷（默认${this.edition === 'teacher' ? '教师版' : '学生版'}，打开后仍可随时切换版本）。`, 'success');
    });
  }

  setMode(nextMode) {
    this.mode = nextMode === 'variant' ? 'variant' : 'topic';
    this.container.querySelectorAll('[data-quiz-mode]').forEach((btn) => {
      const active = btn.dataset.quizMode === this.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    this.q('#quiz-variant-section').hidden = this.mode !== 'variant';
    if (this.mode !== 'variant') {
      this.stopPhoneSession();
      this.q('#quiz-phone-panel').hidden = true;
    }
  }

  totalQuestions() {
    return Object.values(this.counts).reduce((sum, n) => sum + n, 0);
  }

  adjustCount(typeId, delta) {
    const current = this.counts[typeId] ?? 0;
    const total = this.totalQuestions();
    const next = current + delta;
    if (next < 0 || next > 10) return;
    if (delta > 0 && total >= MAX_TOTAL_QUESTIONS) {
      this.setStatus(`单次最多生成 ${MAX_TOTAL_QUESTIONS} 道题，保证命题质量与速度。`, 'error');
      return;
    }
    this.counts[typeId] = next;
    this.syncCountsUI();
  }

  syncCountsUI() {
    const total = this.totalQuestions();
    let estScore = 0;
    for (const item of TYPE_ITEMS) {
      const n = this.counts[item.id] ?? 0;
      estScore += n * item.unitScore;
      const valEl = this.q(`[data-count-val="${item.id}"]`);
      if (valEl) valEl.textContent = String(n);
      const minusBtn = this.q(`[data-step="${item.id}"][data-delta="-1"]`);
      const plusBtn = this.q(`[data-step="${item.id}"][data-delta="1"]`);
      if (minusBtn) minusBtn.disabled = n <= 0;
      if (plusBtn) plusBtn.disabled = n >= 10 || total >= MAX_TOTAL_QUESTIONS;
    }
    const summary = this.q('#quiz-total-summary');
    if (summary) summary.textContent = `共 ${total} / ${MAX_TOTAL_QUESTIONS} 题 · 约 ${estScore} 分`;
  }

  setStatus(message, state = '') {
    const el = this.q('#quiz-status');
    if (!el) return;
    el.textContent = message;
    if (state) el.setAttribute('data-state', state);
    else el.removeAttribute('data-state');
  }

  clearReferenceImage() {
    this.visionAbort?.abort();
    if (this.refPreviewUrl) {
      URL.revokeObjectURL(this.refPreviewUrl);
      this.refPreviewUrl = null;
    }
    const thumb = this.q('#quiz-ref-thumb');
    thumb.removeAttribute('src');
    thumb.hidden = true;
    this.q('#quiz-clear-ref').hidden = true;
  }

  async handleReferenceImage(blob) {
    if (blob.size > 15 * 1024 * 1024) {
      this.setStatus('图片超过 15 MB，请压缩或裁剪后再上传。', 'error');
      return;
    }
    this.clearReferenceImage();
    this.refPreviewUrl = URL.createObjectURL(blob);
    const thumb = this.q('#quiz-ref-thumb');
    thumb.src = this.refPreviewUrl;
    thumb.hidden = false;
    this.q('#quiz-clear-ref').hidden = false;

    this.recognizing = true;
    this.visionAbort = new AbortController();
    this.setStatus('正在识别参考题图片中的文字与物理条件，请稍候…');
    try {
      const dataUrl = await blobToDataUrl(blob);
      const res = await recognizePaper(dataUrl, { signal: this.visionAbort.signal });
      const refArea = this.q('#quiz-ref-text');
      refArea.value = res.questionText;
      this.setStatus('参考题识别完成！可核对或微调文字后点击「开始 AI 出题」生成举一反三变式题。', 'success');
    } catch (error) {
      if (error?.name === 'AbortError') return;
      this.setStatus(`识图失败：${error.message || '请稍后重试或手动粘贴题目内容'}`, 'error');
    } finally {
      this.recognizing = false;
      this.visionAbort = null;
    }
  }

  stopPhoneSession() {
    this.phoneSequence += 1;
    window.clearTimeout(this.phoneTimer);
    if (this.phoneToken) {
      void deleteMobileUploadSession(this.phoneToken).catch(() => {});
      this.phoneToken = null;
    }
  }

  async startPhoneSession() {
    this.stopPhoneSession();
    const seq = this.phoneSequence;
    const panel = this.q('#quiz-phone-panel');
    const status = this.q('#quiz-phone-status');
    const qr = this.q('#quiz-phone-qr');
    const addrWrap = this.q('#quiz-phone-addr-wrap');
    const addrSelect = this.q('#quiz-phone-addr');
    const expiry = this.q('#quiz-phone-expiry');

    panel.hidden = false;
    qr.hidden = true;
    status.textContent = '正在创建手机上传会话…';
    expiry.textContent = '';

    try {
      const data = await createMobileUploadSession();
      if (seq !== this.phoneSequence) {
        void deleteMobileUploadSession(data.pcToken).catch(() => {});
        return;
      }
      this.phoneToken = data.pcToken;
      const { base, addresses } = mobileUploadBase(data.baseUrl, window.location.origin, data.addresses);
      addrSelect.replaceChildren();
      addresses.forEach((a) => addrSelect.add(new Option(a, a)));
      addrWrap.hidden = addresses.length < 2;

      const QRCode = await import('qrcode');
      const renderQr = async () => {
        const origin = new URL(base);
        if (addresses.length) origin.hostname = addrSelect.value;
        const mobileUrl = new URL('/mobile-upload.html', origin);
        mobileUrl.hash = data.mobileToken;
        const url = await QRCode.toDataURL(mobileUrl.href, { width: 200, margin: 2, errorCorrectionLevel: 'M' });
        if (seq === this.phoneSequence) {
          qr.src = url;
          qr.hidden = false;
        }
      };
      addrSelect.onchange = () => void renderQr().catch(() => { status.textContent = '二维码更新失败'; });
      await renderQr();
      expiry.textContent = `有效期至 ${new Date(data.expiresAt).toLocaleTimeString('zh-CN')}`;
      status.textContent = '请使用微信扫一扫拍照上传参考题';
      this.pollPhoneSession(seq);
    } catch (error) {
      if (seq === this.phoneSequence) status.textContent = `创建会话失败：${error.message || '请重试'}`;
    }
  }

  async pollPhoneSession(seq) {
    if (seq !== this.phoneSequence || !this.phoneToken) return;
    const status = this.q('#quiz-phone-status');
    try {
      const data = await getMobileUploadSession(this.phoneToken);
      if (seq !== this.phoneSequence) return;
      for (const id of data.images || []) {
        const blob = await getMobileUploadImage(this.phoneToken, id);
        if (seq !== this.phoneSequence) return;
        await deleteMobileUploadImage(this.phoneToken, id).catch(() => {});
        this.stopPhoneSession();
        this.q('#quiz-phone-panel').hidden = true;
        await this.handleReferenceImage(blob);
        return;
      }
      status.textContent = ({
        waiting: '请使用微信扫一扫拍照上传参考题',
        connected: '手机已连接，正在等待拍照裁剪…',
        uploading: '正在接收参考题图片…',
        finished: '上传已结束',
      })[data.state] || '';
      if (data.state === 'finished') return;
      this.phoneTimer = window.setTimeout(() => void this.pollPhoneSession(seq), 1200);
    } catch (error) {
      if (seq !== this.phoneSequence) return;
      if (error.status === 410) {
        status.textContent = '二维码已过期，请重新点击「手机扫码拍照」。';
        this.phoneToken = null;
        return;
      }
      this.phoneTimer = window.setTimeout(() => void this.pollPhoneSession(seq), 3000);
    }
  }

  async submitGenerate() {
    if (this.busy) return;
    const total = this.totalQuestions();
    if (total === 0) {
      this.setStatus('请至少选择 1 道题目。', 'error');
      return;
    }

    const book = curriculum.books.find((b) => b.id === this.bookId);
    const chapter = book?.chapters.find((c) => String(c.id) === String(this.chapterId));
    const topic = this.q('#quiz-topic').value.trim();
    const referenceText = this.mode === 'variant' ? this.q('#quiz-ref-text').value.trim() : '';
    const extraRequirements = this.q('#quiz-extra').value.trim();

    if (!topic && !referenceText && !chapter) {
      this.setStatus(
        this.mode === 'variant'
          ? '请先上传参考题图片并识别，或粘贴参考原题内容。'
          : '请填写知识点/出题要求，或选择教材章节。',
        'error',
      );
      return;
    }

    this.busy = true;
    this.abortController = new AbortController();
    const submitBtn = this.q('#quiz-submit');
    const cancelBtn = this.q('#quiz-cancel');
    submitBtn.disabled = true;
    submitBtn.textContent = '正在命题并校验数据自洽…';
    cancelBtn.hidden = false;
    this.setStatus('AI 正在结合物理规律命制试题与分步解析，通常需 10–35 秒…');
    this.renderLoading();

    try {
      const payload = {
        topic,
        referenceText,
        bookLabel: book?.label || '',
        chapterLabel: chapter ? `第 ${chapter.id} 章 ${chapter.title}` : '',
        extraRequirements,
        difficulty: this.difficulty,
        counts: { ...this.counts },
      };
      const result = await requestGenerateQuiz(payload, { signal: this.abortController.signal });
      this.currentQuiz = result.quiz;
      this.lastMeta = result.meta || null;
      saveQuizToStorage(this.currentQuiz);
      const seconds = result.meta?.elapsedMs ? (result.meta.elapsedMs / 1000).toFixed(1) : '?';
      const fallbackNote = result.meta?.fallbackUsed ? '（已自动切换备用模型）' : '';
      this.setStatus(
        `出题完成！共 ${this.currentQuiz.questions.length} 题，满分 ${this.currentQuiz.totalScore} 分，耗时 ${seconds}s${fallbackNote}。`,
        'success',
      );
      this.renderPreview();
    } catch (error) {
      if (error?.name === 'AbortError') {
        this.setStatus('已取消本次出题。');
      } else {
        this.setStatus(`出题失败：${error.message || '请稍后重试'}`, 'error');
      }
      this.renderPreview();
    } finally {
      this.busy = false;
      this.abortController = null;
      submitBtn.disabled = false;
      submitBtn.textContent = '✦ 开始 AI 出题';
      cancelBtn.hidden = true;
    }
  }

  renderLoading() {
    this.q('#quiz-print-btn').disabled = true;
    this.q('#quiz-export-btn').disabled = true;
    this.q('#quiz-preview-body').innerHTML = `
      <div class="quiz-loading" aria-busy="true">
        <div class="quiz-skeleton-line w-60"></div>
        <div class="quiz-skeleton-line w-90"></div>
        <div class="quiz-skeleton-line w-75"></div>
        <div class="quiz-skeleton-line w-90"></div>
        <div class="quiz-skeleton-line w-75"></div>
      </div>`;
  }

  renderPreview() {
    const body = this.q('#quiz-preview-body');
    const printBtn = this.q('#quiz-print-btn');
    const exportBtn = this.q('#quiz-export-btn');

    if (!this.currentQuiz) {
      printBtn.disabled = true;
      exportBtn.disabled = true;
      body.innerHTML = `
        <div class="quiz-empty">
          <span class="quiz-empty-icon" aria-hidden="true">✦</span>
          <h2>准备好开始 AI 出题了</h2>
          <p>在左侧选择教材章节或输入知识点，也可以切换到「参考图举一反三」上传一道原题照片。生成后支持一键切换<strong>学生版 / 教师版</strong>，并直接打印或导出 100% 离线 HTML 试卷。</p>
        </div>`;
      return;
    }

    printBtn.disabled = false;
    exportBtn.disabled = false;
    body.innerHTML = `
      <div class="quiz-paper-host" id="quiz-paper-host" data-edition="${this.edition}">
        ${renderQuizPaperHtml(this.currentQuiz)}
      </div>`;
  }

  dispose() {
    this.abortController?.abort();
    this.visionAbort?.abort();
    this.stopPhoneSession();
    this.clearReferenceImage();
  }
}

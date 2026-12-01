import { checkDimensionConsistency } from '../ui/sceneContract.js';
import { ScenePreview } from '../ui/ScenePreview.js';
import { validateParameters } from '../utils/validation.js';
import { currentAiResult, GENERATION_LABELS, latestAttempt } from './PrepTasks.js';

const escape = (s) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const CAMERA_LABELS = { overview: '总览', follow: '跟随', firstPerson: '第一人称' };
const TIER_LABELS = {
  basic: '基础档 · 极速生成',
  enhanced: '精修档 · 高强度思考',
  premium: '旗舰档 · qwen4-max 深度思考',
};
const STAGE_WIDTH = 1280;
const STAGE_HEIGHT = 720;

const STAGE_INDEX = {
  queued: 0,
  cache_check: 0,
  local_route: 0,
  domain_gate: 1,
  planning: 1,
  planning_degraded: 1,
  planned: 1,
  coding: 2,
  coder_fallback: 2,
  validating: 3,
  self_healing: 3,
  verifying_frame: 3,
  done: 4,
};

export class PrepDemo {
  constructor(host, { root = host, definitions = [], onOpenModel, onChange, onGenerate, onPrepareModel, modelsSlot, tasks } = {}) {
    this.host = host;
    this.root = root;
    this.models = definitions.filter(m => m.status !== 'planned' && m.available);
    this.onOpenModel = onOpenModel;
    this.onChange = onChange;
    this.tasks = tasks;
    this.onGenerate = onGenerate;
    this.onPrepareModel = onPrepareModel;
    this.sequence = 0;
    this.zoomMode = 'fit'; // 'fit' | 'actual'
    this.lastScale = 1;
    this.pendingFeedbackRating = null; // 'neutral' | 'unsatisfied' | null
    this.selectedFeedbackTags = new Set();
    this.modificationDrafts = new Map();
    this.completedModifications = new Set();

    host.innerHTML = `
      <div class="prep-stage-layout">
        <section class="prep-stage-main" aria-label="演示画布舞台">
          <div class="prep-stage-toolbar">
            <div class="prep-stage-toolbar-group">
              <span class="prep-dim-group" role="radiogroup" aria-label="演示维度">
                <label><input type="radio" name="prep-dimension" value="2D"> 2D</label>
                <label><input type="radio" name="prep-dimension" value="3D"> 3D</label>
              </span>
              <button type="button" class="prep-primary" id="prep-generate">生成初始演示</button>
              <button type="button" class="prep-secondary" id="prep-retry-generation" hidden>重试生成</button>
              <button type="button" class="prep-secondary" id="prep-cancel-generation" hidden>取消生成</button>
            </div>
            <div class="prep-stage-toolbar-group">
              <label class="prep-toolbar-field">速度
                <select id="prep-demo-speed">
                  <option value="0.5">0.5×</option>
                  <option value="1" selected>1×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                </select>
              </label>
              <label class="prep-toolbar-field">视角
                <select id="prep-demo-camera" disabled>
                  <option value="overview">总览</option>
                </select>
              </label>
              <button class="prep-secondary" id="prep-demo-reset" type="button" disabled>重新加载</button>
              <label id="prep-preview-choice" class="prep-toolbar-field" hidden>历史版本
                <select id="prep-preview-select"></select>
              </label>
              <div class="prep-zoom-group" aria-label="画布缩放控制">
                <span class="prep-zoom-badge" id="prep-zoom-ratio">1280×720 · —</span>
                <button type="button" class="prep-secondary" id="prep-zoom-toggle" aria-pressed="false">100% 实际大小</button>
              </div>
            </div>
          </div>

          <div class="prep-stage-statusline">
            <span id="prep-generation-status" role="status"></span>
            <span id="prep-demo-status" role="status"></span>
            <span id="prep-demo-meta"></span>
          </div>

          <div class="prep-canvas-viewport" id="prep-canvas-viewport" data-zoom-mode="fit">
            <div class="prep-canvas-empty" id="prep-canvas-empty">
              <div class="prep-canvas-empty-icon" aria-hidden="true">▶</div>
              <strong>1280×720 标准教学演示舞台</strong>
              <p>选择 2D / 3D 并点击「生成初始演示」，系统将优先秒载本地精品模型库与缓存；长尾题自动走“物理大脑推导 → 代码合成 → 自动体检”流水线。</p>
            </div>

            <div id="prep-skeleton" class="prep-skeleton" hidden>
              <div class="prep-skeleton-inner">
                <div class="prep-skeleton-head">
                  <span class="prep-skeleton-pulse" aria-hidden="true"></span>
                  <div>
                    <strong id="prep-skeleton-title">AI 物理演示引擎正在构建场景…</strong>
                    <p id="prep-skeleton-sub">优先保证物理方程与临界条件准确，生成完毕后将自动无缝渲染。</p>
                  </div>
                </div>
                <div class="prep-skeleton-badges" id="prep-skeleton-badges"></div>
                <ol class="prep-skeleton-steps" id="prep-skeleton-steps">
                  <li data-idx="0">1. 本地缓存与精品模型库极速路由</li>
                  <li data-idx="1" id="prep-skel-step-1">2. 学科域闸门 + 物理内核蓝图规划</li>
                  <li data-idx="2">3. deepseek-flash 场景代码流式合成</li>
                  <li data-idx="3">4. 静态代码与首帧沙盒自动体检</li>
                </ol>
                <div class="prep-skeleton-canvas" aria-hidden="true">
                  <div class="prep-skeleton-orbit"></div>
                  <div class="prep-skeleton-bars"><span></span><span></span><span></span></div>
                </div>
                <p class="prep-skeleton-metric" id="prep-skeleton-metric"></p>
              </div>
            </div>

            <div id="prep-demo-result" class="prep-canvas-result" hidden>
              <div class="prep-canvas-scaler" id="prep-canvas-scaler">
                <iframe id="prep-demo-frame" title="AI 生成的演示" sandbox="allow-scripts" hidden></iframe>
              </div>
            </div>
          </div>
        </section>

        <aside class="prep-stage-sidebar" aria-label="演示验收与调整">
          <div class="prep-side-card prep-feedback-card" id="prep-feedback-card" hidden>
            <div class="prep-side-card-head prep-feedback-head">
              <h3>生成效果满意度</h3>
              <span class="prep-tag" id="prep-tier-badge">基础档</span>
            </div>
            <p class="prep-feedback-tip">首次默认生成纯净「定性情景」演示；确认定性准确后可按需增量加入独立「定量分析」画布，不满意也可阶梯升档重做。</p>
            <div class="prep-feedback-ratings" role="group" aria-label="满意度评价">
              <button type="button" class="prep-rate-btn" data-rate="satisfied">满意（定性准确）</button>
              <button type="button" class="prep-rate-btn" data-rate="neutral">一般满意</button>
              <button type="button" class="prep-rate-btn" data-rate="unsatisfied">很不满意</button>
            </div>
            <p class="prep-feedback-saved" id="prep-feedback-saved" hidden></p>
            <div class="prep-quant-prompt" id="prep-quant-prompt" hidden>
              <div class="prep-quant-copy">
                <strong>定性情景已确认无误，是否需要加入「定量分析」？</strong>
                <p>将在当前定性演示 HTML 基础上增量新增「定性情景 / 定量分析」一键切换按钮与独立定量画布（质点受力分析图 + 机械运动描述与曲线），绝不在原物体上叠箭头。</p>
              </div>
              <div class="prep-demo-controls">
                <button type="button" class="prep-primary" id="prep-quant-add">需要 · 加入定量分析</button>
                <button type="button" class="prep-secondary" id="prep-quant-skip">暂不需要</button>
              </div>
            </div>
            <div class="prep-feedback-panel" id="prep-feedback-panel" hidden>
              <div class="prep-feedback-notice" id="prep-feedback-notice"></div>
              <div class="prep-feedback-tags" id="prep-feedback-tags" aria-label="常见问题（可选）">
                <button type="button" class="prep-chip-btn" data-fb-tag="物理规律或临界条件有误">物理规律有误</button>
                <button type="button" class="prep-chip-btn" data-fb-tag="读数卡片或按钮遮挡主体">画面遮挡</button>
                <button type="button" class="prep-chip-btn" data-fb-tag="动画运动不流畅或穿模">动画不流畅</button>
                <button type="button" class="prep-chip-btn" data-fb-tag="缺少关键受力矢量或实时读数">缺矢量/读数</button>
              </div>
              <label class="prep-field">
                <span>补充具体问题（可选，留空也可直接升档重生成）</span>
                <textarea id="prep-feedback-note" rows="2" placeholder="例如：桥底支持力矢量方向画反了"></textarea>
              </label>
              <div class="prep-demo-controls">
                <button type="button" class="prep-primary" id="prep-feedback-upgrade">升级重生成</button>
                <button type="button" class="prep-text-button" id="prep-feedback-cancel">取消</button>
              </div>
            </div>
          </div>

          <div class="prep-side-card">
            <div class="prep-field">
              <label for="prep-modification">修改当前演示（优化与调整）</label>
              <textarea id="prep-modification" rows="3" placeholder="例如：把倾角改成 45° 并显示摩擦力矢量（命中本地成品时也将按此意见生成专属定制版）"></textarea>
              <div class="prep-demo-controls">
                <button type="button" class="prep-primary" id="prep-modify">修改场景</button>
                <button type="button" class="prep-secondary" id="prep-restore-version" hidden>恢复此版本</button>
              </div>
              <p id="prep-modify-status" role="status"></p>
            </div>
          </div>

          <div id="prep-sidebar-save-slot"></div>

          <section class="prep-card prep-models-card" id="prep-models-details" aria-label="已有模型库搜索">
            <div class="prep-card-head">
              <div><span class="prep-kicker">MODEL LIBRARY</span><h2>已有模型库搜索</h2></div>
              <span class="prep-tag">直接搜索选用</span>
            </div>
            <div class="prep-demo-controls" id="prep-selected-model" hidden>
              <strong></strong>
              <button type="button" class="prep-secondary">打开所选模型</button>
            </div>
            <p id="prep-model-status" class="prep-record-status" role="status"></p>
            <label class="prep-field">
              <span>直接搜索已有物理模型（无需先输入题目）</span>
              <input id="prep-model-search" type="search" placeholder="输入模型名称、章节或知识点，如：拱桥、单摆、斜面">
            </label>
            <div id="prep-models" class="prep-model-list"></div>
          </section>

          <details class="prep-side-details" id="prep-generation-response" hidden>
            <summary>本次协同流水线详情</summary>
            <pre class="prep-original"></pre>
          </details>

          <details class="prep-side-details" id="prep-demo-details-wrap">
            <summary>场景代码与生成详情</summary>
            <pre id="prep-demo-details" class="prep-original"></pre>
          </details>
        </aside>
      </div>`;

    this.q = s => this.root.querySelector(s);
    this.saveSlot = this.q('#prep-sidebar-save-slot');
    const modelsCard = this.q('#prep-models-details');
    if (modelsSlot && modelsCard) modelsSlot.append(modelsCard);
    this.viewportEl = this.q('#prep-canvas-viewport');
    this.scalerEl = this.q('#prep-canvas-scaler');
    this.frameEl = this.q('#prep-demo-frame');
    this.zoomRatioEl = this.q('#prep-zoom-ratio');
    this.zoomToggleEl = this.q('#prep-zoom-toggle');

    this.preview = new ScenePreview(this.frameEl, {
      onCameraModes: modes => {
        const select = this.q('#prep-demo-camera');
        select.replaceChildren();
        for (const mode of new Set(modes)) {
          if (typeof mode === 'string' && Object.hasOwn(CAMERA_LABELS, mode)) select.add(new Option(CAMERA_LABELS[mode], mode));
        }
        select.disabled = !select.options.length;
        if ([...select.options].some(option => option.value === this.pendingCamera)) {
          select.value = this.pendingCamera;
          this.preview.setCamera(this.pendingCamera);
        } else {
          this.pendingCamera = null;
          this.saveSettings({ cameraMode: select.value || null });
        }
      },
      onCameraMode: mode => {
        const select = this.q('#prep-demo-camera');
        if (![...select.options].some(option => option.value === mode)) return;
        if (this.pendingCamera && mode !== this.pendingCamera) return;
        this.pendingCamera = null;
        select.value = mode;
        this.saveSettings({ cameraMode: mode });
      },
    });

    this.q('#prep-models').addEventListener('click', e => {
      const button = e.target.closest('[data-model]');
      if (button) this.openModel(button.dataset.model);
    });
    this.q('#prep-model-search').addEventListener('input', () => this.renderModels());
    this.q('#prep-selected-model button').addEventListener('click', () => this.openModel(this.task?.model?.modelId));
    this.q('#prep-generate').addEventListener('click', () => this.generate());
    this.q('#prep-retry-generation').addEventListener('click', () => {
      const attempt = latestAttempt(this.task);
      if (!this.canRetry(attempt)) return;
      this.tasks.enqueue(this.task, attempt);
    });
    host.querySelectorAll('input[name="prep-dimension"]').forEach(input => input.addEventListener('change', () => {
      if (!this.task) return;
      this.task.dimension = input.value;
      this.task.model = null;
      this.onChange(this.task);
    }));
    this.q('#prep-cancel-generation').addEventListener('click', () => this.tasks.cancel(this.task));
    this.q('#prep-demo-speed').addEventListener('change', e => {
      this.preview.setSpeed(e.target.value);
      this.saveSettings({ speed: Number(e.target.value) });
    });
    this.q('#prep-demo-camera').addEventListener('change', e => {
      this.pendingCamera = null;
      this.preview.setCamera(e.target.value);
      this.saveSettings({ cameraMode: e.target.value });
    });
    this.q('#prep-demo-reset').addEventListener('click', () => {
      if (this.shown) this.runPreview(++this.sequence);
    });
    this.q('#prep-preview-select').addEventListener('change', event => {
      this.previewRequest = event.target.value;
      this.sync(this.task, this.visible);
    });
    this.q('#prep-modification').addEventListener('input', event => {
      if (this.task) this.modificationDrafts.set(this.task.taskId, event.target.value);
    });
    this.q('#prep-modify').addEventListener('click', () => {
      const instruction = this.q('#prep-modification').value.trim();
      const base = this.shown;
      if (!instruction || !base || !this.task?.confirmationValid || base.confirmationId !== this.task.confirmationId || base.dimension !== this.task.dimension) return;
      const history = [...(base.modification?.history || []), ...(base.modification ? [base.modification.instruction] : [])];
      const fromLocalAsset = Boolean(base.localAsset?.htmlUrl);
      this.tasks.enqueue(this.task, null, {
        fromLocalAsset,
        sceneCode: fromLocalAsset ? null : base.scene.sceneCode,
        sceneMetadata: base.scene.sceneMetadata,
        instruction,
        history,
      });
    });
    this.q('#prep-restore-version').addEventListener('click', () => {
      if (!this.shown || this.shown.confirmationId !== this.task.confirmationId || this.shown.dimension !== this.task.dimension) return;
      this.task.activeSceneId = this.shown.requestId;
      this.task.model = null;
      this.previewRequest = '';
      this.onChange(this.task);
    });
    this.zoomToggleEl.addEventListener('click', () => {
      this.setZoomMode(this.zoomMode === 'fit' ? 'actual' : 'fit');
    });

    this.q('#prep-feedback-card').addEventListener('click', (event) => {
      const rateBtn = event.target.closest('[data-rate]');
      if (rateBtn) {
        this.selectFeedbackRating(rateBtn.dataset.rate);
        return;
      }
      const tagBtn = event.target.closest('[data-fb-tag]');
      if (tagBtn) {
        const tag = tagBtn.dataset.fbTag;
        if (this.selectedFeedbackTags.has(tag)) this.selectedFeedbackTags.delete(tag);
        else this.selectedFeedbackTags.add(tag);
        tagBtn.classList.toggle('is-selected', this.selectedFeedbackTags.has(tag));
      }
    });
    this.q('#prep-feedback-cancel').addEventListener('click', () => {
      this.resetFeedbackPanel();
      this.renderFeedbackCard();
    });
    this.q('#prep-feedback-upgrade').addEventListener('click', () => this.triggerFeedbackUpgrade());
    this.q('#prep-quant-add').addEventListener('click', () => this.triggerAddQuantitative());
    this.q('#prep-quant-skip').addEventListener('click', () => {
      if (!this.shown) return;
      this.shown.quantDeclined = true;
      this.onChange(this.task);
      this.renderFeedbackCard();
    });

    this.resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => this.updateCanvasScale())
      : null;
    if (this.resizeObserver && this.viewportEl) {
      this.resizeObserver.observe(this.viewportEl);
    }

    this.renderModels();
    this.updateCanvasScale();
  }

  setZoomMode(mode) {
    this.zoomMode = mode === 'actual' ? 'actual' : 'fit';
    this.updateCanvasScale();
  }

  refreshScale() {
    requestAnimationFrame(() => this.updateCanvasScale());
  }

  updateCanvasScale() {
    if (!this.viewportEl || !this.scalerEl || !this.frameEl) return;
    this.viewportEl.dataset.zoomMode = this.zoomMode;
    if (this.zoomMode === 'actual') {
      this.lastScale = 1;
      this.scalerEl.style.width = `${STAGE_WIDTH}px`;
      this.scalerEl.style.height = `${STAGE_HEIGHT}px`;
      this.frameEl.style.transform = 'scale(1)';
      this.zoomRatioEl.textContent = `${STAGE_WIDTH}×${STAGE_HEIGHT} · 100%`;
      this.zoomToggleEl.textContent = '适应预览框';
      this.zoomToggleEl.setAttribute('aria-pressed', 'true');
      return;
    }

    const styles = window.getComputedStyle(this.viewportEl);
    const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    const padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    const availW = this.viewportEl.clientWidth - padX;
    const availH = this.viewportEl.clientHeight - padY;
    if (availW <= 0 || availH <= 0) return;

    const scale = Math.max(0.2, Math.min(availW / STAGE_WIDTH, availH / STAGE_HEIGHT, 1));
    this.lastScale = scale;
    this.scalerEl.style.width = `${Math.round(STAGE_WIDTH * scale)}px`;
    this.scalerEl.style.height = `${Math.round(STAGE_HEIGHT * scale)}px`;
    this.frameEl.style.transform = `scale(${scale})`;
    this.zoomRatioEl.textContent = `${STAGE_WIDTH}×${STAGE_HEIGHT} · ${Math.round(scale * 100)}%`;
    this.zoomToggleEl.textContent = '100% 实际大小';
    this.zoomToggleEl.setAttribute('aria-pressed', 'false');
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.stopPreview();
    this.preview.dispose();
  }

  stopPreview() {
    this.sequence++;
    this.preview.stop();
    this.shown = null;
    this.pendingCamera = null;
    this.q('#prep-demo-camera').replaceChildren();
    this.q('#prep-demo-camera').disabled = true;
    this.q('#prep-demo-result').hidden = true;
    this.q('#prep-demo-reset').disabled = true;
    this.q('#prep-demo-status').textContent = '';
    this.q('#prep-demo-meta').textContent = '';
    const detailsEl = this.q('#prep-demo-details');
    if (detailsEl) detailsEl.textContent = '';
    const detailsWrap = this.q('#prep-demo-details-wrap');
    if (detailsWrap) detailsWrap.open = false;
    this.resetFeedbackPanel();
    const fbCard = this.q('#prep-feedback-card');
    if (fbCard) fbCard.hidden = true;
  }

  resetFeedbackPanel() {
    this.pendingFeedbackRating = null;
    this.selectedFeedbackTags.clear();
    const panel = this.q('#prep-feedback-panel');
    if (panel) panel.hidden = true;
    const note = this.q('#prep-feedback-note');
    if (note) note.value = '';
    this.q('#prep-feedback-tags')?.querySelectorAll('[data-fb-tag]').forEach(btn => btn.classList.remove('is-selected'));
  }

  selectFeedbackRating(rating) {
    if (!this.shown || this.shown.localAsset) return;
    if (rating === 'satisfied') {
      this.shown.userRating = 'satisfied';
      this.shown.quantDeclined = false;
      this.resetFeedbackPanel();
      this.onChange(this.task);
      this.renderFeedbackCard();
      return;
    }
    this.pendingFeedbackRating = rating;
    this.renderFeedbackCard();
    this.q('#prep-feedback-note')?.focus({ preventScroll: true });
  }

  renderFeedbackCard() {
    const card = this.q('#prep-feedback-card');
    if (!card) return;
    const result = this.shown;
    const attempt = latestAttempt(this.task);
    const busy = ['queued', 'running'].includes(attempt?.status);
    const show = Boolean(result && !result.localAsset && this.task?.confirmationValid && !busy);
    card.hidden = !show;
    if (!show) return;

    const hasQuant = Boolean(result.hasQuantitative || result.enrichQuantitative || result.response?.pipeline?.hasQuantitative);
    const tier = result.response?.pipeline?.qualityTier || result.qualityTier || 'basic';
    const badge = this.q('#prep-tier-badge');
    badge.textContent = hasQuant ? '定性 + 定量双画布' : (TIER_LABELS[tier] || TIER_LABELS.basic);
    badge.className = `prep-tag ${(hasQuant || tier === 'premium') ? 'is-ok' : tier === 'enhanced' ? 'is-warn' : ''}`;

    const activeRate = this.pendingFeedbackRating || result.userRating || null;
    card.querySelectorAll('[data-rate]').forEach(btn => {
      const r = btn.dataset.rate;
      btn.classList.toggle('is-active', activeRate === r);
      btn.disabled = busy;
    });

    const savedEl = this.q('#prep-feedback-saved');
    const quantPrompt = this.q('#prep-quant-prompt');
    const showQuantPrompt = Boolean(result.userRating === 'satisfied' && !this.pendingFeedbackRating && !hasQuant && !result.quantDeclined);
    if (quantPrompt) {
      quantPrompt.hidden = !showQuantPrompt;
      const addBtn = this.q('#prep-quant-add');
      if (addBtn) addBtn.disabled = busy;
    }

    if (hasQuant && !this.pendingFeedbackRating) {
      savedEl.hidden = false;
      savedEl.textContent = '已加入「定量分析」独立画布，可在画布内点击按钮在定性情景与定量分析之间一键切换。';
    } else if (result.userRating === 'satisfied' && result.quantDeclined && !this.pendingFeedbackRating) {
      savedEl.hidden = false;
      savedEl.textContent = '已保持纯净定性演示（可直接保存或导出 HTML；重新点击「满意」可随时开启定量扩展）。';
    } else if (result.userRating === 'satisfied' && !this.pendingFeedbackRating) {
      savedEl.hidden = true;
      savedEl.textContent = '';
    } else {
      savedEl.hidden = true;
      savedEl.textContent = '';
    }

    const panel = this.q('#prep-feedback-panel');
    if (!this.pendingFeedbackRating) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const notice = this.q('#prep-feedback-notice');
    const upgradeBtn = this.q('#prep-feedback-upgrade');
    if (this.pendingFeedbackRating === 'neutral') {
      notice.className = 'prep-feedback-notice is-enhanced';
      notice.textContent = '将升级为「高强度精修档（deepseek-flash 高思考强度）」，保留当前场景结构定向精修，思考时间会略微增加，请稍候。';
      upgradeBtn.textContent = '高强度精修重生成';
    } else {
      notice.className = 'prep-feedback-notice is-premium';
      notice.textContent = '将升级为「旗舰深度档（qwen4-max 高强度思考 + deepseek-flash 高强度重写）」，推倒重新推导物理蓝图。正在使用高参数模型思考，可能会耗费更多时间，请稍等。';
      upgradeBtn.textContent = '启用 qwen4-max 深度重做';
    }
    upgradeBtn.disabled = busy;
  }

  triggerFeedbackUpgrade() {
    const base = this.shown;
    const rating = this.pendingFeedbackRating;
    if (!base || base.localAsset || !rating || !this.task?.confirmationValid) return;
    const tags = [...this.selectedFeedbackTags];
    const note = (this.q('#prep-feedback-note')?.value || '').trim();
    const parts = [];
    if (tags.length) parts.push(`重点修正以下问题：${tags.join('；')}`);
    if (note) parts.push(`教师补充说明：${note}`);
    const instruction = parts.join('\n');
    const feedback = { rating, tags, note };
    base.userRating = rating;

    const qualityTier = rating === 'unsatisfied' ? 'premium' : 'enhanced';
    const history = [...(base.modification?.history || []), ...(base.modification ? [base.modification.instruction] : [])];
    const modification = qualityTier === 'enhanced'
      ? {
        fromLocalAsset: false,
        sceneCode: base.scene.sceneCode,
        sceneMetadata: base.scene.sceneMetadata,
        instruction,
        history,
      }
      : (instruction ? {
        fromLocalAsset: false,
        sceneCode: null,
        sceneMetadata: base.scene.sceneMetadata,
        instruction,
        history: [],
      } : null);

    this.resetFeedbackPanel();
    this.tasks.enqueue(this.task, null, modification, {
      qualityTier,
      bypassCache: true,
      feedback,
    });
  }

  triggerAddQuantitative() {
    const base = this.shown;
    if (!base || base.localAsset || !this.task?.confirmationValid) return;
    const history = [...(base.modification?.history || []), ...(base.modification ? [base.modification.instruction] : [])];
    this.resetFeedbackPanel();
    this.tasks.enqueue(this.task, null, {
      fromLocalAsset: false,
      sceneCode: base.scene.sceneCode,
      sceneMetadata: base.scene.sceneMetadata,
      instruction: '',
      history,
    }, {
      qualityTier: base.response?.pipeline?.qualityTier || base.qualityTier || 'basic',
      enrichQuantitative: true,
      bypassCache: true,
    });
  }

  updateStageSurface(busy) {
    const skeleton = this.q('#prep-skeleton');
    const resultBox = this.q('#prep-demo-result');
    const emptyBox = this.q('#prep-canvas-empty');
    if (busy) {
      skeleton.hidden = false;
      resultBox.hidden = true;
      emptyBox.hidden = true;
      return;
    }
    skeleton.hidden = true;
    const hasResult = Boolean(this.shown);
    resultBox.hidden = !hasResult;
    emptyBox.hidden = hasResult;
    if (hasResult) this.refreshScale();
  }

  renderSkeleton(attempt, busy) {
    const skeleton = this.q('#prep-skeleton');
    if (!skeleton) return;
    if (!busy || !attempt) {
      this.updateStageSurface(false);
      return;
    }
    this.updateStageSurface(true);
    const p = attempt.progress || {};
    const tier = p.qualityTier || attempt.qualityTier || 'basic';
    const isQuant = Boolean(p.enrichQuantitative || attempt.enrichQuantitative);
    const stageIdx = STAGE_INDEX[p.stage] ?? 0;
    this.q('#prep-skeleton-title').textContent = p.label || 'AI 物理演示引擎正在构建场景…';
    this.q('#prep-skeleton-sub').textContent = isQuant
      ? '保留原定性情景纯净无遮挡，正在增量构建独立「定量分析画布」（质点受力分析图 + 机械运动描述与实时曲线）及一键切换按钮…'
      : tier === 'premium'
        ? '正在使用高参数模型 qwen4-max（高强度思考）深度推导物理规律，可能会耗费更多时间，请稍等…'
        : tier === 'enhanced'
          ? '正在使用高思考强度模型定向精修当前演示，思考时间会略微增加，请稍候…'
          : p.themeName
            ? `当前主题：${p.themeName}（${p.domainLabel || '物理仿真'}）`
            : '当前使用极速基础档，先构建纯净定性情景，生成完毕后将无缝渲染。';

    const step1El = this.q('#prep-skel-step-1');
    if (step1El) {
      step1El.textContent = isQuant
        ? '2. 锁定原定性 HTML 情景 + 扩展独立定量画布'
        : tier === 'premium'
          ? '2. 学科域闸门 + qwen4-max 高强度物理蓝图规划'
          : tier === 'enhanced'
            ? '2. 保留场景骨架 + 锁定教师反馈精修目标'
            : '2. 学科域闸门 + deepseek-flash 极速定性规划';
    }

    const badges = [];
    if (isQuant) badges.push('<span class="prep-skel-badge is-gz">增量扩展 · 定性+定量双画布</span>');
    badges.push(`<span class="prep-skel-badge ${tier === 'premium' ? 'is-gz' : tier === 'enhanced' ? 'is-warn' : ''}">${escape(TIER_LABELS[tier] || TIER_LABELS.basic)}</span>`);
    if (p.domainLabel) badges.push(`<span class="prep-skel-badge">${escape(p.domainLabel)}</span>`);
    if (p.themeId === 'guizhou-craft') badges.push('<span class="prep-skel-badge is-gz">黔山山水 · 暖阳风土</span>');
    else if (p.themeId === 'guizhou-warm') badges.push('<span class="prep-skel-badge is-gz">黔山暖阳 · 宣纸实验台</span>');
    else if (p.allowGuizhouStyle === true) badges.push('<span class="prep-skel-badge is-gz">黔山暖阳 · 宣纸风</span>');
    else if (p.allowGuizhouStyle === false) badges.push('<span class="prep-skel-badge is-pure">电磁学 · 学术深蓝</span>');
    if (p.plannerDegraded) badges.push('<span class="prep-skel-badge is-warn">已自动降级跳过规划 · 高强度直出</span>');
    if (p.fallbackUsed) badges.push(`<span class="prep-skel-badge is-warn">跨厂商容灾兜底 · ${escape(p.fallbackModel || 'qwen3.8-flash')}</span>`);
    this.q('#prep-skeleton-badges').innerHTML = badges.join('');

    this.q('#prep-skeleton-steps').querySelectorAll('li').forEach((li) => {
      const idx = Number(li.dataset.idx);
      li.classList.toggle('is-done', idx < stageIdx);
      li.classList.toggle('is-active', idx === stageIdx);
    });

    const metrics = [];
    if (p.thinkingChars) metrics.push(`物理大脑思考 ${p.thinkingChars} 字`);
    if (p.chars) metrics.push(`已流式合成 ${p.chars} 字符（约 ${p.lines || 1} 行）`);
    if (p.planSummary?.phases?.length) metrics.push(`物理阶段：${p.planSummary.phases.join(' → ')}`);
    this.q('#prep-skeleton-metric').textContent = metrics.join(' · ');
  }

  generate() {
    if (!this.task?.dimension || !this.onGenerate?.()) return;
    this.tasks.enqueue(this.task);
  }

  canRetry(attempt) {
    return Boolean(this.task?.confirmationValid && attempt && attempt.confirmationId === this.task.confirmationId &&
      attempt.dimension === this.task.dimension && ['failed', 'canceled', 'interrupted'].includes(attempt.status));
  }

  sync(task, visible) {
    this.visible = visible;
    if (this.task !== task) {
      this.stopPreview();
      this.previewRequest = '';
      this.q('#prep-modification').value = this.modificationDrafts.get(task?.taskId) || '';
      this.q('#prep-model-search').value = '';
      this.renderModels();
    }
    this.task = task;
    const confirmed = Boolean(task?.confirmationValid);
    const attempt = latestAttempt(task);
    const busy = ['queued', 'running'].includes(attempt?.status);
    const modifying = Boolean(attempt?.modification && busy);
    if (attempt?.modification && attempt.status === 'success' && !this.completedModifications.has(attempt.requestId)) {
      this.completedModifications.add(attempt.requestId);
      this.modificationDrafts.delete(task.taskId);
      this.q('#prep-modification').value = '';
      this.previewRequest = '';
    }
    this.host.hidden = !task;
    this.showSelectedModel();
    this.q('#prep-model-search').disabled = !task;
    this.q('#prep-models').inert = !task;
    for (const input of this.host.querySelectorAll('input[name="prep-dimension"]')) {
      input.checked = input.value === task?.dimension;
      input.disabled = !task;
    }
    const canRetry = this.canRetry(attempt);
    const settling = this.tasks.running.has(task?.taskId);
    const deleting = this.tasks.deleting.has(task?.taskId);
    this.q('#prep-generate').hidden = canRetry;
    this.q('#prep-generate').disabled = !task?.dimension || busy || settling || deleting;
    this.q('#prep-retry-generation').hidden = !canRetry;
    this.q('#prep-retry-generation').disabled = settling || deleting;
    this.q('#prep-cancel-generation').hidden = !busy;
    const older = attempt && (!confirmed || attempt.confirmationId !== task.confirmationId || attempt.dimension !== task.dimension);
    const liveProgress = busy && attempt?.progress?.label ? attempt.progress.label : '';
    const status = attempt
      ? [GENERATION_LABELS[attempt.status], attempt.dimension, liveProgress, older ? '使用先前确认或维度' : '', attempt.error?.message].filter(Boolean).join(' · ')
      : confirmed ? '已就绪，点击「生成初始演示」。' : '';
    this.q('#prep-generation-status').textContent = status;
    const details = this.q('#prep-generation-response');
    details.hidden = !attempt?.response;
    if (this.detailAttempt !== attempt || this.detailResponse !== attempt?.response) {
      this.detailAttempt = attempt;
      this.detailResponse = attempt?.response;
      const response = attempt?.response;
      details.open = false;
      details.querySelector('pre').textContent = response
        ? [
          `请求编号 ${attempt.requestId}`,
          response.jobId && `后台任务 ${response.jobId}`,
          response.model && `协同链路 ${response.model}`,
          response.httpStatus != null && `最近一次 HTTP ${response.httpStatus}`,
          response.errorCode && `错误代码 ${response.errorCode}`,
        ].filter(Boolean).join('\n') + `\n\n${response.rawText || response.content || ''}`
        : '';
    }
    const current = task?.model ? null : currentAiResult(task);
    const previous = task?.attempts.filter(item => item.status === 'success' && item !== current) ?? [];
    const choice = this.q('#prep-preview-choice');
    const select = this.q('#prep-preview-select');
    choice.hidden = !previous.length;
    const selected = previous.find(item => item.requestId === this.previewRequest);
    const optionKey = JSON.stringify([current?.requestId, ...previous.map(item => item.requestId)]);
    if (this.previewOptions !== optionKey) {
      this.previewOptions = optionKey;
      select.replaceChildren(new Option(current ? '当前生成演示' : '收起 AI 预览', ''));
      for (const item of previous.toReversed()) {
        const date = new Date(item.finishedAt).toLocaleString('zh-CN', { hour12: false });
        select.add(new Option(`${item.dimension} · ${date}`, item.requestId));
      }
    }
    select.value = selected?.requestId ?? '';
    if (!selected) this.previewRequest = '';
    const result = visible ? selected ?? current : null;
    const eligible = result && confirmed && result.confirmationId === task.confirmationId && result.dimension === task.dimension;
    const modifyButton = this.q('#prep-modify');
    modifyButton.disabled = !eligible || busy || settling || deleting;
    modifyButton.classList.toggle('is-loading', modifying);
    modifyButton.textContent = modifying ? '正在定制场景' : '修改场景';
    this.q('#prep-modification').disabled = !eligible || busy || settling || deleting;
    this.q('#prep-restore-version').hidden = !selected || !eligible;
    this.q('#prep-restore-version').disabled = busy || settling || deleting;
    const modifyStatus = this.q('#prep-modify-status');
    modifyStatus.textContent = modifying ? (attempt?.progress?.label || 'AI 正在根据你的意见定制场景，请稍候……')
      : attempt?.modification && attempt.status === 'success' ? '场景修改完成。'
      : attempt?.modification && attempt.status === 'failed' ? `修改失败：${attempt.error?.message || '请重试'}；当前版本已保留。`
      : attempt?.modification && ['canceled', 'interrupted'].includes(attempt.status) ? `修改未完成：${attempt.error?.message || '已取消'}；当前版本已保留。` : '';
    modifyStatus.classList.toggle('is-error', Boolean(attempt?.modification && ['failed', 'canceled', 'interrupted'].includes(attempt.status)));

    this.renderSkeleton(attempt, visible && busy);

    if (result === this.shown) {
      this.updateStageSurface(visible && busy);
      this.renderFeedbackCard();
      return;
    }
    this.stopPreview();
    if (!result) {
      this.renderSkeleton(attempt, visible && busy);
      return;
    }
    this.shown = result;
    const selection = this.aiSelection(task, result);
    this.showAi(selection);
    const speed = this.q('#prep-demo-speed');
    if (![...speed.options].some(option => Number(option.value) === selection.speed)) {
      speed.add(new Option(`${selection.speed}×`, String(selection.speed)));
    }
    speed.value = String(selection.speed);
    this.preview.setSpeed(selection.speed);
    this.updateStageSurface(visible && busy);
    this.renderFeedbackCard();
    void this.runPreview(++this.sequence);
  }

  saveSettings(settings) {
    if (!this.shown || !this.task) return;
    const id = this.shown.requestId;
    const previous = this.task.previewSettings[id] ?? {};
    if (Object.entries(settings).every(([key, value]) => previous[key] === value)) return;
    this.task.previewSettings[id] = { ...previous, ...settings };
    this.onChange(this.task);
  }

  renderModels() {
    const term = this.q('#prep-model-search').value.trim().toLocaleLowerCase();
    if (!term) { this.q('#prep-models').replaceChildren(); return; }
    const models = this.models.filter(m => [m.name, m.summary, ...(m.tags || [])].join(' ').toLocaleLowerCase().includes(term));
    this.q('#prep-models').innerHTML = models.map(m => `<button class="prep-secondary" type="button" data-model="${escape(m.id)}">${escape(m.name)}</button>`).join('') || '<p>没有找到匹配的模型。</p>';
  }

  modelIssue(selection) {
    if (!selection) return '';
    const model = this.models.find(item => item.id === selection.modelId);
    if (!model) return '该记录的模型在当前版本不可用。';
    const result = validateParameters(model, selection.parameters);
    if (!result.valid) return `模型参数与当前版本不兼容：${result.errors.join('；')}`;
    const options = new Set((model.viewOptions || []).map(option => option.key));
    if (Object.keys(selection.viewOptions).some(key => !options.has(key))) return '模型显示设置与当前版本不兼容。';
    return '';
  }

  showSelectedModel() {
    const row = this.q('#prep-selected-model');
    const model = this.task?.model || null;
    row.hidden = !model;
    row.querySelector('strong').textContent = model ? `已选 ${model.modelName} · 3D` : '';
    const status = this.q('#prep-model-status');
    const issue = this.modelIssue(model);
    status.textContent = issue;
    status.classList.toggle('is-error', Boolean(issue));
  }

  async openModel(id) {
    if (!id || !this.task) return;
    const targetModel = this.models.find(item => item.id === id);
    if (!this.task.confirmationValid && !this.onPrepareModel?.(targetModel?.name || id)) return;
    const { confirmed, taskId, model } = this.task;
    const settings = model?.modelId === id ? model : null;
    const issue = this.modelIssue(settings);
    if (issue) return;
    const status = this.q('#prep-model-status');
    try {
      status.classList.remove('is-error');
      status.textContent = '正在加载模型…';
      await this.onOpenModel(id, settings, confirmed, taskId);
    } catch (error) {
      if (this.task?.taskId === taskId && this.task.confirmed === confirmed) {
        status.classList.add('is-error');
        status.textContent = `模型打开失败：${error.message}`;
      }
    }
  }

  selection(task = this.task) {
    if (!task?.confirmationValid) return null;
    if (task.model) return task.model;
    const result = currentAiResult(task);
    if (!result) return null;
    return this.aiSelection(task, result);
  }

  aiSelection(task, result) {
    const { speed = 1, cameraMode = null } = task.previewSettings[result.requestId] ?? {};
    return {
      kind: 'ai',
      dimension: result.dimension,
      ...result.scene,
      generation: result.response,
      speed,
      cameraMode,
      localAsset: result.localAsset ?? null,
      htmlPath: result.localAsset?.htmlUrl ?? undefined,
    };
  }

  showAi({ sceneCode, sceneMetadata, generation, dimension, localAsset }) {
    const pipe = generation?.pipeline;
    if (localAsset) {
      this.q('#prep-demo-meta').textContent = `本地命中 · ${localAsset.branch === 'guizhou' ? '山隅通象' : '教材实验库'} · ${localAsset.name}（零大模型请求）`;
    } else if (pipe) {
      const tags = [];
      if (pipe.cached) tags.push('本地缓存秒回');
      if (pipe.themeName) tags.push(pipe.themeName);
      if (pipe.plannerDegraded) tags.push('已降级跳过规划');
      if (pipe.fallbackUsed) tags.push(`跨厂商兜底(${pipe.coderModel})`);
      if (pipe.selfHealed || pipe.runtimeRepaired) tags.push('已自动体检自愈');
      const sec = Number.isFinite(generation.elapsedMs) ? `${(generation.elapsedMs / 1000).toFixed(1)} 秒` : '—';
      this.q('#prep-demo-meta').textContent = `${tags.join(' · ') || 'AI 协同生成'} · 链路：${generation.model || '—'} · 耗时 ${sec}`;
    } else if (generation) {
      this.q('#prep-demo-meta').textContent = `模型：${generation.model || generation.requestedModel || '未记录'}；HTTP ${generation.httpStatus ?? '—'}；耗时 ${Number.isFinite(generation.elapsedMs) ? (generation.elapsedMs / 1000).toFixed(1) + ' 秒' : '—'}`;
    } else {
      this.q('#prep-demo-meta').textContent = '未记录生成模型信息。';
    }
    const consistency = localAsset
      ? { message: '本地成品模型，内置 2D/3D 双视图切换，按页面内控件选择视角。' }
      : checkDimensionConsistency(sceneCode, dimension);
    const raw = generation?.rawText ?? generation?.content;
    this.q('#prep-demo-details').textContent = `维度检查：${consistency.message}\nmetadata：\n${JSON.stringify(sceneMetadata, null, 2)}${sceneCode ? `\nsceneCode（${sceneCode.length} 字符）：\n${sceneCode}` : '\nsceneCode：静态本地成品文件（按 URL 直载）'}${raw ? `\n\n流水线详情：\n${raw}` : ''}`;
  }

  async runPreview(seq) {
    const camera = this.q('#prep-demo-camera');
    this.pendingCamera = this.task.previewSettings[this.shown.requestId]?.cameraMode;
    camera.replaceChildren();
    camera.disabled = true;
    this.q('#prep-demo-reset').disabled = true;
    this.q('#prep-demo-status').textContent = '正在加载场景…';
    try {
      const localUrl = this.shown.localAsset?.htmlUrl;
      const result = localUrl
        ? await this.preview.waitForUrl(localUrl)
        : await this.preview.run(this.shown.scene.sceneCode);
      if (seq !== this.sequence) return;
      this.q('#prep-demo-status').textContent = localUrl
        ? `本地模型已直载（${(result.elapsedMs / 1000).toFixed(1)} 秒，未调用大模型）。`
        : `场景已绘制首帧（${(result.elapsedMs / 1000).toFixed(1)} 秒）。`;
      this.refreshScale();
    } catch (error) {
      if (seq === this.sequence) {
        this.preview.stop();
        this.q('#prep-demo-status').textContent = `场景预览失败：${error.message}。可尝试重新加载。`;
      }
    } finally {
      if (seq === this.sequence) {
        this.q('#prep-demo-reset').disabled = false;
      }
    }
  }
}

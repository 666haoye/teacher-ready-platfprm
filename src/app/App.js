import { Engine } from '../core/Engine.js';
import { createRegistry } from '../core/ModelRegistry.js';
import { ChartPanel } from '../ui/ChartPanel.js';
import { HomeView } from '../ui/HomeView.js';
import { PrepView } from '../prep/PrepView.js';
import { QuizView } from '../quiz/QuizView.js';
import { defaultsFor, validateParameters } from '../utils/validation.js';
import { formatValue } from '../utils/format.js';
import { composeSceneImage, downloadBlob } from '../utils/capture.js';
import {
  BOOK_ORDER, chapterLabel,
} from '../data/curriculum.js';
import { renderCatalogTree } from '../ui/catalogTree.js';
import { isGuizhouModel, regionOf } from '../data/domains.js';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

const wait = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms); });

const ICON_SEARCH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.4"/><path d="m16 16 4 4"/></svg>';
const ICON_RESET = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-1.6 5.6"/><path d="M20 4.6V11h-6.2"/></svg>';
const ICON_FOCUS = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/></svg>';
const ICON_EXPORT = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5v11.2"/><path d="m7.6 10.4 4.4 4.4 4.4-4.4"/><path d="M4.5 16.4v2.4a1.7 1.7 0 0 0 1.7 1.7h11.6a1.7 1.7 0 0 0 1.7-1.7v-2.4"/></svg>';
const ICON_FULLSCREEN = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5V9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/></svg>';
const ICON_CATALOG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>';

export class App {
  constructor(root) {
    this.root = root;
    this.registry = createRegistry();
    this.activeDefinition = null;
    this.activeModel = null;
    this.parameters = {};
    this.viewOptions = {};
    this.speed = 1;
    this.search = '';
    this.error = '';
    this.engine = null;
    this.view = null;
    this.viewToken = 0;
    this.selectToken = 0;
    this.modelNavigation = 0;
    this.prepModel = null;
    this.openBooks = new Set(BOOK_ORDER);
    this.listeners = new AbortController();

    this.build();

    this.homeView = new HomeView(this.homeEl, {
      definitions: this.registry.definitions,
      onOpen: (id) => this.openModel(id),
      onEnter: (id) => this.openModel(id),
      onOpenPrep: (prefill) => this.showPrep({ prefill }),
      onOpenQuiz: () => this.showQuiz(),
    });
    this.prepView = new PrepView(this.prepEl, {
      onHome: () => this.showHome(),
      definitions: this.registry.definitions,
      onOpenModel: (id, settings, confirmed, taskId) => this.openModel(id, { prep: { settings, confirmed, taskId } }),
    });
    this.quizView = new QuizView(this.quizEl, {
      onHome: () => this.showHome(),
    });
    this.chartPanel = new ChartPanel(this.root.querySelector('#chart-body'));

    this.bindEvents();
    this.renderCatalog();
    this.renderPanel();
    this.showDiagnostics();

    const params = new URLSearchParams(location.search);
    if (params.get('prep') === '1') {
      this.showPrep({ push: false, immediate: true });
      return;
    }
    if (params.get('quiz') === '1') {
      this.showQuiz({ push: false, immediate: true });
      return;
    }
    const initialId = params.get('model');
    const initial = initialId
      ? this.registry.definitions.find((model) => model.id === initialId && model.status !== 'planned' && model.available)
      : null;
    if (initial) this.openModel(initial.id, { replace: true, immediate: true });
    else this.showHome({ push: false, immediate: true });
  }

  // ─────────────────────────────────────────────────────────────
  // 骨架
  // ─────────────────────────────────────────────────────────────
  build() {
    this.root.innerHTML = `
      <section id="home-view" class="view" aria-label="模型广场"></section>

      <section id="sandbox-view" class="view" aria-label="物理沙盒">
        <div class="shell">
          <button class="catalog-scrim" data-action="catalog-close" aria-label="关闭模型目录" tabindex="-1"></button>
          <aside id="model-catalog-sidebar" class="sidebar" aria-label="模型目录">
            <button class="brand" data-action="home" aria-label="返回模型广场">
              <span class="brand-mark">P</span>
              <span class="brand-copy"><strong>物理沙盒</strong><small>高中力学演示</small></span>
            </button>
            <div class="sidebar-heading"><span>模型库</span><span class="count" id="catalog-count">00</span></div>
            <label class="search-box">${ICON_SEARCH}<input id="model-search" type="search" placeholder="搜索模型或章节" autocomplete="off" aria-label="搜索模型或章节" /></label>
            <nav id="model-catalog" class="catalog" aria-label="物理模型目录"></nav>
            <div class="sidebar-footer">
              <button class="back-home" data-action="home">← 模型广场</button><button class="back-home" data-action="prep-return" hidden>← 返回备课</button>
              <span class="footer-version">v0.2</span>
            </div>
          </aside>

          <main class="main-area">
            <header class="topbar">
              <div class="breadcrumb">
                <button class="crumb-link" data-action="home">返回主页</button>
                <button class="crumb-link crumb-gz" type="button" data-action="guizhou-return" hidden>返回山隅通象</button>
                <button id="catalog-toggle" class="catalog-toggle" type="button" data-action="catalog-toggle" aria-expanded="false" aria-controls="model-catalog-sidebar">${ICON_CATALOG}<span>模型目录</span></button>
                <strong id="page-model-name" class="visually-hidden">准备中</strong>
              </div>
              <div class="topbar-right">
                <button class="crumb-link" type="button" data-action="prep-save" hidden>返回备课保存</button>
                <span class="classroom-chip"><span class="live-dot"></span> 教师演示</span>
                <button class="icon-button" id="camera-reset" title="重置视角" aria-label="重置视角">${ICON_RESET}</button>
                <button class="pill-button" id="focus-button" aria-pressed="false">${ICON_FOCUS}<span>专注模式</span></button>
              </div>
            </header>

            <section class="workspace" aria-label="模型演示工作区">
              <div class="stage-wrap">
                <div id="stage" class="stage">
                  <div id="canvas" class="canvas"></div>
                  <iframe id="html-experiment-frame" class="html-experiment-frame hidden" title="物理交互实验"></iframe>
                  <div id="split-view-indicators" class="split-view-indicators hidden" aria-hidden="true"><span></span><span></span></div>
                  <div class="scene-label">
                    <span class="scene-label-icon">✦</span>
                    <div><strong id="scene-model-name">物理模型</strong><small id="scene-model-caption">选择左侧模型开始演示</small></div>
                  </div>
                  <div id="stage-empty" class="stage-empty"><span class="empty-icon">◌</span><strong>正在准备演示空间</strong><small>加载 3D 场景与模型配置</small></div>
                  <div class="axis-hint"><span class="axis-x">X</span><span class="axis-y">Y</span><span class="axis-z">Z</span><span>世界坐标</span></div>
                  <div id="stage-notice" class="stage-notice hidden"></div>
                  <div class="camera-tip">拖动旋转视角 <span>·</span> 滚轮缩放</div>
                  <button id="focus-exit" class="focus-exit" title="退出专注模式（Esc）">退出专注</button>
                </div>

                  <div id="chart-dock" class="chart-dock hidden">
                    <div class="chart-dock-head">
                      <span class="chart-dock-title">曲线联动</span>
                      <span class="chart-dock-hint" id="chart-hint">随演示实时采样</span>
                      <button id="chart-toggle" class="chart-toggle" aria-label="收起或展开图表" title="收起 / 展开">−</button>
                    </div>
                    <div id="chart-body" class="chart-dock-body"></div>
                  </div>

                <div class="playback-bar">
                  <button id="play-toggle" class="play-button" aria-label="播放或暂停"><span id="play-icon">▶</span><span id="play-label">开始演示</span></button>
                  <button id="step-button" class="transport-button" title="单步前进" aria-label="单步前进">▸│</button>
                  <button id="reset-button" class="transport-button" title="重新开始" aria-label="重新开始">↺</button>
                  <div class="playback-divider"></div>
                  <span class="time-readout"><span class="time-dot"></span><span id="time-value">0.000</span><span class="unit">s</span></span>
                  <div class="playback-spacer"></div>
                  <label class="speed-control"><span>速度</span><select id="speed-select" aria-label="模拟倍速"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
                  <button id="export-button" class="export-button" title="把 3D 画面与曲线导出为 PNG">${ICON_EXPORT}<span>导出图片</span></button>
                  <button id="fullscreen-button" class="transport-button" title="全屏专注" aria-label="全屏专注">${ICON_FULLSCREEN}</button>
                </div>
              </div>

              <aside class="inspector" aria-label="模型控制面板">
                <section class="panel-card model-card">
                  <div class="eyebrow">当前模型</div>
                  <h1 id="inspector-model-name">选择一个模型</h1>
                  <p id="model-chapter" class="model-chapter">人教版 · 高中物理</p>
                  <p id="model-summary" class="model-summary">从左侧模型库打开一个力学主题。</p>
                  <div id="model-tags" class="tag-row"></div>
                </section>
                <section class="panel-card">
                  <div class="section-title-row"><h2>模型参数</h2><button id="restore-parameters" class="text-button">恢复默认</button></div>
                  <div id="parameter-list" class="parameter-list"><p class="muted-copy">选择模型后可调整演示参数。</p></div>
                  <div id="view-option-list" class="view-option-list"></div>
                  <div id="preset-list" class="preset-list"></div>
                </section>
                <section class="panel-card observations-section">
                  <div class="section-title-row"><h2>实时观测</h2><span class="live-label"><span class="live-dot"></span> 实时</span></div>
                  <div id="observation-list" class="observation-list"><div class="observation-empty">模型状态将在这里显示</div></div>
                </section>
                <section class="panel-card insight-card">
                  <div class="insight-heading"><span class="insight-mark">i</span><h2>教学提示</h2></div>
                  <p id="teaching-note">观察物理量随时间的变化，并尝试调整参数比较结果。</p>
                  <div id="assumptions" class="assumptions"></div>
                </section>
              </aside>
            </section>
            <footer class="app-footer"><span>为课堂观察与规律探索而设计</span><span>Vite <span class="footer-separator">·</span> Three.js <span class="footer-separator">·</span> SI 单位制</span></footer>
          </main>
        </div>
      </section>

      <section id="prep-view" class="view prep-view" aria-label="教师备课工作台"></section>

      <section id="quiz-view" class="view quiz-view" aria-label="AI 出题工作台"></section>

      <div id="toast" class="toast" role="status" aria-live="polite"></div>`;

    this.homeEl = this.root.querySelector('#home-view');
    this.sandboxEl = this.root.querySelector('#sandbox-view');
    this.prepEl = this.root.querySelector('#prep-view');
    this.quizEl = this.root.querySelector('#quiz-view');
    this.sidebar = this.root.querySelector('#model-catalog-sidebar');
    this.catalogToggle = this.root.querySelector('#catalog-toggle');
    this.canvas = this.root.querySelector('#canvas');
    this.htmlFrame = this.root.querySelector('#html-experiment-frame');
    this.catalog = this.root.querySelector('#model-catalog');
    this.parameterList = this.root.querySelector('#parameter-list');
    this.viewOptionList = this.root.querySelector('#view-option-list');
    this.observationList = this.root.querySelector('#observation-list');
    this.notice = this.root.querySelector('#stage-notice');
    this.focusButton = this.root.querySelector('#focus-button');
    this.sidebar.inert = true;
  }

  // ─────────────────────────────────────────────────────────────
  // 事件
  // ─────────────────────────────────────────────────────────────
  bindEvents() {
    const { signal } = this.listeners;

    this.root.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="catalog-toggle"]')) this.setCatalogOpen(!this.sandboxEl.classList.contains('catalog-open'));
      if (event.target.closest('[data-action="catalog-close"]')) this.setCatalogOpen(false);
      if (event.target.closest('[data-action="home"]') && !this.prepEl.contains(event.target) && !this.quizEl.contains(event.target)) this.showHome();
      if (event.target.closest('[data-action="guizhou-return"]')) {
        if (this.activeDefinition) this.homeView.gzRegion = regionOf(this.activeDefinition);
        this.showHome({ pane: 'guizhou' });
      }
      if (event.target.closest('[data-action="prep-return"]')) this.showPrep();
      if (event.target.closest('[data-action="prep-save"]')) this.showPrep({ openSave: true });
    });

    this.root.querySelector('#model-search').addEventListener('input', (event) => {
      this.search = event.target.value.trim().toLocaleLowerCase();
      this.renderCatalog();
    });

    this.root.querySelector('#play-toggle').addEventListener('click', () => this.engine?.clock.toggle());
    this.root.querySelector('#step-button').addEventListener('click', () => {
      this.engine?.clock.step();
      this.renderObservations();
    });
    this.root.querySelector('#reset-button').addEventListener('click', () => this.resetModel());
    this.root.querySelector('#restore-parameters').addEventListener('click', () => {
      if (this.activeDefinition) this.applyParameters(defaultsFor(this.activeDefinition));
    });
    this.root.querySelector('#speed-select').addEventListener('change', (event) => {
      this.setSpeed(Number(event.target.value));
    });
    this.root.querySelector('#camera-reset').addEventListener('click', () => this.resetCamera());
    this.root.querySelector('#focus-button').addEventListener('click', () => this.toggleFocus());
    this.root.querySelector('#fullscreen-button').addEventListener('click', () => this.toggleFocus());
    this.root.querySelector('#focus-exit').addEventListener('click', () => this.setFocus(false));
    this.root.querySelector('#chart-toggle').addEventListener('click', () => this.toggleChartDock());
    this.root.querySelector('#export-button').addEventListener('click', () => this.exportScene());

    this.catalog.addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-book-toggle]');
      if (toggle) {
        const group = toggle.closest('.book-group');
        const open = !group.classList.contains('is-open');
        group.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        if (open) this.openBooks.add(toggle.dataset.bookToggle);
        else this.openBooks.delete(toggle.dataset.bookToggle);
        return;
      }
      const button = event.target.closest('[data-model-id]');
      if (button) {
        this.setCatalogOpen(false);
        this.openModel(button.dataset.modelId);
      }
    });

    // 滑块只做视觉跟随，落点（change）才真正应用，避免拖动时不断 reset 模型
    this.parameterList.addEventListener('input', (event) => {
      const key = event.target.dataset.parameterRange;
      if (!key) return;
      const numberInput = this.parameterList.querySelector(`[data-parameter="${key}"]`);
      if (numberInput) numberInput.value = event.target.value;
    });
    this.parameterList.addEventListener('change', (event) => {
      const rangeKey = event.target.dataset.parameterRange;
      const numberKey = event.target.dataset.parameter;
      const toggleKey = event.target.dataset.parameterToggle;
      const selectKey = event.target.dataset.parameterSelect;
      const key = rangeKey ?? numberKey ?? toggleKey ?? selectKey;
      if (!key || !this.activeDefinition) return;
      const parameter = this.activeDefinition.parameters.find((item) => item.key === key);
      const raw = event.target.value;
      const value = parameter?.type === 'number'
        ? Number(raw)
        : parameter?.type === 'boolean'
          ? event.target.checked
          : raw;
      this.applyParameters({ ...this.parameters, [key]: value });
    });

    this.root.querySelector('#preset-list').addEventListener('click', (event) => {
      const button = event.target.closest('[data-preset-id]');
      const preset = this.activeDefinition?.presets.find((item) => item.id === button?.dataset.presetId);
      if (preset) this.applyParameters({ ...this.parameters, ...preset.parameters });
    });

    this.viewOptionList.addEventListener('change', (event) => {
      const key = event.target.dataset.viewOption;
      if (!key || !this.activeModel) return;
      this.viewOptions = { ...this.viewOptions, [key]: event.target.checked };
      this.activeModel.setViewOptions(this.viewOptions);
      this.capturePrepModel();
    });

    window.addEventListener('popstate', () => {
      const params = new URLSearchParams(location.search);
      if (params.get('prep') === '1') {
        this.showPrep({ push: false });
        return;
      }
      if (params.get('quiz') === '1') {
        this.showQuiz({ push: false });
        return;
      }
      const id = params.get('model');
      if (id) this.openModel(id, { push: false });
      else this.showHome({ push: false });
    }, { signal });

    document.addEventListener('fullscreenchange', () => {
      if (document.body.classList.contains('focus-mode') && !document.fullscreenElement) this.setFocus(false);
      this.root.querySelector('#focus-button span').textContent = document.body.classList.contains('focus-mode') ? '退出专注' : '专注模式';
    }, { signal });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.sandboxEl.classList.contains('catalog-open')) {
        event.preventDefault();
        this.setCatalogOpen(false);
        return;
      }
      if (event.target.closest('input, select, textarea')) return;
      if (event.code === 'Space' && this.view === 'sandbox') {
        event.preventDefault();
        this.engine?.clock.toggle();
      } else if (event.key === 'Escape' && document.body.classList.contains('focus-mode') && !document.fullscreenElement) {
        this.setFocus(false);
      } else if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && this.view === 'sandbox') {
        this.toggleFocus();
      }
    }, { signal });
  }

  // ─────────────────────────────────────────────────────────────
  // 视图路由（?model= 是唯一真相）
  // ─────────────────────────────────────────────────────────────
  async openModel(id, { push = true, replace = false, immediate = false, prep = null } = {}) {
    const definition = this.registry.definitions.find((model) => model.id === id);
    if (!definition || definition.status === 'planned' || !definition.available) {
      if (prep) throw new Error('该模型在当前版本不可用。');
      this.showHome();
      return;
    }
    const navigation = ++this.modelNavigation;
    this.setCatalogOpen(false);
    this.capturePrepModel();
    this.prepModel = null;
    const saveButton = this.root.querySelector('[data-action="prep-save"]');
    saveButton.hidden = true;
    await this.showSandbox({ immediate });
    if (navigation !== this.modelNavigation) return;
    this.root.querySelector('[data-action="guizhou-return"]').hidden = !isGuizhouModel(definition);
    if (!definition.htmlPath) this.ensureEngine();
    const loaded = await this.selectModel(id);
    if (navigation !== this.modelNavigation) return;
    if (prep) {
      try {
        if (this.prepView.task?.taskId !== prep.taskId || this.prepView.lastConfirmed !== prep.confirmed || !this.prepView.confirmed) {
          await this.showPrep({ push: false, immediate: true });
          return;
        }
        if (!loaded) throw new Error(this.error || '模型未完成加载。');
        if (!definition.htmlPath) {
          if (prep.settings) {
            const parameters = this.applyParameters(prep.settings.parameters);
            if (!parameters.valid) throw new Error(parameters.errors.join('；'));
          }
          this.setSpeed(prep.settings?.speed ?? 1);
          if (!this.applyViewOptions(prep.settings?.viewOptions || this.viewOptions)) {
            throw new Error('保存的显示设置与当前模型不兼容。');
          }
        }
        this.prepModel = { id, confirmed: prep.confirmed, taskId: prep.taskId };
        this.capturePrepModel();
        saveButton.hidden = false;
      } catch (error) {
        this.showError(error);
        throw error;
      }
    }
    if (push || replace) {
      const url = new URL(location.href);
      url.searchParams.delete('prep');
      url.searchParams.delete('quiz');
      url.searchParams.set('model', id);
      history[replace ? 'replaceState' : 'pushState']({ model: id }, '', url);
    }
  }

  async showHome({ push = true, immediate = false, pane = null } = {}) {
    this.modelNavigation++;
    this.capturePrepModel();
    this.prepModel = null;
    if (this.view !== 'home') {
      this.engine?.clock.pause();
      this.unloadHtmlExperiment();
      // 先同步回到目标首页面板，再切视图：否则 await 恢复后会把用户在过渡期点开的页面覆盖掉
      if (pane === 'guizhou') {
        this.homeView.pane = 'guizhou';
        this.homeView.render();
      } else {
        this.homeView?.reset();
      }
      await this.swapView('home', { immediate });
      this.engine?.setActive(false);
    }
    if (push) history.pushState({}, '', location.pathname);
  }

  async showPrep({ push = true, immediate = false, openSave = false, prefill = '' } = {}) {
    this.modelNavigation++;
    this.capturePrepModel();
    this.prepModel = null;
    if (this.view !== 'prep') {
      this.engine?.clock.pause();
      this.unloadHtmlExperiment();
      await this.swapView('prep', { immediate });
      this.engine?.setActive(false);
    }
    if (push) {
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('prep', '1');
      history.pushState({ prep: true }, '', url);
    }
    if (openSave && this.view === 'prep') this.prepView.showSavePanel();
    if (prefill && this.view === 'prep') void this.prepView.prefillFromSearch(prefill);
  }

  async showQuiz({ push = true, immediate = false } = {}) {
    this.modelNavigation++;
    this.capturePrepModel();
    this.prepModel = null;
    if (this.view !== 'quiz') {
      this.engine?.clock.pause();
      this.unloadHtmlExperiment();
      await this.swapView('quiz', { immediate });
      this.engine?.setActive(false);
    }
    if (push) {
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('quiz', '1');
      history.pushState({ quiz: true }, '', url);
    }
  }

  capturePrepModel() {
    const bound = this.prepModel;
    if (!bound || this.view !== 'sandbox' || this.activeDefinition?.id !== bound.id || !this.activeModel) return;
    this.prepView.useModel({
      kind: 'model', dimension: '3D', modelId: bound.id, modelName: this.activeDefinition.name,
      htmlPath: this.activeDefinition.htmlPath || null,
      parameters: { ...this.parameters }, viewOptions: { ...this.viewOptions }, speed: this.speed,
    }, bound.confirmed, bound.taskId);
  }

  unloadHtmlExperiment() {
    if (!this.htmlFrame) return;
    this.htmlFrame.onload = null;
    this.htmlFrame.onerror = null;
    this.htmlFrame.src = 'about:blank';
    this.htmlFrame.classList.add('hidden');
  }

  setCatalogOpen(open) {
    const wasOpen = this.sandboxEl.classList.contains('catalog-open');
    this.sandboxEl.classList.toggle('catalog-open', open);
    this.catalogToggle.setAttribute('aria-expanded', String(open));
    this.sidebar.inert = !open;
    if (open) this.root.querySelector('#model-search').focus();
    else if (wasOpen && this.view === 'sandbox') this.catalogToggle.focus();
  }

  fitHtmlExperiment() {
    const win = this.htmlFrame.contentWindow;
    const doc = this.htmlFrame.contentDocument;
    if (!win || !doc) return;
    // 两类课件：实验台用 .lab-shell 满屏布局；贵州整页课件自带版式，保留其自然滚动。
    const isLab = Boolean(doc.querySelector('.lab-shell'));
    const styleId = isLab ? 'embedded-lab-layout' : 'embedded-page-layout';
    if (!doc.querySelector(`#${styleId}`)) {
      const style = doc.createElement('style');
      style.id = styleId;
      style.textContent = isLab ? `
        html, body { width: 100%; height: 100%; overflow: hidden; }
        html { scrollbar-width: thin; scrollbar-color: #205749 #ece9de; }
        .lab-shell { height: 100%; min-height: 0; overflow: hidden; }
        .lab-header { flex: 0 0 auto; min-height: 48px; padding: 7px 14px; }
        .lab-workspace {
          flex: 1 1 auto; min-height: 0; overflow: hidden;
          grid-template-columns: minmax(0, 1fr) clamp(280px, 28vw, 360px);
          grid-template-rows: minmax(0, 1fr);
          gap: 12px; padding: 12px;
        }
        .stage-viewport { height: 100%; min-height: 0; max-height: none; }
        .view-pane { min-height: 0; }
        .control-panel {
          height: 100%; min-height: 0; max-height: none; overflow-y: auto;
          scrollbar-width: thin; scrollbar-color: #205749 #ece9de;
        }
        .control-panel::-webkit-scrollbar { width: 7px; }
        .control-panel::-webkit-scrollbar-track { background: #ece9de; border-radius: 99px; }
        .control-panel::-webkit-scrollbar-thumb { background: #205749; border-radius: 99px; }
        @media (max-width: 900px) {
          .lab-workspace { grid-template-columns: minmax(0, 1fr) 280px; gap: 10px; padding: 10px; }
        }
        @media (max-width: 640px) {
          html, body { height: auto; min-height: 100%; overflow-x: hidden; overflow-y: auto; }
          .lab-shell { height: auto; min-height: 100%; overflow: visible; }
          .lab-workspace { display: flex; flex-direction: column; overflow: visible; padding: 10px; }
          .stage-viewport { flex: 0 0 auto; height: max(360px, 62svh); min-height: 360px; }
          .control-panel { height: auto; max-height: none; overflow: visible; }
        }
      ` : `
        html { scrollbar-width: thin; scrollbar-color: #205749 #ece9de; }
        body { scrollbar-width: thin; scrollbar-color: #205749 #ece9de; }
        html::-webkit-scrollbar, body::-webkit-scrollbar { width: 10px; height: 10px; }
        html::-webkit-scrollbar-track, body::-webkit-scrollbar-track { background: #ece9de; }
        html::-webkit-scrollbar-thumb, body::-webkit-scrollbar-thumb {
          background: #205749; border-radius: 99px; border: 2px solid #ece9de;
        }
        html::-webkit-scrollbar-thumb:hover, body::-webkit-scrollbar-thumb:hover { background: #184439; }
      `;
      doc.head.append(style);
    }
    if (isLab) {
      const backLink = doc.querySelector('.lab-back-link');
      if (backLink && !backLink.dataset.catalogBound) {
        backLink.dataset.catalogBound = 'true';
        backLink.textContent = '模型目录';
        backLink.addEventListener('click', (event) => {
          event.preventDefault();
          this.setCatalogOpen(true);
        });
      }
    }
    requestAnimationFrame(() => win.dispatchEvent(new Event('resize')));
  }

  async showSandbox({ immediate = false } = {}) {
    this.root.querySelector('[data-action="prep-return"]').hidden = !this.prepView?.confirmed;
    if (this.view === 'sandbox') return;
    await this.swapView('sandbox', { immediate });
    this.engine?.setActive(true);
    requestAnimationFrame(() => {
      this.engine?.resize();
      this.chartPanel.resize();
    });
  }

  async swapView(next, { immediate = false } = {}) {
    if (this.view === next) return;
    this.setCatalogOpen(false);
    const token = ++this.viewToken;
    const views = { home: this.homeEl, sandbox: this.sandboxEl, prep: this.prepEl, quiz: this.quizEl };
    const previous = this.view;
    const fromEl = views[previous] ?? null;
    const toEl = views[next];
    if (!toEl) return;

    if (fromEl && !immediate) {
      fromEl.classList.add('is-leaving');
      await wait(160);
      if (token !== this.viewToken) return;
      fromEl.classList.remove('is-active', 'is-leaving');
    } else if (fromEl) {
      fromEl.classList.remove('is-active', 'is-leaving');
    }

    if (previous === 'prep') this.prepView.setVisible(false);
    toEl.classList.add('is-active');
    this.view = next;
    if (next === 'prep') {
      this.engine?.setActive(false);
      this.prepView.setVisible(true);
      void this.prepView.records.refresh();
    }
    document.body.classList.toggle('on-home', next === 'home');
    document.body.classList.toggle('on-prep', next === 'prep');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  ensureEngine() {
    if (this.engine) return this.engine;
    this.engine = new Engine(this.canvas, this.registry, {
      onModelChange: (state) => this.handleModelChange(state),
      onModelError: (error) => this.showError(error),
      onClockState: (state) => this.handleClockState(state),
      onFrame: (time) => this.handleFrame(time),
    });
    return this.engine;
  }

  // ─────────────────────────────────────────────────────────────
  // 目录树
  // ─────────────────────────────────────────────────────────────
  renderCatalog() {
    const available = this.registry.definitions.filter((model) => model.status !== 'planned' && model.available);
    const keyword = this.search;
    const filtered = available.filter((model) => {
      const haystack = [model.name, model.summary, ...(model.tags ?? []), chapterLabel(model.curriculumRefs[0])]
        .join(' ')
        .toLocaleLowerCase();
      return !keyword || haystack.includes(keyword);
    });

    this.root.querySelector('#catalog-count').textContent = String(filtered.length).padStart(2, '0');

    // 搜索时强制展开全部册，让命中结果直接可见
    this.catalog.innerHTML = renderCatalogTree(filtered, {
      activeId: this.activeDefinition?.id ?? null,
      openBooks: keyword ? null : this.openBooks,
    });
  }

  // ─────────────────────────────────────────────────────────────
  // 模型切换与面板
  // ─────────────────────────────────────────────────────────────
  async selectModel(id) {
    this.hideError();
    // 并发保护：快速连点 / 首屏 URL 与手动调用重叠时，旧请求可能晚于新请求返回。
    // ModelManager 会让旧请求返回 undefined，这里再用 token 拦一次，避免把 activeModel 覆盖成 null。
    const token = ++this.selectToken;
    try {
      const definition = this.registry.definitions.find((item) => item.id === id);
      if (!definition) return;

      if (definition.htmlPath) {
        this.engine?.clock.pause();
        this.engine?.setActive(false);
        this.chartPanel?.unmount();
        this.sandboxEl.classList.add('is-html-experiment');

        this.activeDefinition = definition;
        this.activeModel = { kind: 'html', htmlPath: definition.htmlPath };
        this.parameters = {};
        this.viewOptions = {};

        const ref = definition.curriculumRefs[0];
        if (ref) this.openBooks.add(ref.bookId);

        this.root.querySelector('#page-model-name').textContent = definition.name;
        this.root.querySelector('#focus-button span').textContent = '专注模式';
        const emptyEl = this.root.querySelector('#stage-empty');
        emptyEl.querySelector('strong').textContent = `正在加载：${definition.name}`;
        emptyEl.querySelector('small').textContent = '交互式 3D / 2D 物理实验页面';
        emptyEl.classList.remove('hidden');

        this.renderCatalog();

        await new Promise((resolve, reject) => {
          this.htmlFrame.onload = () => {
            if (token !== this.selectToken) return resolve();
            emptyEl.classList.add('hidden');
            this.htmlFrame.classList.remove('hidden');
            this.fitHtmlExperiment();
            resolve();
          };
          this.htmlFrame.onerror = () => {
            reject(new Error(`实验页面加载失败：${definition.htmlPath}`));
          };
          this.htmlFrame.classList.add('hidden');
          this.htmlFrame.src = definition.htmlPath;
        });
        if (token !== this.selectToken) return;
        return true;
      }

      this.sandboxEl.classList.remove('is-html-experiment');
      this.unloadHtmlExperiment();

      const model = await this.engine.models.select(id);
      if (token !== this.selectToken || !model) return;
      this.activeDefinition = definition;
      this.activeModel = model;
      this.parameters = defaultsFor(definition);
      this.viewOptions = Object.fromEntries((definition.viewOptions ?? []).map((option) => [option.key, option.default]));

      const ref = definition.curriculumRefs[0];
      if (ref) this.openBooks.add(ref.bookId);

      this.root.querySelector('#page-model-name').textContent = definition.name;
      this.root.querySelector('#scene-model-name').textContent = definition.name;
      this.root.querySelector('#scene-model-caption').textContent = definition.teachingInteraction ?? '交互式物理演示';
      this.root.querySelector('#stage-empty').classList.add('hidden');
      this.root.querySelector('#focus-button span').textContent = '专注模式';
      this.renderCatalog();
      this.renderPanel();
      this.mountCharts(definition);
      this.renderObservations();
      return true;
    } catch (error) {
      if (token === this.selectToken) this.showError(error);
    }
  }

  /** 按 models.json 的 charts 重建图表坞；无图表的模型直接隐藏整块区域 */
  mountCharts(definition) {
    const dock = this.root.querySelector('#chart-dock');
    const specs = definition?.charts ?? [];
    dock.classList.toggle('hidden', specs.length === 0);
    if (!specs.length) {
      this.chartPanel.unmount();
      return;
    }
    this.root.querySelector('#chart-hint').textContent = specs.length > 1 ? `${specs.length} 张图 · 实时采样` : '实时采样';
    this.chartPanel.mount(definition);
    this.toggleChartDock(false);
    requestAnimationFrame(() => this.chartPanel.resize());
  }

  toggleChartDock(collapsed) {
    const dock = this.root.querySelector('#chart-dock');
    const next = collapsed ?? !dock.classList.contains('collapsed');
    dock.classList.toggle('collapsed', next);
    this.root.querySelector('#chart-toggle').textContent = next ? '+' : '−';
    if (!next) requestAnimationFrame(() => this.chartPanel.resize());
  }

  handleModelChange({ phase, definition, model }) {
    if (phase === 'loading') {
      this.chartPanel?.unmount();
      this.root.querySelector('#split-view-indicators').classList.add('hidden');
      this.root.querySelector('#stage').classList.remove('has-split-views');
      this.root.querySelector('#page-model-name').textContent = definition.name;
      this.root.querySelector('#stage-empty').classList.remove('hidden');
    }
    if (phase === 'ready') {
      this.activeModel = model;
      const labels = model.viewLabels ?? [];
      const indicators = this.root.querySelector('#split-view-indicators');
      indicators.classList.toggle('hidden', labels.length !== 2);
      this.root.querySelector('#stage').classList.toggle('has-split-views', labels.length === 2);
      indicators.querySelectorAll('span').forEach((element, index) => { element.textContent = labels[index] ?? ''; });
      model.setViewOptions?.(this.viewOptions);
      // 模型可声明取景（尺度差异大：1 m 单摆 vs 10 m 平抛）
      this.engine?.setView(definition.camera);
      this.root.querySelector('#stage-empty').classList.add('hidden');
    }
  }

  renderPanel() {
    const definition = this.activeDefinition;
    const hasModel = Boolean(definition);
    this.root.querySelector('#restore-parameters').disabled = !hasModel;
    this.root.querySelector('#inspector-model-name').textContent = definition?.name ?? '选择一个模型';
    this.root.querySelector('#model-chapter').textContent = definition?.curriculumRefs?.[0]
      ? chapterLabel(definition.curriculumRefs[0])
      : '人教版 · 高中物理';
    this.root.querySelector('#model-summary').textContent = definition?.summary ?? '从左侧模型库打开一个力学主题。';
    this.root.querySelector('#model-tags').innerHTML = (definition?.tags ?? [])
      .map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
    this.root.querySelector('#teaching-note').textContent = definition?.teachingInteraction
      ?? '观察物理量随时间的变化，并尝试调整参数比较结果。';
    this.root.querySelector('#assumptions').innerHTML = (definition?.assumptions ?? [])
      .map((assumption) => `<span>· ${escapeHtml(assumption)}</span>`).join('');

    this.parameterList.innerHTML = hasModel ? definition.parameters.map((parameter) => {
      const value = this.parameters[parameter.key] ?? parameter.default;
      const unit = parameter.unit ? `<small>${escapeHtml(parameter.unit)}</small>` : '';
      // 布尔参数（如「凹形桥」切换）渲染成开关行：物理模式切换，不是显示选项
      if (parameter.type === 'boolean') {
        return `
        <div class="parameter-row">
          <label class="view-option-row"><input type="checkbox" data-parameter-toggle="${escapeHtml(parameter.key)}"
            ${value ? 'checked' : ''} /><span>${escapeHtml(parameter.label)}</span></label>
        </div>`;
      }
      // 枚举参数（离散模式切换）渲染成下拉，值原样回传（可能是字符串或数字）
      if (parameter.type === 'enum') {
        const options = (parameter.options ?? []).map((option) => {
          const entry = option && typeof option === 'object' ? option : { value: option, label: String(option) };
          return `<option value="${escapeHtml(entry.value)}" ${String(entry.value) === String(value) ? 'selected' : ''}>${escapeHtml(entry.label)}</option>`;
        }).join('');
        return `
        <div class="parameter-row">
          <div class="parameter-head">
            <span class="parameter-label">${escapeHtml(parameter.label)}${unit}</span>
            <span class="parameter-input-wrap"><select class="parameter-select" data-parameter-select="${escapeHtml(parameter.key)}"
              aria-label="${escapeHtml(parameter.label)}">${options}</select></span>
          </div>
        </div>`;
      }
      const range = parameter.type === 'number' && parameter.min !== undefined && parameter.max !== undefined
        ? `<input class="parameter-slider" type="range" data-parameter-range="${escapeHtml(parameter.key)}"
             min="${parameter.min}" max="${parameter.max}" step="${parameter.step ?? 0.01}" value="${escapeHtml(value)}"
             aria-label="${escapeHtml(parameter.label)}" />`
        : '';
      return `
        <div class="parameter-row">
          <div class="parameter-head">
            <span class="parameter-label">${escapeHtml(parameter.label)}${unit}</span>
            <span class="parameter-input-wrap"><input data-parameter="${escapeHtml(parameter.key)}" type="number"
              value="${escapeHtml(value)}"
              ${parameter.min !== undefined ? `min="${parameter.min}"` : ''}
              ${parameter.max !== undefined ? `max="${parameter.max}"` : ''}
              ${parameter.step !== undefined ? `step="${parameter.step}"` : ''}
              inputmode="decimal" aria-label="${escapeHtml(parameter.label)}" /></span>
          </div>
          ${range}
        </div>`;
    }).join('') : '<p class="muted-copy">选择模型后可调整演示参数。</p>';

    this.root.querySelector('#preset-list').innerHTML = (definition?.presets ?? [])
      .map((preset) => `<button class="preset-chip" data-preset-id="${escapeHtml(preset.id)}">${escapeHtml(preset.name)}</button>`).join('');

    this.renderViewOptions();
  }

  /** 显示开关单独渲染：Agent 切换开关时只需刷新这一块，避免重建参数滑块 */
  renderViewOptions() {
    this.viewOptionList.innerHTML = (this.activeDefinition?.viewOptions ?? [])
      .map((option) => `<label class="view-option-row"><input type="checkbox" data-view-option="${escapeHtml(option.key)}" ${this.viewOptions[option.key] ? 'checked' : ''} /><span>${escapeHtml(option.label)}</span></label>`).join('');
  }

  applyParameters(candidate) {
    if (!this.activeDefinition || !this.activeModel) return { valid: false, errors: ['当前没有载入模型'], value: null };
    const result = validateParameters(this.activeDefinition, candidate);
    if (!result.valid) {
      this.showError(new Error(result.errors.join('；')));
      this.renderPanel();
      return result;
    }
    this.hideError();
    this.engine?.clock.pause();
    this.parameters = result.value;
    this.activeModel.reset(this.parameters);
    this.chartPanel?.reset();
    this.renderPanel();
    this.renderObservations();
    this.capturePrepModel();
    return result;
  }

  /** 套用 models.json 里的教学预设（面板上的预设 chip 与 Agent 的 applyPreset 共用） */
  applyPreset(presetId) {
    const preset = this.activeDefinition?.presets.find((item) => item.id === presetId);
    if (!preset) return false;
    this.applyParameters({ ...this.parameters, ...preset.parameters });
    return true;
  }

  /** 合并显示开关并刷新 3D 与面板（只重画开关区，不动参数滑块） */
  applyViewOptions(partial) {
    if (!this.activeDefinition || !this.activeModel) return false;
    const known = new Set((this.activeDefinition.viewOptions ?? []).map((option) => option.key));
    for (const [key, value] of Object.entries(partial ?? {})) {
      if (!known.has(key)) return false;
      this.viewOptions = { ...this.viewOptions, [key]: Boolean(value) };
    }
    this.activeModel.setViewOptions(this.viewOptions);
    this.renderViewOptions();
    this.capturePrepModel();
    return true;
  }

  /** 倍速：面板下拉里没有的档位就动态补一个选项，保证 UI 与模拟状态一致 */
  setSpeed(value) {
    const speed = Math.max(0.25, Math.min(2, Number(value) || 1));
    this.speed = speed;
    const select = this.root.querySelector('#speed-select');
    if (select) {
      if (![...select.options].some((option) => Number(option.value) === speed)) {
        select.append(new Option(`${speed}×`, String(speed)));
      }
      select.value = String(speed);
    }
    this.engine?.clock.setSpeed(speed);
    this.capturePrepModel();
    return speed;
  }

  resetModel() {
    if (!this.activeDefinition || !this.activeModel) return;
    this.engine?.clock.pause();
    this.activeModel.reset(this.parameters);
    this.chartPanel?.reset();
    this.renderObservations();
  }

  /** 观测量行：右侧"实时观测"面板与 Agent 的 getCurrentState().readout 共用，保证两边永远一致 */
  observationRows(state = this.activeModel?.getState()) {
    if (!this.activeDefinition || !state) return [];
    const entries = Object.entries(state).filter(([key, value]) => key !== 'placeholder' && typeof value === 'number');
    const labels = new Map(this.activeDefinition.observables.map((item) => [item.key, item]));
    const visible = entries.length ? entries : [['t', state.t ?? 0]];
    return visible.map(([key, value]) => {
      const observable = labels.get(key);
      const precision = observable?.precision ?? 2;
      const unit = observable?.unit ?? '';
      return {
        key,
        label: observable?.label ?? key,
        value,
        precision,
        unit,
        display: `${formatValue(value, precision)}${unit ? ` ${unit}` : ''}`,
      };
    });
  }

  renderObservations() {
    if (!this.activeDefinition || !this.activeModel) {
      this.observationList.innerHTML = '<div class="observation-empty">模型状态将在这里显示</div>';
      return;
    }
    const state = this.activeModel.getState();
    this.root.querySelector('#time-value').textContent = formatValue(state.t ?? 0, 3);
    this.chartPanel?.sample(state);
    this.observationList.innerHTML = this.observationRows(state).map((row) => `<div class="observation-row"><span>${escapeHtml(row.label)}</span><strong>${formatValue(row.value, row.precision)} <small>${escapeHtml(row.unit)}</small></strong></div>`).join('');
  }

  handleClockState(state) {
    const playing = state === 'playing';
    this.root.querySelector('#play-icon').textContent = playing ? 'Ⅱ' : '▶';
    this.root.querySelector('#play-label').textContent = playing ? '暂停演示' : '开始演示';
    this.root.querySelector('#play-toggle').classList.toggle('playing', playing);
  }

  handleFrame(time) {
    this.root.querySelector('#time-value').textContent = formatValue(time, 3);
    const now = performance.now();
    if (now - (this.lastObservationFrame ?? 0) >= 1000 / 30) {
      this.lastObservationFrame = now;
      this.renderObservations();
    }
    this.chartPanel?.update(now);
  }

  // ─────────────────────────────────────────────────────────────
  // 专注模式
  // ─────────────────────────────────────────────────────────────
  toggleFocus() {
    this.setFocus(!document.body.classList.contains('focus-mode'));
  }

  async setFocus(on) {
    if (on === document.body.classList.contains('focus-mode')) return;
    if (on) this.setCatalogOpen(false);
    document.body.classList.toggle('focus-mode', on);
    this.focusButton.setAttribute('aria-pressed', String(on));
    const label = this.focusButton.querySelector('span');
    if (label) label.textContent = on ? '退出专注' : '专注模式';

    if (on) {
      try {
        await this.sandboxEl.requestFullscreen?.({ navigationUI: 'hide' });
      } catch {
        /* 用户拒绝或被浏览器策略拦截时，仅保留“无侧栏”的专注布局 */
      }
      this.toast('已进入专注模式 · Esc 退出');
    } else {
      if (document.fullscreenElement) {
        try { await document.exitFullscreen(); } catch { /* 已经退出 */ }
      }
      this.toast('已退出专注模式');
    }

    requestAnimationFrame(() => {
      this.engine?.resize();
      this.chartPanel.resize();
      if (this.activeModel?.kind === 'html') this.fitHtmlExperiment();
    });
  }

  // ─────────────────────────────────────────────────────────────
  // 导出
  // ─────────────────────────────────────────────────────────────
  async exportScene() {
    const button = this.root.querySelector('#export-button');
    if (!this.engine || !this.activeDefinition || button.disabled) return;
    button.disabled = true;
    button.classList.add('is-busy');
    try {
      this.engine.renderNow();
      const specs = this.activeDefinition.charts ?? [];
      const charts = this.chartPanel.charts.map((chart, index) => ({
        canvas: chart.canvas,
        title: specs[index]?.title ?? '',
      }));
      const blob = await composeSceneImage({
        glCanvas: this.engine.renderer.domElement,
        charts,
        title: this.activeDefinition.name,
        subtitle: this.activeDefinition.summary,
        meta: [chapterLabel(this.activeDefinition.curriculumRefs[0]), this.#parameterSummary()],
        accent: this.homeView.accentFor(this.activeDefinition.id),
      });
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      downloadBlob(blob, `物理沙盒-${this.activeDefinition.name}-${stamp}.png`);
      this.toast('已导出 PNG 图片');
    } catch (error) {
      this.showError(error);
    } finally {
      button.disabled = false;
      button.classList.remove('is-busy');
    }
  }

  #parameterSummary() {
    const parameters = this.activeDefinition?.parameters ?? [];
    return parameters.slice(0, 3).map((parameter) => {
      const value = this.parameters[parameter.key] ?? parameter.default;
      return `${parameter.label} ${formatValue(value, 2)}${parameter.unit ? ` ${parameter.unit}` : ''}`;
    }).join(' · ');
  }

  // ─────────────────────────────────────────────────────────────
  // 杂项
  // ─────────────────────────────────────────────────────────────
  showDiagnostics() {
    if (!this.registry.errors.length) return;
    this.showError(new Error(`模型配置存在问题：${this.registry.errors.join('；')}`));
  }

  showError(error) {
    this.error = error?.message ?? String(error);
    this.notice.textContent = this.error;
    this.notice.classList.remove('hidden');
    window.clearTimeout(this.errorTimer);
    this.errorTimer = window.setTimeout(() => this.hideError(), 6000);
  }

  hideError() {
    this.error = '';
    this.notice?.classList.add('hidden');
  }

  toast(message) {
    const element = this.root.querySelector('#toast');
    if (!element) return;
    element.textContent = message;
    element.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => element.classList.remove('is-visible'), 2400);
  }

  resetCamera() {
    this.engine?.resetView();
  }

  dispose() {
    this.listeners.abort();
    this.prepView?.dispose();
    this.quizView?.dispose();
    window.clearTimeout(this.errorTimer);
    window.clearTimeout(this.toastTimer);
    this.chartPanel?.destroy();
    this.engine?.dispose();
  }
}

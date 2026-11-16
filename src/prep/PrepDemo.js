import { checkDimensionConsistency } from '../ui/sceneContract.js';
import { ScenePreview } from '../ui/ScenePreview.js';
import { validateParameters } from '../utils/validation.js';
import { currentAiResult, GENERATION_LABELS, latestAttempt } from './PrepTasks.js';

const escape = (s) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const CAMERA_LABELS = { overview: '总览', follow: '跟随', firstPerson: '第一人称' };

export class PrepDemo {
  constructor(host, { definitions = [], onOpenModel, onChange, onGenerate, tasks }) {
    this.host = host;
    this.models = definitions.filter(m => m.status !== 'planned' && m.available);
    this.onOpenModel = onOpenModel;
    this.onChange = onChange;
    this.tasks = tasks;
    this.onGenerate = onGenerate;
    this.sequence = 0;
    this.modificationDrafts = new Map();
    this.completedModifications = new Set();
    host.innerHTML = `<div class="prep-card-head"><div><span class="prep-kicker">STEP 03</span><h2>选择演示方案</h2></div></div>
      <p>从模型库选择已有模型，也可以由 AI 生成新演示。已有模型的参数和预设在沙盒中调整。</p>
      <h3>已有模型</h3>
      <div class="prep-demo-controls" id="prep-selected-model" hidden><strong></strong><button type="button" class="prep-secondary">打开所选模型</button></div>
      <p id="prep-model-status" class="prep-record-status" role="status"></p>
      <label>搜索模型 <input id="prep-model-search" type="search" placeholder="输入模型名称或知识点"></label><div id="prep-models" class="prep-model-list"></div>
      <h3>AI 动态生成</h3><p>请选择演示类型，生成结果会使用下方场景内的播放、暂停和重置控件。</p>
      <div class="prep-demo-controls"><label><input type="radio" name="prep-dimension" value="2D"> 2D</label><label><input type="radio" name="prep-dimension" value="3D"> 3D</label><button type="button" class="prep-primary" id="prep-generate">生成初始演示</button><button type="button" class="prep-secondary" id="prep-retry-generation" hidden>重试生成</button><button type="button" class="prep-secondary" id="prep-cancel-generation" hidden>取消生成</button></div>
      <p id="prep-generation-status" role="status"></p>
      <details id="prep-generation-response" hidden><summary>本次请求详情</summary><pre class="prep-original"></pre></details>
      <label id="prep-preview-choice" class="prep-demo-controls" hidden>查看演示 <select id="prep-preview-select"></select></label>
      <p id="prep-demo-status" role="status"></p><div id="prep-demo-result" hidden>
      <div class="prep-demo-controls"><label>速度 <select id="prep-demo-speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label><label>视角 <select id="prep-demo-camera" disabled><option value="overview">总览</option></select></label><button class="prep-secondary" id="prep-demo-reset" type="button">重新加载场景</button></div>
      <p id="prep-demo-meta"></p><iframe id="prep-demo-frame" title="AI 生成的演示" sandbox="allow-scripts" hidden></iframe>
      <div class="prep-field"><label for="prep-modification">修改当前演示（优化与调整）</label><textarea id="prep-modification" rows="3" placeholder="例如：让小球变大，调整运动方向"></textarea><div class="prep-demo-controls"><button type="button" class="prep-primary" id="prep-modify">修改场景</button><button type="button" class="prep-secondary" id="prep-restore-version" hidden>恢复此版本</button></div><p id="prep-modify-status" role="status"></p></div><details><summary>场景代码与生成详情</summary><pre id="prep-demo-details" class="prep-original"></pre></details></div>`;
    this.q = s => host.querySelector(s);
    this.preview = new ScenePreview(this.q('#prep-demo-frame'), { onCameraModes: modes => {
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
    }, onCameraMode: mode => {
      const select = this.q('#prep-demo-camera');
      if (![...select.options].some(option => option.value === mode)) return;
      if (this.pendingCamera && mode !== this.pendingCamera) return;
      this.pendingCamera = null;
      select.value = mode;
      this.saveSettings({ cameraMode: mode });
    } });
    this.q('#prep-models').addEventListener('click', e => {
      const button = e.target.closest('[data-model]');
      if (button) this.openModel(button.dataset.model);
    });
    this.q('#prep-model-search').addEventListener('input', () => this.renderModels());
    this.q('#prep-selected-model button').addEventListener('click', () => this.openModel(this.task?.model?.modelId));
    this.q('#prep-generate').addEventListener('click', () => {
      if (!this.task?.dimension || !this.onGenerate?.()) return;
      this.tasks.enqueue(this.task);
    });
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
      this.tasks.enqueue(this.task, null, { sceneCode: base.scene.sceneCode, sceneMetadata: base.scene.sceneMetadata, instruction, history });
    });
    this.q('#prep-restore-version').addEventListener('click', () => {
      if (!this.shown || this.shown.confirmationId !== this.task.confirmationId || this.shown.dimension !== this.task.dimension) return;
      this.task.activeSceneId = this.shown.requestId;
      this.task.model = null;
      this.previewRequest = '';
      this.onChange(this.task);
    });
    this.renderModels();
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
    this.q('#prep-model-search').disabled = !confirmed;
    this.q('#prep-models').inert = !confirmed;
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
    const status = attempt
      ? [GENERATION_LABELS[attempt.status], attempt.dimension, older ? '使用先前确认或维度' : '', attempt.error?.message].filter(Boolean).join(' · ')
      : confirmed ? '请选择演示类型并生成。' : '';
    this.q('#prep-generation-status').textContent = status;
    const details = this.q('#prep-generation-response');
    details.hidden = !attempt?.response;
    if (this.detailAttempt !== attempt || this.detailResponse !== attempt?.response) {
      this.detailAttempt = attempt;
      this.detailResponse = attempt?.response;
      const response = attempt?.response;
      details.open = false;
      details.querySelector('pre').textContent = response
        ? `请求编号 ${attempt.requestId}\n实际模型 ${response.model || '未返回'}\nHTTP ${response.httpStatus ?? '—'}\n\n${response.rawText || response.content || ''}`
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
    modifyButton.textContent = modifying ? '正在修改场景' : '修改场景';
    this.q('#prep-modification').disabled = !eligible || busy || settling || deleting;
    this.q('#prep-restore-version').hidden = !selected || !eligible;
    this.q('#prep-restore-version').disabled = busy || settling || deleting;
    const modifyStatus = this.q('#prep-modify-status');
    modifyStatus.textContent = modifying ? 'AI 正在根据你的意见修改场景，请稍候……'
      : attempt?.modification && attempt.status === 'success' ? '场景修改完成。'
      : attempt?.modification && attempt.status === 'failed' ? `修改失败：${attempt.error?.message || '请重试'}；当前版本已保留。`
      : attempt?.modification && ['canceled', 'interrupted'].includes(attempt.status) ? `修改未完成：${attempt.error?.message || '已取消'}；当前版本已保留。` : '';
    modifyStatus.classList.toggle('is-error', Boolean(attempt?.modification && ['failed', 'canceled', 'interrupted'].includes(attempt.status)));
    if (result === this.shown) return;
    this.stopPreview();
    if (!result) return;
    this.shown = result;
    const selection = this.aiSelection(task, result);
    this.showAi(selection);
    const speed = this.q('#prep-demo-speed');
    if (![...speed.options].some(option => Number(option.value) === selection.speed)) {
      speed.add(new Option(`${selection.speed}×`, String(selection.speed)));
    }
    speed.value = String(selection.speed);
    this.preview.setSpeed(selection.speed);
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
    const model = this.task?.confirmationValid ? this.task.model : null;
    row.hidden = !model;
    row.querySelector('strong').textContent = model ? `已选 ${model.modelName} · 3D` : '';
    const status = this.q('#prep-model-status');
    const issue = this.modelIssue(model);
    status.textContent = issue;
    status.classList.toggle('is-error', Boolean(issue));
  }

  async openModel(id) {
    if (!id || !this.task?.confirmationValid) return;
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
    return { kind: 'ai', dimension: result.dimension, ...result.scene, generation: result.response, speed, cameraMode };
  }

  showAi({ sceneCode, sceneMetadata, generation, dimension }) {
    this.q('#prep-demo-result').hidden = false;
    this.q('#prep-demo-meta').textContent = generation
      ? `请求模型：${generation.requestedModel || '未记录'}；实际返回模型：${generation.model || '未返回'}；HTTP ${generation.httpStatus ?? '—'}；耗时 ${Number.isFinite(generation.elapsedMs) ? (generation.elapsedMs / 1000).toFixed(1) + ' 秒' : '—'}；token：${JSON.stringify(generation.usage || '未返回')}`
      : '未记录生成模型信息。';
    const consistency = checkDimensionConsistency(sceneCode, dimension);
    const raw = generation?.rawText ?? generation?.content;
    this.q('#prep-demo-details').textContent = `维度检查：${consistency.message}\nmetadata：\n${JSON.stringify(sceneMetadata, null, 2)}\nsceneCode：\n${sceneCode}${raw ? `\n\n原始响应：\n${raw}` : ''}`;
  }

  async runPreview(seq) {
    const camera = this.q('#prep-demo-camera');
    this.pendingCamera = this.task.previewSettings[this.shown.requestId]?.cameraMode;
    camera.replaceChildren();
    camera.disabled = true;
    this.q('#prep-demo-reset').disabled = true;
    this.q('#prep-demo-status').textContent = '正在加载场景…';
    try {
      const result = await this.preview.run(this.shown.scene.sceneCode);
      if (seq !== this.sequence) return;
      this.q('#prep-demo-status').textContent = `场景已绘制首帧（${(result.elapsedMs / 1000).toFixed(1)} 秒）。`;
    } catch (error) {
      if (seq === this.sequence) {
        this.preview.stop();
        this.q('#prep-demo-status').textContent = `场景预览失败：${error.message}。可尝试重新加载场景。`;
      }
    } finally {
      if (seq === this.sequence) {
        this.q('#prep-demo-reset').disabled = false;
      }
    }
  }
}

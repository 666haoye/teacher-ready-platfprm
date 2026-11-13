import './ai-demo.css';
import { prepareGeneratedHtml } from './generatedScene.js';
import { mobileUploadBase } from './mobileUploadUrl.js';
import { parseSceneResponse } from './sceneContract.js';
import { ScenePreview } from './ScenePreview.js';
import { recognizePaper } from '../services/vision.js';
import { generateScene } from '../services/sceneGeneration.js';
import {
  createMobileUploadSession,
  getMobileUploadSession,
  deleteMobileUploadSession,
  getMobileUploadImage,
  deleteMobileUploadImage,
} from '../services/mobileUpload.js';

const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');

import { SYSTEM_PROMPT } from './scenePrompt.js';

export class AiDemo {
  constructor() {
    this.abortController = null;
    this.sessionId = newId();
    this.questions = [];
    this.selectedQuestionId = null;
    this.mount();
  }

  mount() {
    this.host = document.createElement('div');
    this.host.id = 'ai-demo-host';
    this.host.innerHTML = `
      <button class="ai-demo-launch" type="button">✦ AI 现场生成</button>
      <section class="ai-demo-modal" role="dialog" aria-modal="true" aria-labelledby="ai-demo-title" hidden>
        <header class="ai-demo-header"><div><span class="ai-demo-kicker">PHYSICS · AI LAB</span><h2 id="ai-demo-title">AI 现场生成</h2><p>描述物理情境，生成一个可交互的演示页面。</p></div><button class="ai-demo-close" type="button" aria-label="关闭">×</button></header>
        <div class="ai-demo-content">
          <form class="ai-demo-form"><label class="ai-demo-upload" for="ai-demo-image">📸 上传试卷图片<input id="ai-demo-image" type="file" accept="image/*" /></label><button class="phone-upload-start" type="button">手机拍照上传</button><div class="phone-upload-panel" hidden><p>请使用微信扫一扫扫描电脑屏幕上的二维码，或使用手机浏览器扫码上传</p><img class="phone-upload-qr" alt="手机上传二维码" /><p class="phone-upload-status" role="status"></p><p class="phone-upload-expiry"></p><label class="phone-address-label" hidden>电脑网络地址<select class="phone-address"></select></label><p class="phone-upload-hint">请确保手机可以访问当前网站；本地使用时，手机与电脑需连接同一网络。</p><button class="phone-upload-retry" type="button">重新生成二维码</button></div><div class="ai-demo-file-name" aria-live="polite"></div><img class="question-image" alt="当前题目图片" hidden><section class="question-manager"><h3>课堂题目</h3><div class="question-list" aria-live="polite"></div></section><label for="ai-demo-prompt">物理题目或演示情境</label><textarea id="ai-demo-prompt" rows="4" placeholder="例如：一个质量为 2 kg 的物块在水平传送带上加速" required></textarea><div class="ai-demo-form-footer"><span class="ai-demo-status" role="status">描述情境后即可开始生成</span><button class="ai-demo-submit" type="submit">生成演示 <span>↗</span></button></div></form>
          <div class="ai-demo-preview"><div class="ai-demo-preview-head"><strong>演示预览</strong><label>视角 <select class="scene-camera" aria-label="相机视角" disabled><option value="overview">上帝视角</option></select></label><label>速度 <select class="scene-speed" aria-label="播放速度"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label><button class="scene-reset" type="button">重置当前演示</button></div><div class="scene-info" hidden></div><div class="ai-demo-frame-wrap"><div class="ai-demo-empty">生成的物理演示会显示在这里</div><iframe title="AI 生成的物理演示" sandbox="allow-scripts" hidden></iframe></div></div>
        </div>
      </section>`;
    document.body.append(this.host);
    this.launchButton = this.host.querySelector('.ai-demo-launch');
    this.headerObserver = new MutationObserver(() => this.mountLaunchButton());
    this.headerObserver.observe(document.querySelector('#app') ?? document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    this.mountLaunchButton();
    this.modal = this.host.querySelector('.ai-demo-modal');
    this.form = this.host.querySelector('.ai-demo-form');
    this.prompt = this.host.querySelector('#ai-demo-prompt');
    this.submit = this.host.querySelector('.ai-demo-submit');
    this.originalPlaceholder = this.prompt.placeholder;
    this.imageInput = this.host.querySelector('#ai-demo-image');
    this.fileName = this.host.querySelector('.ai-demo-file-name');
    this.questionImage = this.host.querySelector('.question-image');
    this.host.querySelector('.scene-reset').addEventListener('click', () => { const q = this.questions.find((item) => item.questionId === this.selectedQuestionId); if (q?.generatedCode) this.showQuestion(q); });
    this.questionList = this.host.querySelector('.question-list');
    this.renderQuestions();
    this.status = this.host.querySelector('.ai-demo-status');
    this.phonePanel = this.host.querySelector('.phone-upload-panel');
    this.phoneStatus = this.host.querySelector('.phone-upload-status');
    this.phoneQr = this.host.querySelector('.phone-upload-qr');
    this.phoneExpiry = this.host.querySelector('.phone-upload-expiry');
    this.phoneAddress = this.host.querySelector('.phone-address');
    this.phoneAddressLabel = this.host.querySelector('.phone-address-label');
    this.host.querySelector('.phone-upload-start').addEventListener('click', () => this.startPhoneUpload());
    this.host.querySelector('.phone-upload-retry').addEventListener('click', () => this.startPhoneUpload());
    this.frame = this.host.querySelector('iframe');
    this.sceneInfo = this.host.querySelector('.scene-info');
    this.sceneSpeed = this.host.querySelector('.scene-speed');
    this.sceneCamera = this.host.querySelector('.scene-camera');
    const cameraLabels = { overview: '上帝视角', follow: '跟随视角', firstPerson: '第一人称' };
    this.preview = new ScenePreview(this.frame, {
      onCameraModes: (modes) => {
        this.sceneCamera.replaceChildren();
        for (const mode of [...new Set(modes)]) if (Object.hasOwn(cameraLabels, mode)) this.sceneCamera.add(new Option(cameraLabels[mode], mode));
        this.sceneCamera.disabled = this.sceneCamera.options.length < 2;
      },
      onCameraMode: (mode) => {
        if ([...this.sceneCamera.options].some((option) => option.value === mode)) this.sceneCamera.value = mode;
      },
    });
    this.sceneCamera.addEventListener('change', () => this.preview.setCamera(this.sceneCamera.value));
    this.sceneSpeed.addEventListener('change', () => this.preview.setSpeed(Number(this.sceneSpeed.value)));
    this.empty = this.host.querySelector('.ai-demo-empty');
    this.launchButton.addEventListener('click', () => this.open());
    this.host.querySelector('.ai-demo-close').addEventListener('click', () => this.close());
    this.modal.addEventListener('click', (event) => { if (event.target === this.modal) this.close(); });
    this.form.addEventListener('submit', (event) => { event.preventDefault(); this.generate(); });
    this.imageInput.addEventListener('change', () => { const file = this.imageInput.files?.[0]; this.imageInput.value = ''; if (file) this.addImage(file); });
    this.keyHandler = (event) => { if (event.key === 'Escape' && !this.modal.hidden) this.close(); };
    document.addEventListener('keydown', this.keyHandler);
  }

  updateInputState() {
    const pending = this.questions.find((q) => q.fromPhone && ['uploading', 'recognizing', 'generating', 'rendering'].includes(q.workflowState));
    this.inputLocked = !!pending;
    this.prompt.disabled = !!pending; this.submit.disabled = !!pending;
    if (pending && !this.savedInput) this.savedInput = { value: this.prompt.value };
    if (pending) this.prompt.value = '';
    else if (this.savedInput) { this.prompt.value = this.questions.find((q) => q.questionId === this.selectedQuestionId)?.recognizedText || this.savedInput.value; this.savedInput = null; }
    this.prompt.placeholder = pending ? '正在处理手机上传的题目，请等待…' : this.originalPlaceholder;
    this.submit.textContent = pending ? '正在生成演示，请等待…' : '生成演示 ↗';
    if (pending) { this.status.textContent = ({ uploading: '手机题目等待处理', recognizing: '正在识别手机题目', generating: '正在生成 3D 演示', rendering: '正在加载 3D 演示' })[pending.workflowState]; this.status.dataset.state = 'loading'; }
  }
  setWorkflow(q, state) { q.workflowState = state; this.updateInputState(); }
  stopScene(message = '演示加载已取消') { this.sceneCancelMessage = message; this.preview?.stop(); }
  async waitForScene(q) {
    this.selectedQuestionId = q.questionId;
    this.showQuestion(q, false);
    this.sceneCancelMessage = null;
    try {
      await this.preview.run(q.generatedCode, { timeoutMs: 30000 });
    } catch (error) {
      const messages = {
        SCENE_TIMEOUT: '演示加载超时，请重新生成',
        SCENE_CANCELED: this.sceneCancelMessage || '演示加载已取消',
        SCENE_RUNTIME: '演示初始化失败，请重新生成',
        SCENE_PREPARE: '演示代码无法载入，请重新生成',
      };
      const wrapped = new Error(messages[error.code] || error.message || '演示加载失败，请重新生成');
      wrapped.cause = error;
      throw wrapped;
    }
  }

  createQuestion({ image = null, recognizedText = '', title = '', fromPhone = false } = {}) {
    const question = { fromPhone, workflowState: 'idle', questionId: newId(), sessionId: this.sessionId, image, recognizedText, title: title || '新题目', status: '等待处理', sceneMetadata: null, generatedCode: '', errorMessage: '', createdAt: Date.now() };
    this.questions.push(question);
    this.selectedQuestionId = question.questionId;
    this.showQuestion(question);
    this.renderQuestions();
    return question;
  }

  renderQuestions() {
    if (!this.questionList) return;
    this.questionList.replaceChildren();
    this.questions.forEach((question, index) => {
      const row = document.createElement('div');
      row.className = 'question-row';
      const select = document.createElement('button');
      select.type = 'button'; select.className = 'question-select';
      if (question.questionId === this.selectedQuestionId) select.setAttribute('aria-current', 'true');
      if (question.errorMessage) select.title = question.errorMessage;
      select.textContent = `题目 ${index + 1}：${question.title}（${question.status}）`;
      select.addEventListener('click', () => this.selectQuestion(question.questionId));
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重新生成';
      retry.addEventListener('click', () => this.retryQuestion(question));
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '删除';
      remove.addEventListener('click', () => this.deleteQuestion(question.questionId));
      row.append(select, retry, remove); this.questionList.append(row);
    });
  }

  selectQuestion(id) {
    this.stopScene('切换题目导致演示加载取消，请重新生成');
    this.selectedQuestionId = id; this.showQuestion(this.questions.find((q) => q.questionId === id)); this.renderQuestions();
  }
  showQuestion(q, loadScene = true) {
    if (this.questionImageUrl) URL.revokeObjectURL(this.questionImageUrl);
    this.questionImageUrl = q?.image ? URL.createObjectURL(q.image) : null;
    this.questionImage.hidden = !this.questionImageUrl;
    if (this.questionImageUrl) this.questionImage.src = this.questionImageUrl;
    else this.questionImage.removeAttribute('src');
    this.displayedQuestionId = q?.questionId || null;
    this.sceneInfo.replaceChildren();
    this.sceneInfo.hidden = !q?.sceneMetadata;
    if (q?.sceneMetadata) {
      const title = document.createElement('strong');
      title.textContent = q.sceneMetadata.title.slice(0, 20);
      this.sceneInfo.append(title);
      for (const parameter of q.sceneMetadata.parameters.slice(0, 6)) {
        const item = document.createElement('span');
        item.textContent = `${parameter.name}: ${parameter.value}`;
        this.sceneInfo.append(item);
      }
    }
    this.sceneCamera.replaceChildren(new Option('视角不可用', '')); this.sceneCamera.disabled = true;
    this.preview?.stop();
    this.frame.hidden = true; this.empty.hidden = false;
    if (!q) { this.empty.textContent = '生成的物理演示会显示在这里'; return; }
    this.prompt.value = q.recognizedText || '';
    this.fileName.textContent = q.image?.name || '';
    this.status.textContent = q.errorMessage || q.status;
    this.status.dataset.state = q.errorMessage ? 'error' : q.status === '生成成功' ? 'success' : 'loading';
    if (q.generatedCode) { if (loadScene) this.preview.mount(q.generatedCode); this.empty.hidden = true; }
    else this.empty.textContent = q.errorMessage || q.status;
    this.updateInputState();
  }
  retryQuestion(q) {
    if (q === this.activeQuestion) return;
    if (q.image && q.recognizedText && !q.confirmed) {
      this.selectQuestion(q.questionId);
      return;
    }
    this.enqueue(q);
  }
  deleteQuestion(id) {
    if (this.activeQuestion?.questionId === id) { this.abortController?.abort(); this.stopScene('任务已取消'); }
    this.questions = this.questions.filter((question) => question.questionId !== id);
    if (this.selectedQuestionId === id) this.selectedQuestionId = this.questions[0]?.questionId || null;
    if (this.selectedQuestionId !== this.displayedQuestionId) this.showQuestion(this.questions.find((q) => q.questionId === this.selectedQuestionId));
    this.updateInputState();
    this.renderQuestions();
  }

  mountLaunchButton() {
    const target = document.querySelector('#home-view.is-active .home-top-right, #sandbox-view.is-active .topbar-right')
      ?? document.querySelector('#home-view .home-top-right');
    if (target && this.launchButton?.parentElement !== target) target.append(this.launchButton);
  }

  open() { this.modal.hidden = false; document.body.classList.add('ai-demo-open'); this.prompt.focus(); }
  close() { this.modal.hidden = true; document.body.classList.remove('ai-demo-open'); }


  phoneMessage(message) {
    if (this.phoneFlow) this.phoneStatus.textContent = message;
  }

  stopPhoneUpload() {
    this.phoneFlow = false;
    this.phoneSequence = (this.phoneSequence || 0) + 1;
    clearTimeout(this.phonePollTimer);
    if (this.phoneToken) {
      deleteMobileUploadSession(this.phoneToken);
      this.phoneToken = null;
    }
  }

  async startPhoneUpload() {
    this.stopPhoneUpload();
    this.phoneFlow = true;
    const sequence = this.phoneSequence;
    this.phonePanel.hidden = false;
    this.phoneQr.hidden = true;
    this.phoneExpiry.textContent = '';
    this.phoneAddressLabel.hidden = true;
    this.phoneMessage('正在创建上传会话…');
    try {
      const data = await createMobileUploadSession();
      if (sequence !== this.phoneSequence) {
        deleteMobileUploadSession(data.pcToken);
        return;
      }
      this.phoneToken = data.pcToken;
      const { base, addresses } = mobileUploadBase(data.baseUrl, window.location.origin, data.addresses);
      const local = addresses.length > 0;
      this.phoneAddress.replaceChildren();
      if (local) {
        for (const address of addresses) this.phoneAddress.add(new Option(address, address));
        this.phoneAddressLabel.hidden = addresses.length < 2;
      }
      const QRCode = await import('qrcode');
      const updateQr = async () => {
        const currentBase = new URL(base);
        if (local) currentBase.hostname = this.phoneAddress.value;
        const mobileUrl = new URL('/mobile-upload.html', currentBase);
        mobileUrl.hash = data.mobileToken;
        const qr = await QRCode.toDataURL(mobileUrl.href, { width: 220, margin: 2, errorCorrectionLevel: 'M' });
        if (sequence !== this.phoneSequence) return;
        this.phoneQr.src = qr;
        this.phoneQr.hidden = false;
      };
      this.phoneAddress.onchange = () => { updateQr().catch(() => this.phoneMessage('二维码生成失败，请重试')); };
      await updateQr();
      if (sequence !== this.phoneSequence) return;
      this.phoneExpiry.textContent = `有效期至 ${new Date(data.expiresAt).toLocaleTimeString('zh-CN')}`;
      this.phoneMessage('等待手机扫码');
      this.pollPhoneUpload(sequence);
    } catch (error) {
      if (sequence === this.phoneSequence) this.phoneMessage(`上传失败：${error.message || '请重试'}`);
    }
  }

  async pollPhoneUpload(sequence) {
    if (sequence !== this.phoneSequence || !this.phoneToken) return;
    try {
      const data = await getMobileUploadSession(this.phoneToken);
      if (sequence !== this.phoneSequence) return;
      for (const id of data.images || []) {
        if (this.receivedUploads?.has(id)) { await deleteMobileUploadImage(this.phoneToken, id); continue; }
        const blob = await getMobileUploadImage(this.phoneToken, id);
        if (sequence !== this.phoneSequence) return;
        this.receivedUploads ??= new Set(); this.receivedUploads.add(id);
        this.addImage(new File([blob], '手机上传的题目', { type: blob.type }), true);
        await deleteMobileUploadImage(this.phoneToken, id);
      }
      this.phoneMessage({ waiting: '等待手机扫码', connected: `手机已连接，已上传 ${data.count || 0} 道题`, uploading: '图片正在上传', finished: '手机已结束上传' }[data.state] || '等待手机扫码');
      if (data.state === 'finished' && !(data.images || []).length) return;
      this.phonePollTimer = setTimeout(() => this.pollPhoneUpload(sequence), 1000);
    } catch (error) {
      if (error.status === 410) { this.phoneMessage(error.message || '上传会话已失效，请重新生成二维码'); return; }
      if (sequence === this.phoneSequence) { this.phoneMessage(`接收图片失败：${error.message || '连接中断'}，正在重试`); this.phonePollTimer = setTimeout(() => this.pollPhoneUpload(sequence), 3000); }
    }
  }

  addImage(file, fromPhone = false) {
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      this.status.textContent = '请选择不超过 10 MB 的图片'; this.status.dataset.state = 'error'; return;
    }
    const question = this.createQuestion({ image: file, fromPhone });
    this.enqueue(question);
  }

  generate() {
    if (this.inputLocked) return;
    const text = this.prompt.value.trim();
    if (!text) return;
    const selected = this.questions.find(q => q.questionId === this.selectedQuestionId);
    if (selected?.image && selected.recognizedText && !selected.confirmed) {
      selected.recognizedText = text;
      selected.title = text.slice(0, 24);
      selected.confirmed = true;
      this.enqueue(selected);
      return;
    }
    const question = this.createQuestion({ recognizedText: text, title: text.slice(0, 24) });
    question.confirmed = true;
    this.enqueue(question);
  }

  enqueue(question) {
    if (question.queued || question === this.activeQuestion) return;
    question.status = '等待处理'; question.errorMessage = ''; question.queued = true;
    if (question.fromPhone) this.setWorkflow(question, 'uploading');
    (this.queue ??= []).push(question); this.renderQuestions(); this.processQueue();
  }

  async processQueue() {
    if (this.activeQuestion) return;
    while (this.queue?.length) {
      const q = this.queue.shift(); q.queued = false;
      if (!this.questions.includes(q)) continue;
      this.activeQuestion = q; this.abortController = new AbortController();
      let timedOut = false;
      const taskTimer = setTimeout(() => { timedOut = true; this.abortController?.abort(); this.stopScene('生成任务超时，请重试'); }, 180000);
      try {
        if (!q.recognizedText && q.image) {
          q.status = '正在识别'; if (q.fromPhone) this.setWorkflow(q, 'recognizing'); this.renderQuestions();
          const imageData = await this.readAsDataUrl(q.image);
          const recognized = await recognizePaper(imageData, { signal: this.abortController.signal, timeoutMs: 120000 });
          q.recognizedText = recognized.questionText; q.title = q.recognizedText.slice(0, 24);
        }
        if (q.image && !q.confirmed) {
          q.status = '待教师确认题目，核对后点击生成演示';
          if (q.fromPhone) this.setWorkflow(q, 'awaiting-confirmation');
          if (this.selectedQuestionId === q.questionId) this.showQuestion(q);
          continue;
        }
        q.status = '正在生成'; if (q.fromPhone) this.setWorkflow(q, 'generating'); this.renderQuestions();
        const generation = await generateScene({
          messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: `题目：${q.recognizedText}` }],
          signal: this.abortController.signal,
        });
        const result = parseSceneResponse(generation.content);
        prepareGeneratedHtml(result.sceneCode); // Validate before storing or rendering.
        q.sceneMetadata = result.sceneMetadata;
        q.generatedCode = result.sceneCode;
        q.actualModel = generation.model || null;
        if (q.sceneMetadata) q.title = q.sceneMetadata.title.trim().slice(0, 20);
        if (q.fromPhone) {
          q.status = '正在加载'; this.setWorkflow(q, 'rendering'); this.renderQuestions();
          await this.waitForScene(q);
          this.setWorkflow(q, 'completed');
        } else if (this.selectedQuestionId === q.questionId) this.showQuestion(q);
        q.status = `生成成功 · ${q.actualModel || '模型名未返回'}`;
        if (this.selectedQuestionId === q.questionId && !this.questions.some((item) => item.fromPhone && ['uploading', 'recognizing', 'generating', 'rendering'].includes(item.workflowState))) { this.status.textContent = q.status; this.status.dataset.state = 'success'; }
      } catch (error) {
        if (this.questions.includes(q)) { q.status = '生成失败'; q.errorMessage = timedOut ? '生成任务超时，请重试' : error.name === 'AbortError' ? '任务已取消' : (error.message || '请重试'); if (q.fromPhone) this.setWorkflow(q, 'error'); }
      } finally {
        clearTimeout(taskTimer); this.activeQuestion = null; this.abortController = null;
        this.updateInputState();
        if (this.selectedQuestionId === q.questionId && q.errorMessage) { this.status.textContent = q.errorMessage || q.status; this.empty.textContent = q.errorMessage || q.status; }
        this.renderQuestions();
      }
    }
  }

  readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.readAsDataURL(file);
    });
  }

  dispose() { if (this.questionImageUrl) URL.revokeObjectURL(this.questionImageUrl); this.queue = []; this.questions = []; this.preview.dispose(); this.stopPhoneUpload(); this.headerObserver?.disconnect(); this.launchButton?.remove(); this.abortController?.abort(); document.removeEventListener('keydown', this.keyHandler); document.body.classList.remove('ai-demo-open'); this.host.remove(); }
}

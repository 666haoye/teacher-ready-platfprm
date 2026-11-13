// 生成场景的唯一预览容器：sandbox iframe + srcdoc + prepareGeneratedHtml 注入，
// 负责首帧等待、相机模式、速度与取消。AiDemo 与备课页共用，测试页只做 re-export。

import { prepareGeneratedHtml } from './generatedScene.js';

const newToken = () => [...crypto.getRandomValues(new Uint8Array(12))]
  .map((n) => n.toString(16).padStart(2, '0'))
  .join('');

export class ScenePreview {
  constructor(frame, {
    onStatus = () => {},
    onCameraModes = () => {},
    onCameraMode = () => {},
  } = {}) {
    this.frame = frame;
    this.onStatus = onStatus;
    this.onCameraModes = onCameraModes;
    this.onCameraMode = onCameraMode;
    this.wait = null;
    this.token = '';
    this.speed = 1;

    this.handleMessage = (event) => {
      if (event.source !== this.frame.contentWindow) return;
      if (event.data?.token !== this.token) return;
      if (event.data.type === 'physics-scene-camera-modes' && Array.isArray(event.data.modes)) {
        this.onCameraModes(event.data.modes);
        return;
      }
      if (event.data.type === 'physics-scene-camera-mode') {
        this.onCameraMode(event.data.value);
        return;
      }
      const wait = this.wait;
      if (!wait) return;
      if (event.data.type === 'physics-scene-ready') {
        wait.ready = true;
        this.ping();
      }
      if (event.data.type === 'physics-scene-context') wait.context = event.data.detail || true;
      if (event.data.type === 'physics-scene-webgl-unavailable') wait.webglUnavailable = true;
      if (event.data.type === 'physics-scene-loaded') {
        wait.loaded = true;
        this.maybeFinish();
      }
      if (event.data.type === 'physics-scene-drawn') {
        wait.drawn = true;
        this.maybeFinish();
      }
      if (event.data.type === 'physics-scene-error') {
        const detail = event.data.detail || {};
        const code = detail.kind === 'dependency' ? 'SCENE_DEPENDENCY' : detail.kind === 'webgl' ? 'SCENE_WEBGL' : 'SCENE_RUNTIME';
        this.fail(Object.assign(new Error(detail.message || '场景脚本在 iframe 中初始化失败'), { code }));
      }
    };

    this.handleLoad = () => {
      if (!this.wait) return;
      this.postSpeed();
      this.ping();
    };

    this.frame.addEventListener('load', this.handleLoad);
    window.addEventListener('message', this.handleMessage);
  }

  maybeFinish() {
    const wait = this.wait;
    if (!wait || !wait.loaded || !wait.drawn) return;
    this.wait = null;
    clearTimeout(wait.timer);
    wait.resolve({ loaded: true, drawn: true, elapsedMs: Math.round(performance.now() - wait.startedAt) });
  }

  fail(error) {
    const wait = this.wait;
    if (!wait) return;
    this.wait = null;
    clearTimeout(wait.timer);
    wait.reject(error);
  }

  ping() {
    this.frame.contentWindow?.postMessage({ type: 'physics-scene-ping', token: this.token }, '*');
  }

  postSpeed() {
    const value = Number(this.speed ?? 1);
    this.frame.contentWindow?.postMessage({ type: 'physics-scene-speed', value }, '*');
  }

  setSpeed(value) {
    this.speed = Number(value);
    this.postSpeed();
  }

  setCamera(value) {
    if (!value) return;
    this.frame.contentWindow?.postMessage({ type: 'physics-scene-camera', value }, '*');
  }

  /** 只挂载，不等待首帧；用于已生成内容的重新显示。 */
  mount(sceneCode) {
    this.stop();
    const token = newToken();
    this.token = token;
    const html = prepareGeneratedHtml(sceneCode, token);
    this.frame.hidden = false;
    this.onStatus('loading');
    this.frame.srcdoc = html;
  }

  run(sceneCode, { timeoutMs = 45000 } = {}) {
    this.stop();
    const token = newToken();
    this.token = token;
    let html;
    try {
      html = prepareGeneratedHtml(sceneCode, token);
    } catch (error) {
      return Promise.reject(Object.assign(error, { code: 'SCENE_PREPARE' }));
    }
    this.frame.hidden = false;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const wait = this.wait;
        let detail = !wait?.loaded ? '预览窗口未完成通信' : wait.webglUnavailable && !wait.context ? '未能创建 WebGL 上下文' : wait.context ? 'WebGL 已初始化，但未观察到绘制调用' : '未观察到 WebGL 初始化';
        if (wait?.drawn && !wait.loaded) detail = '已观察到绘制，但预览窗口未完成通信';
        this.fail(Object.assign(new Error(`首帧检测超时：${detail}（${Math.round(timeoutMs / 1000)} 秒）`), { code: wait?.webglUnavailable && !wait.context ? 'SCENE_WEBGL' : 'SCENE_TIMEOUT' }));
      }, timeoutMs);
      this.wait = { token, loaded: false, drawn: false, resolve, reject, timer, startedAt: performance.now() };
      this.onStatus('loading');
      this.frame.srcdoc = html;
    });
  }

  stop() {
    this.token = '';
    if (this.wait) {
      const wait = this.wait;
      this.wait = null;
      clearTimeout(wait.timer);
      wait.reject(Object.assign(new Error('场景预览已取消'), { code: 'SCENE_CANCELED' }));
    }
    this.frame.removeAttribute('srcdoc');
    this.frame.hidden = true;
  }

  dispose() {
    this.stop();
    this.frame.removeEventListener('load', this.handleLoad);
    window.removeEventListener('message', this.handleMessage);
  }
}

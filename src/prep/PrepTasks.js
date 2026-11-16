import { ScenePreview } from '../ui/ScenePreview.js';
import { generateScene } from '../services/sceneGeneration.js';
import { checkDimensionConsistency, parseSceneResponse } from '../ui/sceneContract.js';
import { deletePrepTask, listPrepTasks, newPrepId, prepStorageError, writePrepTask } from './prepRecords.js';
import { buildMessages } from './sceneMessages.js';
import { validateStandaloneScene } from './modelReferences.js';

const MAX_CONCURRENT = 3;
const busy = attempt => ['queued', 'running'].includes(attempt?.status);
const timestamp = () => new Date().toISOString();

function rateLimitDelay(value) {
  if (!value) return 15000;
  const delay = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(1000, Math.min(delay, 2147483647)) : 15000;
}

export const GENERATION_LABELS = {
  queued: '等待生成', running: '生成中', success: '生成成功',
  failed: '生成失败', canceled: '已取消', interrupted: '需要重试',
};

export function latestAttempt(task) {
  return task?.attempts.at(-1);
}

export function currentAiResult(task) {
  if (!task?.confirmationValid || !task.dimension) return null;
  const active = task.attempts.find(attempt => attempt.requestId === task.activeSceneId && attempt.status === 'success' && attempt.confirmationId === task.confirmationId && attempt.dimension === task.dimension);
  return active || task.attempts.findLast(attempt => attempt.status === 'success' &&
    attempt.confirmationId === task.confirmationId && attempt.dimension === task.dimension);
}

export function taskTitle(task) {
  return task.title.trim() || '未命名备课';
}

export function taskPhase(task) {
  if (task.recognition.status === 'loading') return '识图中';
  if (task.recognition.status === 'error') return '识图失败';
  if (task.recognition.status === 'canceled') return '已取消';
  if (task.recognition.status === 'interrupted') return '待重新识图';
  if (task.image && task.recognition.status !== 'success') return '待识图';
  if (!task.confirmationValid) return task.description?.trim() || task.recognition.status === 'success' ? '待生成' : '待输入';
  const attempt = latestAttempt(task);
  if (busy(attempt) || (!task.model && attempt && attempt.confirmationId === task.confirmationId &&
    attempt.dimension === task.dimension)) return GENERATION_LABELS[attempt.status];
  return task.model ? '已选演示模型' : '待选择方案';
}

export class PrepTasks {
  constructor(onChange) {
    this.onChange = onChange;
    this.tasks = new Map();
    this.revisions = new Map();
    this.writes = new Map();
    this.errors = new Map();
    this.deleting = new Set();
    this.running = new Map();
    this.queue = [];
    this.pauseUntil = 0;
    this.detached = false;
  }

  async load() {
    for (const task of await listPrepTasks()) {
      if (task.recognition.status === 'loading') task.recognition.status = 'interrupted';
      for (const attempt of task.attempts) {
        if (busy(attempt)) {
          attempt.status = 'interrupted';
          attempt.error = { message: '页面刷新前生成尚未完成，请手动重试。' };
        }
      }
      this.tasks.set(task.taskId, task);
      this.revisions.set(task.taskId, task.revision);
    }
  }

  create(content = {}) {
    const createdAt = timestamp();
    const task = {
      taskId: newPrepId(), createdAt, modifiedAt: createdAt, title: '', image: null,
      recognition: { status: 'idle' }, original: null, draft: null,
      confirmed: null, confirmationId: null, confirmationValid: false,
      dimension: null, model: null, attempts: [], previewSettings: {}, record: null,
      ...content,
    };
    this.tasks.set(task.taskId, task);
    this.change(task);
    return task;
  }

  change(task, { defer = false } = {}) {
    if (this.tasks.get(task.taskId) !== task) return;
    task.modifiedAt = timestamp();
    task.revision = newPrepId();
    this.onChange(task);
    if (!defer) this.saveInBackground(task);
  }

  saveInBackground(task) {
    this.flush(task).catch(() => {});
  }

  isSaved(task) {
    return this.revisions.get(task.taskId) === task.revision;
  }

  flush(task) {
    const id = task.taskId;
    if (this.writes.has(id)) return this.writes.get(id);
    if (this.tasks.get(id) !== task || this.deleting.has(id) || this.isSaved(task)) return Promise.resolve();
    const write = Promise.resolve().then(async () => {
      try {
        while (!this.deleting.has(id) && !this.isSaved(task)) {
          const snapshot = structuredClone(task);
          await writePrepTask(snapshot, this.revisions.get(id) ?? null);
          this.revisions.set(id, snapshot.revision);
        }
        this.errors.delete(id);
      } catch (error) {
        this.errors.set(id, prepStorageError(error));
        throw error;
      } finally {
        this.writes.delete(id);
        this.onChange(task);
      }
    });
    this.writes.set(id, write);
    return write;
  }

  async remove(task) {
    const id = task.taskId;
    if (this.deleting.has(id)) return false;
    this.deleting.add(id);
    let removed = false;
    try {
      await this.writes.get(id)?.catch(() => {});
      await deletePrepTask(id, this.revisions.get(id) ?? null);
      this.tasks.delete(id);
      this.revisions.delete(id);
      this.errors.delete(id);
      this.queue = this.queue.filter(job => job.task !== task);
      this.running.get(id)?.abort();
      removed = true;
      return true;
    } finally {
      this.deleting.delete(id);
      if (!removed) this.saveInBackground(task);
      this.drain();
    }
  }

  enqueue(task, previous, modification = null) {
    if (!task.confirmationValid || !task.dimension || busy(latestAttempt(task)) ||
        this.running.has(task.taskId) || this.deleting.has(task.taskId)) return;
    const attempt = {
      requestId: newPrepId(), taskId: task.taskId, status: 'queued',
      confirmed: structuredClone(previous?.confirmed ?? task.confirmed),
      confirmationId: previous?.confirmationId ?? task.confirmationId,
      dimension: previous?.dimension ?? task.dimension,
      queuedAt: timestamp(), response: null, scene: null, error: null,
    };
    if (modification) attempt.modification = structuredClone(modification);
    else if (previous?.modification) attempt.modification = structuredClone(previous.modification);
    task.model = null;
    this.queue.push({ task, attempt });
    task.attempts.push(attempt);
    this.change(task);
    this.drain();
  }

  cancel(task) {
    const attempt = latestAttempt(task);
    if (!busy(attempt)) return;
    this.queue = this.queue.filter(job => job.attempt !== attempt);
    attempt.status = 'canceled';
    attempt.finishedAt = timestamp();
    this.running.get(task.taskId)?.abort();
    this.change(task);
    this.drain();
  }

  detach() {
    this.detached = true;
    this.onChange = () => {};
    this.queue.length = 0;
    clearTimeout(this.timer);
  }

  drain() {
    if (this.detached) return;
    clearTimeout(this.timer);
    const delay = this.pauseUntil - Date.now();
    if (delay > 0 && this.queue.length) {
      this.timer = setTimeout(() => this.drain(), delay);
      return;
    }
    while (this.running.size < MAX_CONCURRENT) {
      const index = this.queue.findIndex(({ task }) => !this.deleting.has(task.taskId));
      if (index === -1) break;
      const [{ task, attempt }] = this.queue.splice(index, 1);
      const controller = new AbortController();
      this.running.set(task.taskId, controller);
      void this.run(task, attempt, controller);
    }
  }

  async run(task, attempt, controller) {
    const current = () => this.tasks.get(task.taskId) === task &&
      latestAttempt(task)?.requestId === attempt.requestId && attempt.status === 'running';
    const saveResponse = result => {
      if (!result) return;
      const { rawText, content, requestedModel, model, httpStatus, elapsedMs, usage, requestId, retryAfter } = result;
      attempt.response = { rawText, content, requestedModel, model, httpStatus, elapsedMs, usage, upstreamRequestId: requestId, retryAfter };
    };
    attempt.status = 'running';
    attempt.startedAt = timestamp();
    this.change(task, { defer: true });
    try {
      await this.flush(task);
      if (!current() || controller.signal.aborted) return;
      if (this.detached) {
        attempt.status = 'interrupted';
        attempt.error = { message: '工作台重新载入，请手动重试。' };
        this.change(task);
        return;
      }
      if (this.deleting.has(task.taskId) || this.pauseUntil > Date.now()) {
        attempt.status = 'queued';
        delete attempt.startedAt;
        this.queue.unshift({ task, attempt });
        this.change(task);
        return;
      }
      const messages = buildMessages({
        ...attempt.confirmed,
        dimension: attempt.dimension,
        confirmed: true,
      });
      if (attempt.modification) {
        messages.push({ role: 'user', content: `请基于以下当前场景完整代码进行增量修改，优先保留未要求修改的物理计算、运动逻辑、交互和动画。仍按系统要求输出完整场景 JSON。
【当前场景代码】
${attempt.modification.sceneCode}
【当前场景信息】
${JSON.stringify(attempt.modification.sceneMetadata && (({ referenceAdaptation, ...metadata }) => metadata)(attempt.modification.sceneMetadata))}
【此前修改历史】
${JSON.stringify(attempt.modification.history)}
【本次教师意见】
${attempt.modification.instruction}` });
      }
      const result = await generateScene({ messages, signal: controller.signal });
      if (!current()) return;
      saveResponse(result);
      let parsed;
      try { parsed = parseSceneResponse(result.content); }
      catch (error) { throw Object.assign(new Error(`场景代码解析失败：${error.message}`), { code: 'SCENE_PARSE' }); }
      const { sceneCode, sceneMetadata } = parsed;
      attempt.scene = { sceneCode, sceneMetadata };
      const consistency = checkDimensionConsistency(sceneCode, attempt.dimension);
      if (consistency.status !== 'ok') throw new Error(`演示类型无法确认：${consistency.message}`);
      validateStandaloneScene(sceneCode);
      if (attempt.modification) {
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts');
        // Keep the validation frame in the viewport so browsers can run its animation frames.
        frame.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:480px;border:0;opacity:0.01;pointer-events:none;z-index:-1';
        document.body.append(frame);
        const preview = new ScenePreview(frame);
        const abort = () => preview.stop();
        controller.signal.addEventListener('abort', abort, { once: true });
        try { await preview.run(sceneCode); }
        finally { controller.signal.removeEventListener('abort', abort); preview.dispose(); frame.remove(); }
        if (!current() || controller.signal.aborted) return;
      }
      attempt.status = 'success';
      task.activeSceneId = attempt.requestId;
    } catch (error) {
      if (!current()) return;
      saveResponse(error.result);
      attempt.status = 'failed';
      let message = error.kind === 'DEEPSEEK' ? `模型生成失败：${error.message}` : error.message;
      if (error.result?.httpStatus === 429) {
        this.pauseUntil = Math.max(this.pauseUntil, Date.now() + rateLimitDelay(error.result.retryAfter));
        message = 'DeepSeek 请求受限（HTTP 429）。请稍后手动重试，等待中的题目会在冷却后继续。';
      }
      attempt.error = { message, code: error.code ?? null };
    } finally {
      this.running.delete(task.taskId);
      if (['success', 'failed'].includes(attempt.status)) {
        attempt.finishedAt = timestamp();
        this.change(task);
      } else {
        this.onChange(task);
      }
      this.drain();
    }
  }
}

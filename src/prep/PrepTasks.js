import { ScenePreview } from '../ui/ScenePreview.js';
import { resolveLocalAsset } from '../services/localAssets.js';
import { orchestrateSceneStream, repairSceneOnServer } from '../services/sceneOrchestrator.js';
import { checkDimensionConsistency } from '../ui/sceneContract.js';
import { compactSceneCodeForAi } from './PrepHtmlImport.js';
import { deletePrepTask, listPrepTasks, newPrepId, prepStorageError, writePrepTask } from './prepRecords.js';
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

async function verifySceneInOffscreenFrame(sceneCode, signal) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  // 保持在视口内极低透明度，确保浏览器触发 requestAnimationFrame 完成首帧 WebGL 检测
  frame.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:480px;border:0;opacity:0.01;pointer-events:none;z-index:-1';
  document.body.append(frame);
  const preview = new ScenePreview(frame);
  const abort = () => preview.stop();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    return await preview.run(sceneCode, { timeoutMs: 30000 });
  } finally {
    signal?.removeEventListener('abort', abort);
    preview.dispose();
    frame.remove();
  }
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

  enqueue(task, previous, modification = null, options = {}) {
    if (!task.confirmationValid || !task.dimension || busy(latestAttempt(task)) ||
        this.running.has(task.taskId) || this.deleting.has(task.taskId)) return;
    const qualityTier = ['basic', 'enhanced', 'premium'].includes(options.qualityTier)
      ? options.qualityTier
      : (previous?.qualityTier || 'basic');
    const enrichQuantitative = Boolean(options.enrichQuantitative || previous?.enrichQuantitative);
    const bypassCache = Boolean(options.bypassCache || qualityTier !== 'basic' || enrichQuantitative);
    const initialLabel = enrichQuantitative
      ? '正在基于当前定性演示增量构建「定量分析」独立画布…'
      : qualityTier === 'premium'
        ? '正在启用高参数模型 qwen4-max 深度思考，可能会耗费更多时间，请稍等…'
        : qualityTier === 'enhanced'
          ? '正在启用高思考强度精修当前场景，请稍等…'
          : '已进入备课生成队列…';
    const attempt = {
      requestId: newPrepId(), taskId: task.taskId, status: 'queued',
      confirmed: structuredClone(previous?.confirmed ?? task.confirmed),
      confirmationId: previous?.confirmationId ?? task.confirmationId,
      dimension: previous?.dimension ?? task.dimension,
      qualityTier,
      enrichQuantitative,
      bypassCache,
      queuedAt: timestamp(), response: null, scene: null, error: null,
      progress: { stage: 'queued', qualityTier, enrichQuantitative, label: initialLabel },
    };
    if (options.feedback) attempt.feedback = structuredClone(options.feedback);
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
    const updateProgress = (patch) => {
      if (!current()) return;
      attempt.progress = { ...(attempt.progress || {}), ...patch };
      this.onChange(task);
    };

    const qualityTier = attempt.qualityTier || 'basic';
    const enrichQuantitative = Boolean(attempt.enrichQuantitative);
    const isUpgrade = qualityTier !== 'basic';
    attempt.status = 'running';
    attempt.startedAt = timestamp();
    attempt.progress = {
      stage: (isUpgrade || enrichQuantitative) ? 'planning' : 'local_route',
      qualityTier,
      enrichQuantitative,
      label: enrichQuantitative
        ? '保留原定性 3D 情景，正在增量构建独立「定量分析」画布（质点受力图 + 运动曲线 + 切换按钮）…'
        : qualityTier === 'premium'
          ? '正在使用高参数模型 qwen4-max 深度思考，可能会耗费更多时间，请稍等…'
          : qualityTier === 'enhanced'
            ? '正在使用高思考强度模型精修场景，请稍候…'
            : '正在检索本地精品物理模型库…',
    };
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

      const questionText = (attempt.confirmed?.questionText || '').trim();
      const description = (attempt.confirmed?.description || '').trim();
      const primaryText = questionText || description;
      const isModification = Boolean(attempt.modification);

      // 第一步：显式调用 /api/rag/resolve —— 命中 55 本地成品时浏览器 Network 面板零大模型请求！
      if (!isModification && !isUpgrade && !enrichQuantitative) {
        const localRoute = await resolveLocalAsset(primaryText, { signal: controller.signal });
        if (!current()) return;
        if (localRoute.is_local_asset) {
          const asset = localRoute.asset;
          const sceneMetadata = {
            title: String(asset.name || asset.id || '本地物理模型').slice(0, 20),
            objects: [asset.name || asset.id],
            parameters: [],
            description: localRoute.route === 'guizhou' ? '山隅通象本地模型' : '人教版教材本地模型',
            presentationBounds: { min: [0, 0, 0], max: [10, 5, 10] },
          };
          attempt.scene = { sceneCode: '', sceneMetadata };
          attempt.localAsset = {
            id: asset.id ?? null,
            branch: localRoute.route ?? null,
            name: asset.name || asset.id || '本地模型',
            htmlUrl: asset.html_url,
          };
          attempt.response = {
            requestedModel: 'local-rag-1',
            model: `local-${localRoute.route}-${asset.id}`,
            httpStatus: 200,
            elapsedMs: localRoute.elapsedMs,
            usage: null,
            pipeline: { route: localRoute.route, modelId: asset.id, matchedTerms: localRoute.matched_terms },
            rawText: `本地资产命中：${asset.html_url}（零大模型请求，${Math.round(localRoute.elapsedMs)} ms，命中词：${(localRoute.matched_terms || []).join('、')}）`,
            content: null,
          };
          attempt.progress = { stage: 'done', label: '命中本地成品模型，正在直载…' };
          attempt.status = 'success';
          task.activeSceneId = attempt.requestId;
          return;
        }
      }

      // 第二步：长尾题 / 本地成品二次定制 / AI 场景增量修改 -> SSE 编排流水线
      // 若是对本地成品点「修改场景」，不传本地 5000 行 HTML，而是带着原题 + 修改要求走三模型定制
      const fromLocalAsset = Boolean(attempt.modification?.fromLocalAsset);
      const rawPrevCode = (fromLocalAsset || qualityTier === 'premium') ? null : (attempt.modification?.sceneCode || null);
      const compactedPrevCode = rawPrevCode ? compactSceneCodeForAi(rawPrevCode) : null;
      const orchestratePayload = {
        questionText,
        description,
        structured: attempt.confirmed?.structured ?? null,
        dimension: attempt.dimension,
        qualityTier,
        enrichQuantitative,
        bypassCache: Boolean(attempt.bypassCache || isUpgrade || enrichQuantitative),
        isModification: isModification || enrichQuantitative,
        skipLocalAsset: isModification || isUpgrade || enrichQuantitative,
        instruction: attempt.modification?.instruction || '',
        previousSceneCode: compactedPrevCode,
        previousHistory: qualityTier === 'premium' ? [] : (attempt.modification?.history || []),
      };

      const result = await orchestrateSceneStream(orchestratePayload, {
        signal: controller.signal,
        onStage: (data) => updateProgress({
          stage: data.stage,
          label: data.label,
          qualityTier: data.qualityTier ?? attempt.progress?.qualityTier ?? qualityTier,
          enrichQuantitative: data.enrichQuantitative ?? attempt.progress?.enrichQuantitative ?? enrichQuantitative,
          domainLabel: data.domainLabel ?? attempt.progress?.domainLabel,
          themeId: data.themeId ?? attempt.progress?.themeId,
          themeName: data.themeName ?? attempt.progress?.themeName,
          allowGuizhouStyle: data.allowGuizhouStyle ?? attempt.progress?.allowGuizhouStyle,
          plannerDegraded: data.stage === 'planning_degraded' ? true : attempt.progress?.plannerDegraded,
          fallbackUsed: data.stage === 'coder_fallback' ? true : attempt.progress?.fallbackUsed,
          fallbackModel: data.toModel ?? attempt.progress?.fallbackModel,
          planSummary: data.planSummary ?? attempt.progress?.planSummary,
        }),
        onProgress: (data) => updateProgress({
          stage: data.stage,
          label: data.label,
          qualityTier: data.qualityTier ?? attempt.progress?.qualityTier ?? qualityTier,
          thinkingChars: data.thinkingChars ?? attempt.progress?.thinkingChars,
          chars: data.chars ?? attempt.progress?.chars,
          lines: data.lines ?? attempt.progress?.lines,
        }),
      });
      if (!current()) return;

      if (result.is_local_asset && result.asset?.html_url) {
        attempt.scene = {
          sceneCode: '',
          sceneMetadata: {
            title: String(result.asset.name || '本地模型').slice(0, 20),
            objects: [result.asset.name || '本地模型'],
            parameters: [],
            description: result.route === 'guizhou' ? '山隅通象本地模型' : '人教版教材本地模型',
            presentationBounds: { min: [0, 0, 0], max: [10, 5, 10] },
          },
        };
        attempt.localAsset = {
          id: result.asset.id ?? null,
          branch: result.route ?? null,
          name: result.asset.name || result.asset.id || '本地模型',
          htmlUrl: result.asset.html_url,
        };
        attempt.response = {
          requestedModel: 'local-rag-1',
          model: `local-${result.route}-${result.asset.id}`,
          httpStatus: 200,
          elapsedMs: result.elapsedMs,
          pipeline: result.pipeline,
          rawText: `本地资产命中：${result.asset.html_url}（未调用大模型）`,
          content: null,
        };
      } else {
        let sceneCode = result.sceneCode;
        let sceneMetadata = result.sceneMetadata;
        const pipeline = { ...(result.pipeline || {}), cached: Boolean(result.cached) };

        const consistency = checkDimensionConsistency(sceneCode, attempt.dimension);
        if (consistency.status !== 'ok') throw new Error(`演示类型无法确认：${consistency.message}`);
        validateStandaloneScene(sceneCode);

        // 首帧沙盒健康校验 + 运行报错按需静默自愈（最多 1 次）
        if (!result.cached) {
          updateProgress({ stage: 'verifying_frame', label: '正在沙盒中验证首帧渲染与脚本健康…' });
          try {
            await verifySceneInOffscreenFrame(sceneCode, controller.signal);
          } catch (runtimeErr) {
            if (!current() || controller.signal.aborted || runtimeErr?.code === 'SCENE_CANCELED') return;
            if (runtimeErr?.code !== 'SCENE_WEBGL') {
              updateProgress({
                stage: 'self_healing',
                label: '检测到首帧脚本异常，正在自动定点自愈（最多 1 次）…',
              });
              const repaired = await repairSceneOnServer({
                questionText,
                description,
                dimension: attempt.dimension,
                sceneCode,
                sceneMetadata,
                runtimeError: runtimeErr.message || String(runtimeErr),
              }, { signal: controller.signal });
              if (!current() || controller.signal.aborted) return;
              const recheck = checkDimensionConsistency(repaired.sceneCode, attempt.dimension);
              if (recheck.status !== 'ok') throw new Error(`自愈后维度不匹配：${recheck.message}`);
              validateStandaloneScene(repaired.sceneCode);
              await verifySceneInOffscreenFrame(repaired.sceneCode, controller.signal);
              sceneCode = repaired.sceneCode;
              sceneMetadata = repaired.sceneMetadata || sceneMetadata;
              pipeline.runtimeRepaired = true;
              pipeline.repairMeta = repaired.repairMeta;
            } else {
              throw runtimeErr;
            }
          }
        }

        if (!current() || controller.signal.aborted) return;
        attempt.hasQuantitative = Boolean(enrichQuantitative || pipeline.hasQuantitative);
        attempt.scene = { sceneCode, sceneMetadata };
        attempt.response = {
          requestedModel: pipeline.plannerModel ? `${pipeline.plannerModel} + ${pipeline.coderModel || 'deepseek-flash'}` : (pipeline.coderModel || 'deepseek-flash'),
          model: pipeline.cached
            ? `cache (${pipeline.coderModel || 'deepseek-flash'})`
            : [pipeline.plannerDegraded ? '规划降级' : pipeline.plannerModel, pipeline.coderModel].filter(Boolean).join(' → '),
          httpStatus: result.httpStatus ?? 200,
          elapsedMs: result.elapsedMs,
          usage: pipeline.usage ?? null,
          pipeline,
          rawText: JSON.stringify(pipeline, null, 2),
          content: null,
        };
      }

      attempt.progress = { stage: 'done', label: '场景已就绪' };
      attempt.status = 'success';
      task.activeSceneId = attempt.requestId;
    } catch (error) {
      if (!current()) return;
      if (error?.result) {
        attempt.response = {
          requestedModel: 'orchestrator',
          model: null,
          jobId: error.result.jobId ?? null,
          errorCode: error.code ?? null,
          httpStatus: error.result.httpStatus ?? null,
          elapsedMs: error.result.elapsedMs ?? null,
          rawText: error.result.rawText || error.message || null,
          retryAfter: error.result.retryAfter ?? null,
        };
      }
      attempt.status = 'failed';
      let message = error.kind === 'ORCHESTRATE' ? `协同生成失败：${error.message}` : error.message;
      if (error.result?.upstreamStatus === 429 || error.result?.httpStatus === 429) {
        this.pauseUntil = Math.max(this.pauseUntil, Date.now() + rateLimitDelay(error.result.retryAfter));
        message = '上游模型请求受限（HTTP 429）。请稍后手动重试，等待中的题目会在冷却后继续。';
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

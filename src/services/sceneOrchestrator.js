// 四模型协同 + 双 RAG 编排流客户端（SSE 接收 + 首帧运行报错静默自愈）

import { apiErrorMessage, requestJson } from './request.js';
import { apiPath } from './apiPath.js';

export const DEFAULT_ORCHESTRATE_TIMEOUT_MS = 420000;

const ACTIVE_JOB_STATES = new Set(['running', 'planning', 'coding', 'healing']);
const STEP_JOB_STATES = new Set(['planned', 'needs_heal']);
const STAGE_LABELS = { planning: '物理规划', coding: '代码生成', healing: '自愈修复' };
const STALL_THRESHOLD_MS = 45000;

export class SceneOrchestrateError extends Error {
  constructor(message, code = 'ORCHESTRATE_ERROR', result = {}) {
    super(message);
    this.name = 'SceneOrchestrateError';
    this.kind = 'ORCHESTRATE';
    this.code = code;
    this.result = result;
  }
}

async function orchestrateSceneSSE(payload, {
  signal,
  timeoutMs = DEFAULT_ORCHESTRATE_TIMEOUT_MS,
  onStage = () => {},
  onProgress = () => {},
} = {}) {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = timeoutMs > 0
    ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs)
    : null;

  const startedAt = performance.now();
  let httpStatus;
  try {
    const response = await fetch(apiPath('/api/scene/orchestrate'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: 'no-store',
    });
    httpStatus = response.status;

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      let parsed = null;
      try { parsed = text ? JSON.parse(text) : null; } catch {}
      const detail = apiErrorMessage(parsed) || text.slice(0, 300);
      throw new SceneOrchestrateError(
        `演示编排服务失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`,
        response.status === 401 ? 'ORCHESTRATE_AUTH' : 'ORCHESTRATE_HTTP',
        { httpStatus: response.status, rawText: text, elapsedMs: performance.now() - startedAt },
      );
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new SceneOrchestrateError('浏览器不支持流式读取编排响应。', 'ORCHESTRATE_STREAM', {});
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let finalResult = null;
    let streamError = null;

    const handleBlock = (block) => {
      const lines = block.split(/\r?\n/);
      let eventName = 'message';
      const dataLines = [];
      for (const line of lines) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) return;
      let data;
      try {
        data = JSON.parse(dataLines.join('\n'));
      } catch {
        return;
      }
      if (eventName === 'stage') onStage(data);
      else if (eventName === 'progress') onProgress(data);
      else if (eventName === 'result') finalResult = data;
      else if (eventName === 'error') streamError = data;
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIndex;
      while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        handleBlock(block);
      }
    }
    if (buffer.trim()) handleBlock(buffer);

    if (streamError) {
      throw new SceneOrchestrateError(
        streamError.message || '编排流水线生成失败',
        streamError.code || 'ORCHESTRATE_FAILED',
        {
          httpStatus: response.status,
          upstreamStatus: streamError.httpStatus || null,
          retryAfter: streamError.retryAfter || null,
          elapsedMs: performance.now() - startedAt,
        },
      );
    }
    if (!finalResult) {
      throw new SceneOrchestrateError('流式编排提前结束，未收到最终演示结果。', 'ORCHESTRATE_EMPTY', {
        httpStatus: response.status,
        elapsedMs: performance.now() - startedAt,
      });
    }

    return {
      ...finalResult,
      httpStatus: response.status,
      elapsedMs: Math.round(performance.now() - startedAt),
    };
  } catch (error) {
    if (error instanceof SceneOrchestrateError) throw error;
    if (timedOut) {
      throw new SceneOrchestrateError(`演示生成超过 ${Math.round(timeoutMs / 1000)} 秒未完成，请重试。`, 'ORCHESTRATE_TIMEOUT', { httpStatus });
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const message = httpStatus ? '演示编排连接中断' : '无法连接演示编排服务';
    throw new SceneOrchestrateError(`${message}：${error.message || '网络异常'}`, 'ORCHESTRATE_NETWORK', { httpStatus });
  } finally {
    if (timer) clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function orchestrateSceneStream(payload, {
  signal,
  timeoutMs = DEFAULT_ORCHESTRATE_TIMEOUT_MS,
  onStage = () => {},
  onProgress = () => {},
} = {}) {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const startedAt = performance.now();
  const deadline = AbortSignal.timeout(Math.max(0, Math.ceil(timeoutMs)));
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const abortableDelay = (ms) => new Promise((resolve, reject) => {
    requestSignal.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(requestSignal.reason);
    };
    const timer = setTimeout(() => {
      requestSignal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    requestSignal.addEventListener('abort', onAbort, { once: true });
  });

  let httpStatus;
  let jobId;
  const timeoutError = () => new SceneOrchestrateError(
    `演示生成超过 ${Math.round(timeoutMs / 1000)} 秒未完成，请重试。`,
    'ORCHESTRATE_TIMEOUT',
    { httpStatus, jobId },
  );
  let created;
  try {
    created = await fetch(apiPath('/api/scene/jobs'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: requestSignal,
      cache: 'no-store',
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (deadline.aborted) throw timeoutError();
    throw new SceneOrchestrateError(`无法提交演示生成任务：${error.message || '网络异常'}`, 'ORCHESTRATE_NETWORK');
  }
  httpStatus = created.status;
  if (created.status === 404 || created.status === 405) {
    const remaining = timeoutMs - (performance.now() - startedAt);
    if (remaining <= 0) throw timeoutError();
    return orchestrateSceneSSE(payload, { signal, timeoutMs: remaining, onStage, onProgress });
  }
  if (!created.ok) {
    const text = await created.text().catch(() => '');
    if (signal?.aborted) throw signal.reason;
    if (deadline.aborted) throw timeoutError();
    let parsed = null;
    try { parsed = text ? JSON.parse(text) : null; } catch {}
    throw new SceneOrchestrateError(
      `演示编排服务失败（HTTP ${created.status}）${apiErrorMessage(parsed) ? `：${apiErrorMessage(parsed)}` : ''}`,
      'ORCHESTRATE_HTTP',
      { httpStatus: created.status, rawText: text, elapsedMs: performance.now() - startedAt },
    );
  }
  const receipt = await created.json().catch(() => null);
  if (signal?.aborted) throw signal.reason;
  if (deadline.aborted) throw timeoutError();
  jobId = receipt?.jobId;
  if (created.status !== 202 || typeof jobId !== 'string' || !jobId) {
    throw new SceneOrchestrateError('演示编排服务未返回有效的任务编号。', 'ORCHESTRATE_JOB_PROTOCOL', { httpStatus });
  }
  let cursor = 0;
  let pollFailures = 0;
  const triggeredSteps = new Set();
  let staleHeartbeatKey = null;
  let staleRescueAt = 0;
  const triggerStep = async (key) => {
    if (triggeredSteps.has(key)) return;
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const stepped = await fetch(apiPath(`/api/scene/jobs?id=${encodeURIComponent(jobId)}&action=step`), {
          method: 'POST',
          signal: requestSignal,
          cache: 'no-store',
        });
        httpStatus = stepped.status;
        if (stepped.ok) {
          triggeredSteps.add(key);
          return;
        }
        if (stepped.status === 404) {
          throw new SceneOrchestrateError('生成任务不存在或已过期，请重试。', 'ORCHESTRATE_JOB_MISSING', { httpStatus, jobId });
        }
        if (stepped.status === 405) {
          // 旧后端不支持接力推进，保持轮询，交给停滞判定收尾
          triggeredSteps.add(key);
          return;
        }
        lastError = new SceneOrchestrateError(`推进演示生成失败（HTTP ${stepped.status}）`, 'ORCHESTRATE_STEP_FAILED', { httpStatus, jobId });
        if (stepped.status < 500) break;
      } catch (error) {
        if (error instanceof SceneOrchestrateError) throw error;
        requestSignal.throwIfAborted();
        lastError = new SceneOrchestrateError(`无法推进演示生成：${error.message || '网络异常'}`, 'ORCHESTRATE_NETWORK', { httpStatus, jobId });
      }
      if (attempt < 3) await abortableDelay(600);
    }
    throw lastError;
  };
  try {
    while (!requestSignal.aborted) {
      let response;
      let data;
      let failure;
      try {
        response = await fetch(apiPath(`/api/scene/jobs?id=${encodeURIComponent(jobId)}&after=${cursor}`), {
          signal: requestSignal,
          cache: 'no-store',
        });
        httpStatus = response.status;
        if (response.ok) data = await response.json();
      } catch (error) {
        requestSignal.throwIfAborted();
        failure = new SceneOrchestrateError(
          response ? '读取演示任务响应失败。' : `无法查询演示任务：${error.message || '网络异常'}`,
          response ? 'ORCHESTRATE_JOB_PROTOCOL' : 'ORCHESTRATE_NETWORK',
          { httpStatus, jobId },
        );
      }
      if (response?.status === 404) {
        failure = new SceneOrchestrateError('生成任务不存在或已过期，请重试。', 'ORCHESTRATE_JOB_MISSING', { httpStatus, jobId });
      } else if (response && !response.ok) {
        failure = new SceneOrchestrateError(`演示编排服务失败（HTTP ${httpStatus}）`, 'ORCHESTRATE_HTTP', { httpStatus, jobId });
        if (httpStatus < 500) throw failure;
      }
      if (failure) {
        if (++pollFailures >= 3) throw failure;
        await abortableDelay(1000);
        continue;
      }
      pollFailures = 0;
      if (!Array.isArray(data?.events)) {
        throw new SceneOrchestrateError('演示编排服务返回了无效的任务进度。', 'ORCHESTRATE_JOB_PROTOCOL', { httpStatus, jobId });
      }
      for (const item of data.events) {
        cursor = Math.max(cursor, item.index + 1);
        if (item.event === 'stage') onStage(item.data);
        else if (item.event === 'progress') onProgress(item.data);
      }
      if (data?.state === 'done' && data.result) {
        return { ...data.result, httpStatus, elapsedMs: Math.round(performance.now() - startedAt) };
      }
      if (data?.state === 'error') {
        throw new SceneOrchestrateError(
          data.error?.message || '编排流水线生成失败',
          data.error?.code || 'ORCHESTRATE_FAILED',
          {
            httpStatus,
            jobId,
            upstreamStatus: data.error?.httpStatus || null,
            retryAfter: data.error?.retryAfter || null,
            elapsedMs: performance.now() - startedAt,
          },
        );
      }
      const state = data?.state;
      if (!ACTIVE_JOB_STATES.has(state) && !STEP_JOB_STATES.has(state)) {
        throw new SceneOrchestrateError('演示编排服务返回了无效的任务状态。', 'ORCHESTRATE_JOB_PROTOCOL', { httpStatus, jobId });
      }
      if (STEP_JOB_STATES.has(state)) {
        await triggerStep(`${state}:${data.updatedAt}`);
        await abortableDelay(500);
        continue;
      }
      const heartbeatAt = Number.isFinite(data.lastHeartbeatAt) ? data.lastHeartbeatAt : data.updatedAt;
      if (!Number.isFinite(heartbeatAt)) {
        throw new SceneOrchestrateError('演示编排服务返回了无效的任务心跳。', 'ORCHESTRATE_JOB_PROTOCOL', { httpStatus, jobId });
      }
      const staleMs = Date.now() - heartbeatAt;
      if (staleMs > STALL_THRESHOLD_MS) {
        const staleKey = `${state}:${heartbeatAt}`;
        if (staleHeartbeatKey !== staleKey) {
          staleHeartbeatKey = staleKey;
          staleRescueAt = Date.now();
          // 本棒疑似被平台强杀：先请求后端断点续跑（代码/自愈棒自动切备用模型）
          await triggerStep(`stalled:${staleKey}`);
        } else if (Date.now() - staleRescueAt > 15000) {
          const label = STAGE_LABELS[state] || '生成';
          throw new SceneOrchestrateError(
            `生成任务在「${label}」阶段长时间无进度（最近心跳距今 ${Math.round(staleMs / 1000)} 秒），请重试。`,
            'ORCHESTRATE_STALLED',
            { httpStatus, jobId, stage: state, staleSec: Math.round(staleMs / 1000) },
          );
        }
      } else {
        staleHeartbeatKey = null;
      }
      await abortableDelay(1000);
    }
    requestSignal.throwIfAborted();
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (deadline.aborted) throw timeoutError();
    throw error;
  }
}

export async function repairSceneOnServer(payload, { signal, timeoutMs = 150000 } = {}) {
  const req = await requestJson(apiPath('/api/scene/repair'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
    timeoutMs,
  });
  if (!req.response.ok || req.jsonError || !req.payload?.sceneCode) {
    const detail = apiErrorMessage(req.payload);
    throw new SceneOrchestrateError(
      `场景自愈修复失败（HTTP ${req.response.status}）${detail ? `：${detail}` : ''}`,
      'REPAIR_HTTP',
      { httpStatus: req.response.status, rawText: req.rawText, elapsedMs: req.elapsedMs },
    );
  }
  return { ...req.payload, elapsedMs: req.elapsedMs };
}

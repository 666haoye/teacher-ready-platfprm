import { loadLocalAssetIndex, routeQuestion } from '../../server/localAssets.js';
import { generateQuiz } from '../../server/quizGenerator.js';
import { orchestrateScene, repairSceneRuntime, runCodeStage, runHealStage, runPlanStage } from '../../server/ragOrchestrator.js';
import { buildSceneCacheKey, createSceneCacheStore } from './sceneCache.js';
import { createMobileUploadHandler } from './mobileUpload.js';
import { createSceneJobManager } from './sceneJobs.js';

const JSON_LIMIT = 8 * 1024 * 1024;
const QWEN_TIMEOUT_MS = 180_000;

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

async function readJson(request) {
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > JSON_LIMIT) throw new Error('请求体过大');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > JSON_LIMIT) throw new Error('请求体过大');
  const body = JSON.parse(text);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('请求体必须是 JSON 对象');
  return body;
}

function firstEnv(env, names, fallback = '') {
  return names.map((name) => env[name]).find(Boolean) || fallback;
}

async function proxyQwen(request, url, env) {
  const token = firstEnv(env, ['QWEN_API_KEY', 'DASHSCOPE_API_KEY']);
  if (!token) return json(401, { error: 'missing token: QWEN_API_KEY' });
  let body;
  try {
    body = await readJson(request);
  } catch {
    return json(400, { error: 'invalid JSON request' });
  }
  const model = firstEnv(env, ['QWEN_VISION_MODEL_ID', 'QWEN_MODEL_ID'], 'qwen3.8-flash');
  const base = String(env.QWEN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, '');
  const payload = { ...body, model };
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, QWEN_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  request.signal.addEventListener('abort', onAbort, { once: true });
  const forward = (outbound) => fetch(`${base}/chat/completions${url.search}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(outbound),
    signal: controller.signal,
  });
  try {
    let upstream = await forward(payload);
    if ((upstream.status === 400 || upstream.status === 422) && Object.hasOwn(payload, 'enable_thinking')) {
      const errorText = await upstream.text().catch(() => '');
      if (/enable_thinking/i.test(errorText)) {
        const fallback = { ...payload, reasoning_effort: payload.enable_thinking === false ? 'none' : 'low' };
        delete fallback.enable_thinking;
        upstream = await forward(fallback);
      } else {
        return new Response(errorText, { status: upstream.status, headers: { 'Content-Type': upstream.headers.get('content-type') || 'application/json' } });
      }
    }
    const headers = {};
    for (const name of ['content-type', 'retry-after']) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    if (payload.stream && upstream.ok && upstream.body && String(headers['content-type'] || '').includes('text/event-stream')) {
      headers['Cache-Control'] = 'no-cache, no-transform';
      headers['X-Accel-Buffering'] = 'no';
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch (error) {
    if (timedOut) return json(504, { error: `upstream timeout after ${Math.round(QWEN_TIMEOUT_MS / 1000)}s` });
    if (controller.signal.aborted) return new Response(null, { status: 499 });
    return json(502, { error: '识图上游请求失败' });
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', onAbort);
  }
}

function orchestrationResponse(promiseFactory, request) {
  const encoder = new TextEncoder();
  let controller;
  let heartbeat;
  const stopHeartbeat = () => {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
  };
  const stream = new ReadableStream({
    start(streamController) {
      controller = streamController;
      const send = (event, data) => streamController.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      heartbeat = setInterval(() => {
        try { streamController.enqueue(encoder.encode(': heartbeat\n\n')); } catch { stopHeartbeat(); }
      }, 10000);
      const onAbort = () => {
        stopHeartbeat();
        try { streamController.close(); } catch {}
      };
      request.signal.addEventListener('abort', onAbort, { once: true });
      promiseFactory(send, request.signal)
        .catch((error) => {
          if (!request.signal.aborted) {
            send('error', {
              message: String(error?.message || error),
              code: error?.code || 'ORCHESTRATE_ERROR',
              httpStatus: error?.status || 500,
              retryAfter: error?.retryAfter || null,
            });
          }
        })
        .finally(() => {
          stopHeartbeat();
          request.signal.removeEventListener('abort', onAbort);
          try { streamController.close(); } catch {}
        });
    },
    cancel() {
      stopHeartbeat();
      controller?.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

export function createHandler(storage, env = {}) {
  const cacheStore = createSceneCacheStore(storage);
  const mobileUpload = createMobileUploadHandler(storage, env);
  let indexPromise = null;
  const getIndex = () => (indexPromise ??= loadLocalAssetIndex());
  const stageRunners = {
    plan: async (payload, ctx) => runPlanStage(payload, {
      env, index: await getIndex(), cacheStore, onEvent: ctx.onEvent, signal: ctx.signal, deadlineAt: ctx.deadlineAt,
    }),
    code: async (checkpoint, ctx) => runCodeStage(checkpoint, {
      env,
      cacheStore,
      onEvent: ctx.onEvent,
      signal: ctx.signal,
      deadlineAt: ctx.deadlineAt,
      stepBudgetMs: ctx.stepBudgetMs,
      preferFallback: ctx.preferFallback,
    }),
    heal: async (healCheckpoint, ctx) => runHealStage(healCheckpoint, {
      env,
      cacheStore,
      onEvent: ctx.onEvent,
      signal: ctx.signal,
      deadlineAt: ctx.deadlineAt,
      stepBudgetMs: ctx.stepBudgetMs,
      preferFallback: ctx.preferFallback,
    }),
  };
  const sceneJobs = createSceneJobManager(storage, stageRunners);

  return async function handler(request) {
    const url = new URL(request.url);
    const apiIndex = url.pathname.indexOf('/api/');
    if (apiIndex > 0) {
      url.pathname = url.pathname.slice(apiIndex);
    } else if (url.pathname !== '/health' && url.pathname.endsWith('/health')) {
      url.pathname = '/health';
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { Allow: 'GET,POST,DELETE,OPTIONS' } });
    }

    if (url.pathname === '/health') return json(200, { ok: true });
    if (url.pathname.startsWith('/api/mobile-upload/')) {
      const response = await mobileUpload(request, url);
      if (response) return response;
    }

    if (url.pathname === '/api/qwen/chat/completions') {
      if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
      return proxyQwen(request, url, env);
    }

    if (url.pathname === '/api/rag/resolve') {
      if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
      let body;
      try { body = await readJson(request); } catch { return json(400, { error: 'invalid JSON request' }); }
      const questionText = String(body.question_text ?? body.questionText ?? '').trim();
      if (!questionText) return json(400, { error: 'missing question_text' });
      const isModification = Array.isArray(body.messages) && body.messages.some((message) =>
        message?.role === 'user' && typeof message.content === 'string' && message.content.includes('【当前场景代码】'));
      const route = isModification ? routeQuestion('', await getIndex()) : routeQuestion(questionText, await getIndex());
      if (route.kind === 'local') {
        return json(200, {
          is_local_asset: true,
          route: route.branch,
          asset: { ...route.model, html_url: route.model.htmlPath },
          matched_terms: route.matchedTerms,
          score: route.score,
          domain: null,
          allow_guizhou_style: false,
        }, { 'X-RAG-Route': route.branch, 'X-RAG-Model': route.model.id });
      }
      const domainInfo = route.domainInfo;
      return json(200, {
        is_local_asset: false,
        route: 'long_tail',
        asset: null,
        matched_terms: [],
        domain: domainInfo?.domain ?? 'abstract_general',
        domain_label: domainInfo?.label ?? '通用抽象模型',
        allow_guizhou_style: Boolean(domainInfo?.allowGuizhouStyle),
        theme_id: domainInfo?.themeId ?? 'academic-blue',
        style_context: route.styleContext,
      }, {
        'X-RAG-Route': 'long_tail',
        'X-RAG-Style': domainInfo?.allowGuizhouStyle ? 'guizhou-batik-silver' : 'academic-blue',
      });
    }

    if (url.pathname === '/api/scene/jobs' || url.pathname === '/api/scene/jobs/step') {
      if (request.method === 'POST') {
        const wantsStep = url.pathname === '/api/scene/jobs/step' || url.searchParams.get('action') === 'step';
        if (wantsStep) {
          const id = url.searchParams.get('id') || '';
          const job = await sceneJobs.advance(id);
          if (!job) return json(404, { error: '生成任务不存在或已过期' });
          const settled = job.state === 'done' || job.state === 'error';
          return json(settled ? 200 : 202, {
            jobId: job.id,
            state: job.state,
            currentStage: job.currentStage,
            alreadyRunning: Boolean(job.alreadyRunning),
            pollAfterMs: 1000,
          });
        }
        let body;
        try { body = await readJson(request); } catch { return json(400, { error: 'invalid JSON request' }); }
        try {
          const job = await sceneJobs.create(body);
          return json(202, { jobId: job.id, state: job.state, pollAfterMs: 1000 });
        } catch {
          return json(503, { error: '暂时无法创建生成任务，请重试。' });
        }
      }
      if (request.method === 'GET') {
        const id = url.searchParams.get('id') || '';
        const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
        const job = await sceneJobs.get(id, after);
        if (!job) return json(404, { error: '生成任务不存在或已过期' });
        return json(200, job);
      }
      return json(405, { error: 'method not allowed' });
    }

    if (url.pathname === '/api/scene/orchestrate') {
      if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
      let body;
      try { body = await readJson(request); } catch { return json(400, { error: 'invalid JSON request' }); }
      return orchestrationResponse(async (onEvent, signal) => {
        await orchestrateScene(body, { env, index: await getIndex(), cacheStore, signal, onEvent });
      }, request);
    }

    if (url.pathname === '/api/scene/repair') {
      if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
      let body;
      try { body = await readJson(request); } catch { return json(400, { error: 'invalid JSON request' }); }
      try {
        return json(200, await repairSceneRuntime(body, { env, signal: request.signal }));
      } catch (error) {
        return json(error?.status >= 400 && error?.status < 600 ? error.status : 500, {
          error: String(error?.message || error),
          code: error?.code || 'REPAIR_ERROR',
        });
      }
    }

    if (url.pathname === '/api/quiz/generate') {
      if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
      let body;
      try { body = await readJson(request); } catch { return json(400, { error: '请求体不是有效的 JSON' }); }
      try {
        return json(200, await generateQuiz(body, { env, signal: request.signal }));
      } catch (error) {
        if (error?.name === 'AbortError') return new Response(null, { status: 499 });
        const status = error?.status >= 400 && error?.status < 600 ? error.status : 400;
        return json(status, {
          error: String(error?.message || error),
          code: error?.code || 'QUIZ_INVALID_INPUT',
          retryAfter: error?.retryAfter ?? null,
        });
      }
    }

    if (url.pathname === '/api/cache/lookup' || url.pathname === '/api/cache/store') {
      if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
      let body;
      try { body = await readJson(request); } catch { return json(400, { error: 'invalid JSON request' }); }
      const kind = body.kind === 'image' ? 'image' : body.kind === 'scene' ? 'scene' : null;
      if (!kind) return json(400, { error: 'kind must be "image" or "scene"' });
      if (url.pathname.endsWith('/lookup')) {
        if (kind === 'image') {
          const entry = await cacheStore.getImage(body.hash);
          return json(200, { hit: Boolean(entry), kind, entry }, { 'X-Cache-Hit': entry ? 'image' : 'miss' });
        }
        const hash = body.hash || await buildSceneCacheKey(body);
        const entry = await cacheStore.getScene(hash);
        return json(200, { hit: Boolean(entry), kind, hash, entry }, { 'X-Cache-Hit': entry ? 'scene' : 'miss' });
      }
      if (kind === 'image') {
        const stored = await cacheStore.setImage(body.hash, body.entry);
        return json(stored ? 200 : 400, { stored, kind });
      }
      const hash = body.hash || await buildSceneCacheKey(body);
      const stored = await cacheStore.setScene(hash, body.entry);
      return json(stored ? 200 : 400, { stored, kind, hash });
    }

    return json(404, { error: 'not found' });
  };
}

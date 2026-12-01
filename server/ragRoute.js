import { readJsonBody } from './aiProxy.js';
import {
  extractQuestionText,
  loadLocalAssetIndex,
  routeQuestion,
} from './localAssets.js';
import { handleCacheRoute } from './sceneCache.js';
import { orchestrateScene, repairSceneRuntime } from './ragOrchestrator.js';

let cachedIndexPromise = null;

function sendJson(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}

function getIndex(options) {
  if (options.index) return Promise.resolve(options.index);
  cachedIndexPromise ??= loadLocalAssetIndex(options.registryPath);
  return cachedIndexPromise;
}

function writeSseEvent(res, eventName, data) {
  if (res.destroyed || res.writableEnded) return;
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function handleOrchestrateSse(req, res, options) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'invalid JSON request' });
    return true;
  }

  const index = await getIndex(options);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', onClose);

  try {
    await orchestrateScene(body, {
      env: options.env ?? process.env,
      index,
      cacheStore: options.cacheStore,
      signal: controller.signal,
      onEvent: (eventName, payload) => writeSseEvent(res, eventName, payload),
    });
  } catch (error) {
    if (error?.name !== 'AbortError' && !res.destroyed && !res.writableEnded) {
      writeSseEvent(res, 'error', {
        message: String(error?.message || error),
        code: error?.code || 'ORCHESTRATE_ERROR',
        httpStatus: error?.status || 500,
        retryAfter: error?.retryAfter || null,
      });
    }
  } finally {
    res.off('close', onClose);
    if (!res.destroyed && !res.writableEnded) res.end();
  }
  return true;
}

async function handleRepair(req, res, options) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'invalid JSON request' });
    return true;
  }
  const controller = new AbortController();
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  res.once('close', onClose);
  try {
    const repaired = await repairSceneRuntime(body, {
      env: options.env ?? process.env,
      signal: controller.signal,
    });
    sendJson(res, 200, repaired);
  } catch (error) {
    if (error?.name !== 'AbortError' && !res.destroyed) {
      sendJson(res, error?.status >= 400 && error?.status < 600 ? error.status : 500, {
        error: String(error?.message || error),
        code: error?.code || 'REPAIR_ERROR',
      });
    }
  } finally {
    res.off('close', onClose);
  }
  return true;
}

export async function handleRagRoute(req, res, options = {}) {
  const url = new URL(req.url, 'http://localhost');

  if (await handleCacheRoute(req, res, options)) return true;

  if (url.pathname === '/api/scene/orchestrate') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' });
      return true;
    }
    return handleOrchestrateSse(req, res, options);
  }

  if (url.pathname === '/api/scene/repair') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' });
      return true;
    }
    return handleRepair(req, res, options);
  }

  if (url.pathname !== '/api/rag/resolve' || req.method !== 'POST') return false;

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'invalid JSON request' });
    return true;
  }

  const index = await getIndex(options);
  const questionText = String(body.question_text ?? body.questionText ?? extractQuestionText(body.messages) ?? '').trim();
  console.log(`[RAG][OCR] question_text: ${JSON.stringify(questionText.slice(0, 120))}`);
  if (!questionText) {
    sendJson(res, 400, { error: 'missing question_text' });
    return true;
  }

  // 增量修改请求必须交给大模型：教师意见里复述的题目关键词不应命中本地资产而丢弃修改
  const isModification = Array.isArray(body.messages) && body.messages.some((message) =>
    message?.role === 'user' && typeof message.content === 'string' && message.content.includes('【当前场景代码】'));
  const route = isModification ? routeQuestion('', index) : routeQuestion(questionText, index);
  if (route.kind === 'local') {
    sendJson(res, 200, {
      is_local_asset: true,
      route: route.branch,
      asset: { ...route.model, html_url: route.model.htmlPath },
      matched_terms: route.matchedTerms,
      score: route.score,
      domain: null,
      allow_guizhou_style: false,
    }, { 'X-RAG-Route': route.branch, 'X-RAG-Model': route.model.id });
  } else {
    const domainInfo = route.domainInfo;
    sendJson(res, 200, {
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
      'X-RAG-Style': domainInfo?.themeId === 'guizhou-craft'
        ? 'guizhou-batik-silver'
        : domainInfo?.themeId === 'guizhou-warm'
          ? 'guizhou-warm'
          : 'academic-blue',
    });
  }
  return true;
}

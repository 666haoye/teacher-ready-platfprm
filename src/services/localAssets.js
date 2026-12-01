import { apiErrorMessage, requestJson } from './request.js';
import { apiPath } from './apiPath.js';

export class LocalAssetRouteError extends Error {
  constructor(message, code = 'RAG_ROUTE') {
    super(message);
    this.name = 'LocalAssetRouteError';
    this.code = code;
  }
}

export async function resolveLocalAsset(questionText, {
  signal,
  timeoutMs = 10000,
} = {}) {
  const text = String(questionText ?? '').trim();
  if (!text) throw new LocalAssetRouteError('缺少用于匹配本地模型的题目文字', 'RAG_INPUT');

  const request = await requestJson(apiPath('/api/rag/resolve'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question_text: text }),
    signal,
    timeoutMs,
  });
  if (!request.response.ok) {
    const detail = apiErrorMessage(request.payload);
    throw new LocalAssetRouteError(`本地模型路由失败（HTTP ${request.response.status}）${detail ? `：${detail}` : ''}`, 'RAG_HTTP');
  }
  if (request.jsonError || !request.payload || typeof request.payload.is_local_asset !== 'boolean') {
    throw new LocalAssetRouteError('本地模型路由返回格式无效', 'RAG_RESPONSE');
  }
  if (request.payload.is_local_asset) {
    const htmlUrl = request.payload.asset?.html_url;
    if (typeof htmlUrl !== 'string' || !/^\/experiments\/[a-z0-9_-]+\.html$/i.test(htmlUrl)) {
      throw new LocalAssetRouteError('本地模型 URL 无效', 'RAG_ASSET');
    }
  }
  return { ...request.payload, elapsedMs: request.elapsedMs };
}

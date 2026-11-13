// 共享 DeepSeek 场景生成客户端，保留模型名称、usage、原始响应和错误分类。

import { apiErrorMessage, requestJson } from './request.js';

export const DEFAULT_GENERATION_TIMEOUT_MS = 180000;

export class SceneGenerationError extends Error {
  constructor(message, code, result = {}) {
    super(message);
    this.name = 'SceneGenerationError';
    this.kind = 'DEEPSEEK';
    this.code = code;
    this.result = result;
  }
}

function responseResult(request, requestedModel) {
  const payload = request.payload;
  const content = payload?.choices?.[0]?.message?.content;
  return {
    raw: payload ?? request.rawText,
    rawText: request.rawText,
    httpStatus: request.response.status,
    retryAfter: request.response.headers.get('retry-after'),
    elapsedMs: request.elapsedMs,
    bytes: request.bytes,
    model: typeof payload?.model === 'string' ? payload.model : null,
    requestedModel,
    requestId: payload?.id ?? null,
    usage: payload?.usage ?? null,
    finishReason: payload?.choices?.[0]?.finish_reason ?? null,
    content: typeof content === 'string' ? content : null,
  };
}

export async function generateScene({
  messages,
  model = 'deepseek-flash',
  temperature = 0.2,
  maxTokens = 32768,
  signal,
  timeoutMs = DEFAULT_GENERATION_TIMEOUT_MS,
} = {}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new SceneGenerationError('缺少发送给 DeepSeek 的 messages', 'DEEPSEEK_INPUT', {});
  }

  let request;
  try {
    request = await requestJson('/api/deepseek/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        thinking: { type: 'disabled' },
        stream: false,
      }),
      signal,
      timeoutMs,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (error.name === 'TimeoutError') {
      throw new SceneGenerationError(
        `DeepSeek 请求超过 ${Math.round(timeoutMs / 1000)} 秒未返回`,
        'DEEPSEEK_TIMEOUT',
        {},
      );
    }
    throw new SceneGenerationError('无法连接 DeepSeek 代理，请确认本地服务已启动。', 'DEEPSEEK_NETWORK', {});
  }

  const result = responseResult(request, model);
  const status = request.response.status;

  if (status === 401) {
    throw new SceneGenerationError('DeepSeek 返回 401：密钥缺失或无效。', 'DEEPSEEK_AUTH', result);
  }
  if (!request.response.ok) {
    const detail = apiErrorMessage(request.payload);
    throw new SceneGenerationError(
      `DeepSeek 请求失败（HTTP ${status}）${detail ? `：${detail}` : ''}`,
      'DEEPSEEK_HTTP',
      result,
    );
  }
  if (request.jsonError) {
    throw new SceneGenerationError('DeepSeek 返回的不是 JSON。', 'DEEPSEEK_JSON', result);
  }
  if (result.finishReason === 'length') {
    const detail = result.content?.trim() ? '返回的场景内容不完整' : '未返回最终场景内容';
    throw new SceneGenerationError(
      `DeepSeek 输出达到长度限制，${detail}，请重试。`,
      'DEEPSEEK_LENGTH',
      result,
    );
  }
  if (!result.content || !result.content.trim()) {
    throw new SceneGenerationError('DeepSeek 未返回最终场景内容，请重试。', 'DEEPSEEK_EMPTY', result);
  }

  return result;
}

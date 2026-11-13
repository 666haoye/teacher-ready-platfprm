// 同源 API 请求的共享底层：统一处理超时、外部取消、原始响应与耗时。
// 浏览器只请求相对路径；密钥由 server/index.js 或 Vite dev proxy 注入。

export class RequestTimeoutError extends Error {
  constructor(timeoutMs) {
    super(`请求超过 ${Math.round(timeoutMs / 1000)} 秒未返回`);
    this.name = 'TimeoutError';
    this.code = 'REQUEST_TIMEOUT';
    this.timeoutMs = timeoutMs;
  }
}

export async function requestJson(url, {
  method = 'GET',
  headers,
  body,
  signal,
  timeoutMs = 0,
  cache = 'no-store',
} = {}) {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  let timer = null;
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  const startedAt = performance.now();
  try {
    const response = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
      cache,
    });
    const rawText = await response.text();
    let payload = null;
    let jsonError = null;
    try {
      payload = rawText ? JSON.parse(rawText) : null;
    } catch (error) {
      jsonError = error;
    }
    return {
      response,
      rawText,
      payload,
      jsonError,
      bytes: new TextEncoder().encode(rawText).length,
      elapsedMs: performance.now() - startedAt,
    };
  } catch (error) {
    if (timedOut) throw new RequestTimeoutError(timeoutMs);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function apiErrorMessage(payload) {
  if (payload && typeof payload === 'object') {
    const nested = payload.data && typeof payload.data === 'object' ? payload.data : null;
    const message = payload.error?.message ?? payload.message ?? payload.error ?? payload.msg ?? nested?.error;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 500);
  }
  return '';
}

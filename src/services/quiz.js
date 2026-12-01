// 前端 AI 出题请求客户端：调用后端 POST /api/quiz/generate
// 统一复用 request.js 的超时、AbortSignal 取消与错误信息提取。

import { apiErrorMessage, requestJson } from './request.js';
import { apiPath } from './apiPath.js';

export const DEFAULT_QUIZ_TIMEOUT_MS = 135_000;

export class QuizServiceError extends Error {
  constructor(message, { code = 'QUIZ_ERROR', status = 0, retryAfter = null } = {}) {
    super(message);
    this.name = 'QuizServiceError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function requestGenerateQuiz(payload, { signal, timeoutMs = DEFAULT_QUIZ_TIMEOUT_MS } = {}) {
  let req;
  try {
    req = await requestJson(apiPath('/api/quiz/generate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
      timeoutMs,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (error.name === 'TimeoutError') {
      throw new QuizServiceError(
        `出题请求超过 ${Math.round(timeoutMs / 1000)} 秒未返回，请减少单次题量或稍后重试。`,
        { code: 'QUIZ_TIMEOUT' },
      );
    }
    throw new QuizServiceError('无法连接到出题服务，请确认本地服务已正常启动。', {
      code: 'QUIZ_NETWORK',
    });
  }

  const status = req.response.status;
  if (!req.response.ok) {
    const detail = apiErrorMessage(req.payload);
    if (status === 401) {
      throw new QuizServiceError(detail || '大模型 API 密钥缺失或无效，请检查服务端环境变量配置。', {
        code: 'QUIZ_AUTH',
        status,
      });
    }
    if (status === 504) {
      throw new QuizServiceError(detail || '出题耗时超过服务器单次等待上限（HTTP 504），建议适当减少单次计算/实验大题数量后重试。', {
        code: 'QUIZ_TIMEOUT',
        status,
      });
    }
    throw new QuizServiceError(detail || `出题失败（HTTP ${status}）`, {
      code: req.payload?.code || 'QUIZ_HTTP',
      status,
      retryAfter: req.payload?.retryAfter ?? req.response.headers.get('retry-after'),
    });
  }

  if (req.jsonError || !req.payload?.quiz) {
    throw new QuizServiceError('服务返回的数据格式异常，请重试。', {
      code: 'QUIZ_INVALID_RESPONSE',
      status,
    });
  }

  return req.payload;
}

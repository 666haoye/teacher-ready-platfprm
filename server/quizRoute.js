// AI 出题 HTTP 路由：POST /api/quiz/generate
// 统一由 server/index.js（生产）与 vite.config.js（本地开发）挂载。

import { readJsonBody } from './aiProxy.js';
import { GatewayError } from './aiGateway.js';
import { generateQuiz } from './quizGenerator.js';

function sendJson(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

export async function handleQuizRoute(req, res, { env = process.env } = {}) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/api/quiz/generate') return false;

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method not allowed' });
    return true;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: '请求体不是有效的 JSON' });
    return true;
  }

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', onClose);

  try {
    const result = await generateQuiz(body, { env, signal: controller.signal });
    sendJson(res, 200, result);
  } catch (error) {
    if (error?.name === 'AbortError' || res.destroyed) return true;
    if (error instanceof GatewayError) {
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      sendJson(res, status, {
        error: error.message,
        code: error.code,
        retryAfter: error.retryAfter ?? null,
      });
      return true;
    }
    // normalizeQuizRequest 抛出的入参校验错误返回 400
    sendJson(res, 400, { error: String(error?.message || error), code: 'QUIZ_INVALID_INPUT' });
  } finally {
    res.off('close', onClose);
  }
  return true;
}

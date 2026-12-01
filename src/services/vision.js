// 共享识图客户端：只调用同源 /api/qwen/chat/completions，密钥永远不进入浏览器。
// 返回真实上游响应与耗时；错误对象携带同一份 result，便于页面保留原始响应。

import { apiErrorMessage, requestJson } from './request.js';
import { apiPath } from './apiPath.js';

export const DEFAULT_VISION_TIMEOUT_MS = 120000;

export class VisionError extends Error {
  constructor(message, code, result = {}) {
    super(message);
    this.name = 'VisionError';
    this.kind = 'VISION';
    this.code = code;
    this.result = result;
  }
}

function responseResult(request) {
  const payload = request.payload;
  return {
    raw: payload ?? request.rawText,
    rawText: request.rawText,
    httpStatus: request.response.status,
    elapsedMs: request.elapsedMs,
    bytes: request.bytes,
    runId: payload && typeof payload === 'object'
      ? (payload.id ?? payload.run_id ?? payload.runId ?? payload.data?.run_id ?? null)
      : null,
  };
}

export async function recognizePaper(imageDataUrl, {
  signal,
  timeoutMs = DEFAULT_VISION_TIMEOUT_MS,
} = {}) {
  if (typeof imageDataUrl !== 'string' || !imageDataUrl) {
    throw new VisionError('没有可识别的图片数据', 'VISION_INPUT', {});
  }

  let request;
  try {
    request = await requestJson(apiPath('/api/qwen/chat/completions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: imageDataUrl } },
            { type: 'text', text: '请忠实识别图片中的物理题，完整转录题干、选项、数字和符号，并简要描述图中与题意有关的标注和关系。无法辨认的内容标明无法辨认，不解题，不补充题目没有的信息。只输出识别内容。' },
          ],
        }],
        stream: false,
        enable_thinking: false,
      }),
      signal,
      timeoutMs,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (error.name === 'TimeoutError') {
      throw new VisionError(`识图请求超过 ${Math.round(timeoutMs / 1000)} 秒未返回`, 'VISION_TIMEOUT', {});
    }
    throw new VisionError('无法连接识图服务，请确认本地服务已启动。', 'VISION_NETWORK', {});
  }

  const result = responseResult(request);
  const status = request.response.status;

  if (status === 401) {
    throw new VisionError('Qwen 识图服务密钥缺失或无效（HTTP 401）。', 'VISION_TOKEN', result);
  }
  if (!request.response.ok) {
    const detail = apiErrorMessage(request.payload);
    throw new VisionError(
      `识图接口失败（HTTP ${status}）${detail ? `：${detail}` : ''}`,
      'VISION_HTTP',
      result,
    );
  }
  if (request.jsonError) {
    throw new VisionError('识图接口返回的不是 JSON。', 'VISION_JSON', result);
  }

  const questionText = request.payload?.choices?.[0]?.message?.content;
  if (typeof questionText !== 'string' || !questionText.trim()) {
    throw new VisionError('识图返回中没有 question_text（题目文字）。', 'VISION_EMPTY', result);
  }

  return {
    ...result,
    questionText: questionText.trim(),
    recognizedAt: new Date().toISOString(),
  };
}

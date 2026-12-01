// 统一百炼千问 AI 网关（Node.js 24 原生 fetch，密钥仅从环境变量读取，绝不打印密钥值）
// - 节点 1（视觉识图）: qwen3.8-flash | enable_thinking: false (拒收时自动退回 reasoning_effort: "none") | stream: false
// - 节点 2（物理内核与 3D 规划）: 基础/精修 qwen3.8-flash (low/high)；旗舰 qwen4-max (high) | stream: true
// - 节点 3（HTML 代码合成与自愈）: qwen3.8-flash | 有蓝图直出 enable_thinking: false；精修/降级 reasoning_effort: "low" | stream: true
//   独占单棒完整预算，瞬时故障或流停滞可自动重试一次（重试强制关闭思考确保极速产出）。

const DEFAULT_QWEN_BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1';

const DEFAULT_TIMEOUTS = {
  vision: 60_000,
  planner: 100_000,
  coder: 180_000,
  coderFallback: 150_000,
};
const JOB_STREAM_IDLE_MS = 30_000;
const JOB_RESULT_RESERVE_MS = 5_000;

function resolveStreamIdleMs(env, deadlineAt, explicit) {
  if (explicit != null) return explicit;
  if (!deadlineAt) return 0;
  const configured = Number(env.JOB_STREAM_IDLE_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : JOB_STREAM_IDLE_MS;
}

export class GatewayError extends Error {
  constructor(message, {
    code = 'GATEWAY_ERROR',
    status = 0,
    provider = 'unknown',
    model = '',
    retryable = false,
    retryAfter = null,
    detail = '',
  } = {}) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.status = status;
    this.provider = provider;
    this.model = model;
    this.retryable = retryable;
    this.retryAfter = retryAfter;
    this.detail = detail;
  }
}

export function resolveProviderConfig(env = process.env) {
  const qwenKey = env.QWEN_API_KEY || env.DASHSCOPE_API_KEY || '';
  const qwenBase = (env.QWEN_BASE_URL || DEFAULT_QWEN_BASE).replace(/\/+$/, '');
  const flashModel = env.QWEN_MODEL_ID || 'qwen3.8-flash';

  const plannerEffort = ['low', 'high', 'xhigh'].includes(env.QWEN_PLANNER_REASONING_EFFORT)
    ? env.QWEN_PLANNER_REASONING_EFFORT
    : 'low';

  return {
    qwen: {
      key: qwenKey,
      base: qwenBase,
      visionModel: env.QWEN_VISION_MODEL_ID || flashModel,
      plannerModel: env.QWEN_PLANNER_MODEL_ID || flashModel,
      premiumPlannerModel: env.QWEN_PREMIUM_PLANNER_MODEL_ID || 'qwen4-max',
      plannerEffort,
      coderModel: env.QWEN_CODER_MODEL_ID || env.CODER_FALLBACK_MODEL_ID || flashModel,
      fallbackCoderModel: env.CODER_FALLBACK_MODEL_ID || flashModel,
    },
  };
}

function createTimedSignal(timeoutMs, externalSignal, streamIdleMs) {
  const controller = new AbortController();
  let timedOut = false;
  let streamStalled = false;
  let idleTimer;
  const onAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = timeoutMs > 0
    ? setTimeout(() => {
      timedOut = true;
      controller.abort(new Error(`上游请求超过 ${Math.round(timeoutMs / 1000)} 秒未返回`));
    }, timeoutMs)
    : null;

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    isStreamStalled: () => streamStalled,
    markStreamProgress() {
      if (!(streamIdleMs > 0) || controller.signal.aborted) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        streamStalled = true;
        controller.abort(new Error('上游流式响应长时间无输出'));
      }, streamIdleMs);
    },
    cleanup: () => {
      if (timer) clearTimeout(timer);
      clearTimeout(idleTimer);
      if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
    },
  };
}

function extractErrorDetail(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    const msg = parsed?.error?.message || parsed?.message || parsed?.error || '';
    return String(msg || rawText).slice(0, 400);
  } catch {
    return String(rawText || '').slice(0, 400);
  }
}

function isRetryableStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

async function consumeChatStream(response, { onReasoningDelta, onContentDelta } = {}) {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    const json = JSON.parse(text);
    const choice = json?.choices?.[0];
    return {
      content: String(choice?.message?.content ?? ''),
      reasoning: String(choice?.message?.reasoning_content ?? ''),
      model: json?.model ?? null,
      id: json?.id ?? null,
      usage: json?.usage ?? null,
      finishReason: choice?.finish_reason ?? null,
    };
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  let model = null;
  let id = null;
  let usage = null;
  let finishReason = null;

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(':')) return;
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.id && !id) id = chunk.id;
    if (chunk.model && !model) model = chunk.model;
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || choice.message || {};
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      reasoning += delta.reasoning_content;
      onReasoningDelta?.(delta.reasoning_content, reasoning.length);
    }
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      onContentDelta?.(delta.content, content.length);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex;
    while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      processLine(line);
    }
  }
  if (buffer.trim()) processLine(buffer);

  return { content, reasoning, model, id, usage, finishReason };
}

async function callOpenAiCompatible({
  provider,
  baseUrl,
  apiKey,
  payload,
  timeoutMs,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta,
}) {
  if (!apiKey) {
    throw new GatewayError(`缺少 ${provider} API 密钥`, {
      code: 'MISSING_API_KEY',
      status: 401,
      provider,
      model: payload.model,
      retryable: false,
    });
  }

  const startedAt = performance.now();
  const timed = createTimedSignal(timeoutMs, signal, streamIdleMs);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: timed.signal,
    });

    if (!response.ok) {
      const rawError = await response.text().catch(() => '');
      const detail = extractErrorDetail(rawError);
      throw new GatewayError(
        `${provider}(${payload.model}) 返回 HTTP ${response.status}${detail ? `：${detail}` : ''}`,
        {
          code: response.status === 401 ? 'AUTH_ERROR' : response.status === 429 ? 'RATE_LIMIT' : 'UPSTREAM_HTTP',
          status: response.status,
          provider,
          model: payload.model,
          retryable: isRetryableStatus(response.status),
          retryAfter: response.headers.get('retry-after'),
          detail,
        },
      );
    }

    const contentType = response.headers.get('content-type') || '';
    if (payload.stream && contentType.includes('text/event-stream')) {
      timed.markStreamProgress();
      const streamed = await consumeChatStream(response, {
        onReasoningDelta(delta, length) {
          timed.markStreamProgress();
          onReasoningDelta?.(delta, length);
        },
        onContentDelta(delta, length) {
          timed.markStreamProgress();
          onContentDelta?.(delta, length);
        },
      });
      return {
        ...streamed,
        model: streamed.model || payload.model,
        requestedModel: payload.model,
        provider,
        httpStatus: response.status,
        elapsedMs: Math.round(performance.now() - startedAt),
      };
    }

    const rawText = await response.text();
    let json;
    try {
      json = JSON.parse(rawText);
    } catch {
      throw new GatewayError(`${provider}(${payload.model}) 返回了非 JSON 响应`, {
        code: 'INVALID_JSON',
        status: response.status,
        provider,
        model: payload.model,
        retryable: true,
        detail: rawText.slice(0, 300),
      });
    }

    const choice = json?.choices?.[0];
    const content = typeof choice?.message?.content === 'string' ? choice.message.content : '';
    const reasoning = typeof choice?.message?.reasoning_content === 'string' ? choice.message.reasoning_content : '';
    if (reasoning) onReasoningDelta?.(reasoning, reasoning.length);
    if (content) onContentDelta?.(content, content.length);
    return {
      content,
      reasoning,
      model: json?.model || payload.model,
      requestedModel: payload.model,
      provider,
      id: json?.id ?? null,
      usage: json?.usage ?? null,
      finishReason: choice?.finish_reason ?? null,
      httpStatus: response.status,
      elapsedMs: Math.round(performance.now() - startedAt),
      raw: json,
    };
  } catch (error) {
    if (error instanceof GatewayError) throw error;
    if (signal?.aborted) {
      const abortErr = new Error('请求已取消');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (timed.isStreamStalled()) {
      throw new GatewayError(`${provider}(${payload.model}) 流式输出超过 ${Math.round(streamIdleMs / 1000)} 秒无进展`, {
        code: 'UPSTREAM_STREAM_STALLED',
        status: 504,
        provider,
        model: payload.model,
        retryable: true,
      });
    }
    if (timed.isTimedOut()) {
      throw new GatewayError(`${provider}(${payload.model}) 请求超时（>${Math.round(timeoutMs / 1000)}s）`, {
        code: 'UPSTREAM_TIMEOUT',
        status: 504,
        provider,
        model: payload.model,
        retryable: true,
      });
    }
    throw new GatewayError(`${provider}(${payload.model}) 网络请求异常：${error.message}`, {
      code: 'NETWORK_ERROR',
      status: 502,
      provider,
      model: payload.model,
      retryable: true,
      detail: error.message,
    });
  } finally {
    timed.cleanup();
  }
}

/**
 * 节点 1：视觉识图（qwen3.8-flash）
 * 主参数 enable_thinking: false；若上游拒收该参数则自动回退 reasoning_effort: "none"。
 */
export async function callVisionModel({
  messages,
  env = process.env,
  timeoutMs = DEFAULT_TIMEOUTS.vision,
  signal,
}) {
  const cfg = resolveProviderConfig(env).qwen;
  const primaryPayload = {
    model: cfg.visionModel,
    messages,
    stream: false,
    enable_thinking: false,
  };
  try {
    return await callOpenAiCompatible({
      provider: 'qwen-vision',
      baseUrl: cfg.base,
      apiKey: cfg.key,
      payload: primaryPayload,
      timeoutMs,
      signal,
    });
  } catch (error) {
    const rejectedEnableThinking = error instanceof GatewayError
      && (error.status === 400 || error.status === 422)
      && /enable_thinking/i.test(`${error.detail} ${error.message}`);
    if (!rejectedEnableThinking) throw error;
    console.warn('[ai-gateway][vision] 上游拒收 enable_thinking，自动回退 reasoning_effort: "none"');
    return callOpenAiCompatible({
      provider: 'qwen-vision',
      baseUrl: cfg.base,
      apiKey: cfg.key,
      payload: {
        model: cfg.visionModel,
        messages,
        stream: false,
        reasoning_effort: 'none',
      },
      timeoutMs,
      signal,
    });
  }
}

/**
 * 节点 2：物理内核与 3D 结构规划（统一走百炼千问）
 * - 基础档 / 精修档：qwen3.8-flash（reasoning_effort: "low" / "high", stream: true）
 * - 旗舰深度档（很不满意）：qwen4-max（reasoning_effort: "high", stream: true）
 */
export async function callPlannerModel({
  messages,
  env = process.env,
  provider = 'qwen',
  reasoningEffort,
  timeoutMs = DEFAULT_TIMEOUTS.planner,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta,
}) {
  const idleMs = streamIdleMs ?? 0;
  const cfg = resolveProviderConfig(env).qwen;
  const isPremium = provider === 'qwen-premium';
  const model = isPremium ? cfg.premiumPlannerModel : cfg.plannerModel;
  const effort = ['low', 'high', 'xhigh'].includes(reasoningEffort) ? reasoningEffort : cfg.plannerEffort;
  const maxTokens = Number(env.QWEN_PLANNER_MAX_TOKENS) || 16384;
  return callOpenAiCompatible({
    provider: isPremium ? 'qwen-planner-premium' : 'qwen-planner',
    baseUrl: cfg.base,
    apiKey: cfg.key,
    payload: {
      model,
      messages,
      reasoning_effort: effort,
      temperature: 0.15,
      max_tokens: maxTokens,
      stream: true,
    },
    timeoutMs,
    streamIdleMs: idleMs,
    signal,
    onReasoningDelta,
    onContentDelta,
  });
}

/**
 * 节点 3：HTML 代码合成与自愈修复（统一使用百炼 qwen3.8-flash）
 * - 正常有蓝图 / 断点续跑 / 重试：enable_thinking: false（拒收时自动回退 reasoning_effort: "none"），极速输出完整 HTML
 * - 精修 / 规划降级：reasoning_effort: "low"，兼顾物理修正与单棒速度
 * - 独占单棒完整预算，瞬时故障或流停滞可自动重试 1 次
 */
export async function callCoderModel({
  messages,
  env = process.env,
  highEffort = false,
  timeoutMs = DEFAULT_TIMEOUTS.coder,
  deadlineAt,
  preferFallback = false,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta,
  onFallback,
}) {
  const qwen = resolveProviderConfig(env).qwen;
  if (!qwen.key) {
    throw new GatewayError('未配置 QWEN_API_KEY', {
      code: 'MISSING_API_KEY',
      status: 401,
      provider: 'qwen-coder',
      model: qwen.coderModel,
    });
  }

  const idleMs = resolveStreamIdleMs(env, deadlineAt, streamIdleMs);
  const resultDeadline = deadlineAt ? deadlineAt - JOB_RESULT_RESERVE_MS : Infinity;
  const maxTokens = Number(env.QWEN_CODER_MAX_TOKENS) || 32768;

  const invokeQwenCoder = async ({ attemptTimeoutMs, disableThinking }) => {
    const basePayload = {
      model: qwen.coderModel,
      messages,
      temperature: 0.2,
      max_tokens: maxTokens,
      stream: true,
    };
    const primaryPayload = disableThinking
      ? { ...basePayload, enable_thinking: false }
      : { ...basePayload, reasoning_effort: 'low' };

    try {
      return await callOpenAiCompatible({
        provider: 'qwen-coder',
        baseUrl: qwen.base,
        apiKey: qwen.key,
        payload: primaryPayload,
        timeoutMs: attemptTimeoutMs,
        streamIdleMs: idleMs,
        signal,
        onReasoningDelta,
        onContentDelta,
      });
    } catch (error) {
      const rejectedEnableThinking = disableThinking
        && error instanceof GatewayError
        && (error.status === 400 || error.status === 422)
        && /enable_thinking/i.test(`${error.detail} ${error.message}`);
      if (!rejectedEnableThinking) throw error;
      console.warn('[ai-gateway][coder] 上游拒收 enable_thinking，自动回退 reasoning_effort: "none"');
      return callOpenAiCompatible({
        provider: 'qwen-coder',
        baseUrl: qwen.base,
        apiKey: qwen.key,
        payload: { ...basePayload, reasoning_effort: 'none' },
        timeoutMs: attemptTimeoutMs,
        streamIdleMs: idleMs,
        signal,
        onReasoningDelta,
        onContentDelta,
      });
    }
  };

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    signal?.throwIfAborted();
    const remaining = resultDeadline - Date.now();
    if (remaining <= 0) {
      lastError ??= new GatewayError('演示任务已到达代码生成时限', {
        code: 'CODER_DEADLINE',
        status: 504,
        provider: 'qwen-coder',
        model: qwen.coderModel,
      });
      break;
    }

    const disableThinking = !highEffort || preferFallback || attempt > 1;
    const attemptTimeoutMs = deadlineAt && !(timeoutMs > 0)
      ? remaining
      : Math.min(timeoutMs > 0 ? timeoutMs : remaining, remaining);

    try {
      const result = await invokeQwenCoder({ attemptTimeoutMs, disableThinking });
      if (!result.content || !result.content.trim()) {
        throw new GatewayError(
          `qwen-coder(${qwen.coderModel}) 返回空内容（finish_reason=${result.finishReason || 'unknown'}，reasoningLen=${result.reasoning?.length || 0}）`,
          {
            code: result.finishReason === 'length' ? 'OUTPUT_TRUNCATED' : 'EMPTY_CONTENT',
            status: 502,
            provider: 'qwen-coder',
            model: qwen.coderModel,
            retryable: true,
          },
        );
      }
      return {
        ...result,
        fallbackUsed: attempt > 1 || preferFallback,
        fallbackReason: attempt > 1
          ? (lastError?.message || '首轮流停滞，已自动切换极速直出模式重试')
          : preferFallback
            ? '断点续跑：已切换极速直出模式'
            : null,
      };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      lastError = error;
      const canRetry = attempt === 1
        && error instanceof GatewayError
        && error.retryable
        && (resultDeadline - Date.now()) > Math.max(idleMs, 15_000);
      if (!canRetry) break;
      console.warn(`[ai-gateway][coder] ${qwen.coderModel} 第 1 次调用失败（${error.code}），切换极速直出模式重试 1 次`);
      onFallback?.({
        fromModel: qwen.coderModel,
        toModel: qwen.coderModel,
        reason: error.message,
      });
    }
  }

  throw lastError;
}

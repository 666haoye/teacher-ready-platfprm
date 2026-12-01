// 统一多模型 AI 网关（独立服务器版：DeepSeek 主模型 + 百炼千问视觉/旗舰规划/跨厂商极速兜底）
// - 节点 1（视觉识图）: qwen3.8-flash | enable_thinking: false (拒收时自动退回 reasoning_effort: "none") | stream: false
// - 节点 2（物理内核与 3D 规划）: 基础/精修 deepseek-flash (low/high)；旗舰 qwen4-max (high) | stream: true
// - 节点 3（HTML 代码合成、自愈与 AI 出题）: deepseek-flash | thinking: { type: "enabled" }, reasoning_effort: "low"/"high" | stream: true
//   瞬时故障可重试 1 次；DeepSeek 故障或流停滞时自动跨厂商兜底至百炼 qwen3.8-flash（极速直出）。

const DEFAULT_QWEN_BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_DEEPSEEK_BASE = 'https://api.deepseek.com';

const DEFAULT_TIMEOUTS = {
  vision: 60_000,
  planner: 100_000,
  coder: 180_000,
  coderFallback: 150_000,
};
const JOB_STREAM_IDLE_MS = 30_000;
const JOB_FALLBACK_RESERVE_MS = 35_000;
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
  const deepseekKey = env.DEEPSEEK_API_KEY || '';
  const deepseekBase = (env.DEEPSEEK_BASE_URL || DEFAULT_DEEPSEEK_BASE).replace(/\/+$/, '');
  const flashModel = env.QWEN_MODEL_ID || 'qwen3.8-flash';

  const plannerEffort = ['low', 'high', 'xhigh'].includes(env.QWEN_PLANNER_REASONING_EFFORT)
    ? env.QWEN_PLANNER_REASONING_EFFORT
    : 'high';
  const coderEffort = ['low', 'high'].includes(env.DEEPSEEK_REASONING_EFFORT)
    ? env.DEEPSEEK_REASONING_EFFORT
    : 'low';

  return {
    qwen: {
      key: qwenKey,
      base: qwenBase,
      visionModel: env.QWEN_VISION_MODEL_ID || flashModel,
      plannerModel: env.QWEN_PLANNER_MODEL_ID || flashModel,
      premiumPlannerModel: env.QWEN_PREMIUM_PLANNER_MODEL_ID || 'qwen4-max',
      plannerEffort,
      fallbackCoderModel: env.CODER_FALLBACK_MODEL_ID || flashModel,
    },
    deepseek: {
      key: deepseekKey,
      base: deepseekBase,
      coderModel: env.DEEPSEEK_MODEL_ID || 'deepseek-flash',
      coderEffort,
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
 * 节点 2：物理内核与 3D 结构规划
 * - 基础档 / 精修档：provider = 'deepseek'（deepseek-flash, reasoning_effort: "low"/"high", stream: true）
 * - 旗舰深度档（很不满意）：provider = 'qwen-premium'（qwen4-max, reasoning_effort: "high", stream: true）
 */
export async function callPlannerModel({
  messages,
  env = process.env,
  provider = 'deepseek',
  reasoningEffort,
  timeoutMs = DEFAULT_TIMEOUTS.planner,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta,
}) {
  const idleMs = streamIdleMs ?? 0;
  const allCfg = resolveProviderConfig(env);
  if (provider === 'deepseek') {
    const ds = allCfg.deepseek;
    const effort = ['low', 'high'].includes(reasoningEffort) ? reasoningEffort : 'high';
    const maxTokens = Number(env.DEEPSEEK_PLANNER_MAX_TOKENS) || 16384;
    return callOpenAiCompatible({
      provider: 'deepseek-planner',
      baseUrl: ds.base,
      apiKey: ds.key,
      payload: {
        model: ds.coderModel,
        messages,
        thinking: { type: 'enabled' },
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

  const cfg = allCfg.qwen;
  const isPremium = provider === 'qwen-premium';
  const model = isPremium ? cfg.premiumPlannerModel : cfg.plannerModel;
  const effort = ['low', 'high', 'xhigh'].includes(reasoningEffort) ? reasoningEffort : cfg.plannerEffort;
  const maxTokens = Number(env.QWEN_PLANNER_MAX_TOKENS) || 32768;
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
 * 节点 3：HTML 代码合成、自愈修复与 AI 出题（主模型 deepseek-flash + 百炼 qwen3.8-flash 极速跨厂商兜底）
 * - 正常有蓝图：thinking: { type: "enabled" }, reasoning_effort: "low"
 * - 规划降级 / 精修：reasoning_effort: "high"
 * - DeepSeek 不可用或流停滞时自动切至百炼 qwen3.8-flash（enable_thinking: false 极速直出）
 */
export async function callCoderModel({
  messages,
  env = process.env,
  highEffort = false,
  timeoutMs = DEFAULT_TIMEOUTS.coder,
  fallbackTimeoutMs = DEFAULT_TIMEOUTS.coderFallback,
  deadlineAt,
  stepBudgetMs = 0,
  preferFallback = false,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta,
  onFallback,
}) {
  const config = resolveProviderConfig(env);
  const ds = config.deepseek;
  const qwen = config.qwen;
  const effort = highEffort ? 'high' : ds.coderEffort;
  const idleMs = resolveStreamIdleMs(env, deadlineAt, streamIdleMs);
  // 独立服务器/分阶段接力模式：为千问极速直出兜底仅预留最多 35s（30%），把 70%+ 完整预算留给 DeepSeek 主模型
  const reserveMs = stepBudgetMs > 0
    ? Math.min(JOB_FALLBACK_RESERVE_MS, Math.floor(stepBudgetMs * 0.30))
    : JOB_FALLBACK_RESERVE_MS;
  const resultDeadline = deadlineAt ? deadlineAt - JOB_RESULT_RESERVE_MS : Infinity;
  const primaryDeadline = resultDeadline - (qwen.key && !preferFallback ? reserveMs : 0);

  const dsMaxTokens = Number(env.DEEPSEEK_MAX_TOKENS) || 32768;
  const attemptDeepSeek = (attemptTimeoutMs) => callOpenAiCompatible({
    provider: 'deepseek-coder',
    baseUrl: ds.base,
    apiKey: ds.key,
    payload: {
      model: ds.coderModel,
      messages,
      temperature: 0.2,
      max_tokens: dsMaxTokens,
      thinking: { type: 'enabled' },
      reasoning_effort: effort,
      stream: true,
    },
    timeoutMs: attemptTimeoutMs,
    streamIdleMs: idleMs,
    signal,
    onReasoningDelta,
    onContentDelta,
  });

  let lastError = null;
  if (preferFallback) {
    lastError = new GatewayError('接力续跑：跳过主模型，直接使用备用模型', {
      code: 'STEP_RESUME_FALLBACK',
      status: 503,
      provider: 'deepseek-coder',
      model: ds.coderModel,
      retryable: true,
    });
  } else if (ds.key) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      signal?.throwIfAborted();
      const remaining = primaryDeadline - Date.now();
      if (remaining <= 0) {
        lastError ??= new GatewayError('演示任务剩余时间不足，无法启动 DeepSeek 代码生成', {
          code: 'CODER_DEADLINE',
          status: 504,
          retryable: true,
        });
        break;
      }
      try {
        const result = await attemptDeepSeek(deadlineAt && !(timeoutMs > 0) ? remaining : Math.min(timeoutMs, remaining));
        if (!result.content || !result.content.trim()) {
          throw new GatewayError(
            `deepseek-coder(${ds.coderModel}) 返回空内容（finish_reason=${result.finishReason || 'unknown'}，reasoningLen=${result.reasoning?.length || 0}）`,
            {
              code: result.finishReason === 'length' ? 'OUTPUT_TRUNCATED' : 'EMPTY_CONTENT',
              status: 502,
              provider: 'deepseek-coder',
              model: ds.coderModel,
              retryable: true,
            },
          );
        }
        return { ...result, fallbackUsed: false, fallbackReason: null };
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        lastError = error;
        const canRetry = attempt === 1 && error instanceof GatewayError && error.retryable
          && (!qwen.key || error.code !== 'UPSTREAM_STREAM_STALLED')
          && primaryDeadline - Date.now() > idleMs;
        if (!canRetry) break;
        console.warn(`[ai-gateway][coder] DeepSeek 第 1 次调用失败（${error.code}），准备重试 1 次`);
      }
    }
  } else {
    lastError = new GatewayError('未配置 DEEPSEEK_API_KEY', {
      code: 'MISSING_API_KEY',
      status: 401,
      provider: 'deepseek-coder',
      model: ds.coderModel,
    });
  }

  const shouldFallback = Boolean(qwen.key) && (
    !ds.key
    || !(lastError instanceof GatewayError)
    || lastError.retryable
    || lastError.status === 401
    || lastError.status === 402
    || lastError.status === 404
  );

  if (!shouldFallback) throw lastError;

  signal?.throwIfAborted();
  const fallbackRemaining = resultDeadline - Date.now();
  if (fallbackRemaining <= 0) {
    throw new GatewayError('演示任务已到达代码生成时限', {
      code: 'CODER_DEADLINE',
      status: 504,
    });
  }
  const fallbackReason = lastError?.message || 'DeepSeek 不可用';
  console.warn(`[ai-gateway][coder] DeepSeek 故障（${fallbackReason}），已自动跨厂商兜底至百炼 ${qwen.fallbackCoderModel}`);
  onFallback?.({
    fromModel: ds.coderModel,
    toModel: qwen.fallbackCoderModel,
    reason: fallbackReason,
  });

  const qwenTimeout = deadlineAt && !(fallbackTimeoutMs > 0)
    ? fallbackRemaining
    : Math.min(fallbackTimeoutMs, fallbackRemaining);
  const baseFallbackPayload = {
    model: qwen.fallbackCoderModel,
    messages,
    temperature: 0.2,
    max_tokens: 32768,
    stream: true,
  };

  let fallbackResult;
  try {
    fallbackResult = await callOpenAiCompatible({
      provider: 'qwen-coder-fallback',
      baseUrl: qwen.base,
      apiKey: qwen.key,
      payload: { ...baseFallbackPayload, enable_thinking: false },
      timeoutMs: qwenTimeout,
      streamIdleMs: idleMs,
      signal,
      onReasoningDelta,
      onContentDelta,
    });
  } catch (error) {
    const rejectedEnableThinking = error instanceof GatewayError
      && (error.status === 400 || error.status === 422)
      && /enable_thinking/i.test(`${error.detail} ${error.message}`);
    if (!rejectedEnableThinking) throw error;
    console.warn('[ai-gateway][coder-fallback] 上游拒收 enable_thinking，自动回退 reasoning_effort: "none"');
    fallbackResult = await callOpenAiCompatible({
      provider: 'qwen-coder-fallback',
      baseUrl: qwen.base,
      apiKey: qwen.key,
      payload: { ...baseFallbackPayload, reasoning_effort: 'none' },
      timeoutMs: qwenTimeout,
      streamIdleMs: idleMs,
      signal,
      onReasoningDelta,
      onContentDelta,
    });
  }

  return {
    ...fallbackResult,
    fallbackUsed: true,
    fallbackReason,
  };
}

import { Readable } from 'node:stream';

const providers = {
  '/api/qwen': {
    keys: ['QWEN_API_KEY', 'DASHSCOPE_API_KEY'],
    base: 'QWEN_BASE_URL',
    models: ['QWEN_VISION_MODEL_ID', 'QWEN_MODEL_ID'],
    defaultBase: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    supportsThinkingFallback: true,
  },
};

const DEFAULT_PROXY_TIMEOUT_MS = 180_000;

export async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid body');
  return body;
}

function firstEnv(env, names, fallback = '') {
  for (const name of names) {
    if (env[name]) return env[name];
  }
  return fallback;
}

export async function handleAiProxy(req, res, env = process.env, requestBody = null) {
  const url = new URL(req.url, 'http://localhost');
  const provider = providers[url.pathname.replace(/\/chat\/completions$/, '')];
  if (!provider || !url.pathname.endsWith('/chat/completions')) return false;
  const send = (status, message) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: message }));
  };
  if (req.method !== 'POST') { send(405, 'method not allowed'); return true; }
  const token = firstEnv(env, provider.keys);
  if (!token) { send(401, `missing token: ${provider.keys[0]}`); return true; }

  let body = requestBody;
  if (!body) {
    try {
      body = await readJsonBody(req);
    } catch {
      send(400, 'invalid JSON request');
      return true;
    }
  }

  const outbound = { ...body, model: firstEnv(env, provider.models, provider.defaultModel) };
  const base = (env[provider.base] || provider.defaultBase).replace(/\/+$/, '');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, DEFAULT_PROXY_TIMEOUT_MS);
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  if (res.destroyed) { clearTimeout(timer); return true; }
  res.once('close', onClose);

  const forward = (payload) => fetch(`${base}/chat/completions${url.search}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: controller.signal,
  });

  try {
    let upstream = await forward(outbound);

    // 节点 1（qwen3.8-flash）兼容兜底：若上游拒收 enable_thinking，自动退回语义严格等价的 reasoning_effort: "none"
    if (
      provider.supportsThinkingFallback
      && (upstream.status === 400 || upstream.status === 422)
      && Object.hasOwn(outbound, 'enable_thinking')
    ) {
      const errText = await upstream.text().catch(() => '');
      if (/enable_thinking/i.test(errText)) {
        const fallbackBody = { ...outbound, reasoning_effort: outbound.enable_thinking === false ? 'none' : 'low' };
        delete fallbackBody.enable_thinking;
        console.warn('[ai-proxy][qwen] 上游拒收 enable_thinking，已自动回退 reasoning_effort');
        upstream = await forward(fallbackBody);
      } else {
        if (!res.destroyed) {
          res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8' });
          res.end(errText);
        }
        return true;
      }
    }

    if (res.destroyed) return true;
    const headers = {};
    for (const key of ['content-type', 'retry-after']) {
      const value = upstream.headers.get(key);
      if (value) headers[key] = value;
    }

    if (outbound.stream && upstream.ok && upstream.body && (headers['content-type'] || '').includes('text/event-stream')) {
      res.writeHead(upstream.status, {
        ...headers,
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      const nodeStream = Readable.fromWeb(upstream.body);
      await new Promise((resolve, reject) => {
        nodeStream.on('error', reject);
        res.on('close', resolve);
        nodeStream.on('end', resolve);
        nodeStream.pipe(res);
      });
      return true;
    }

    const data = Buffer.from(await upstream.arrayBuffer());
    if (!res.destroyed) {
      res.writeHead(upstream.status, headers);
      res.end(data);
    }
  } catch (error) {
    if (timedOut && !res.destroyed) {
      send(504, `upstream timeout after ${Math.round(DEFAULT_PROXY_TIMEOUT_MS / 1000)}s`);
      return true;
    }
    if (!controller.signal.aborted && !res.destroyed) throw error;
  } finally {
    clearTimeout(timer);
    res.off('close', onClose);
  }
  return true;
}

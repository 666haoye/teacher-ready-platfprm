const providers = {
  '/api/qwen': {
    key: 'QWEN_API_KEY', base: 'QWEN_BASE_URL', model: 'QWEN_MODEL_ID',
    defaultBase: 'https://dashscope.aliyuncs.com/compatible-mode/v1', defaultModel: 'qwen3.8-flash',
  },
  '/api/deepseek': {
    key: 'DEEPSEEK_API_KEY', base: 'DEEPSEEK_BASE_URL', model: 'DEEPSEEK_MODEL_ID',
    defaultBase: 'https://api.deepseek.com', defaultModel: 'deepseek-flash',
  },
};

export async function handleAiProxy(req, res, env = process.env) {
  const url = new URL(req.url, 'http://localhost');
  const provider = providers[url.pathname.replace(/\/chat\/completions$/, '')];
  if (!provider || !url.pathname.endsWith('/chat/completions')) return false;
  const send = (status, message) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: message }));
  };
  if (req.method !== 'POST') { send(405, 'method not allowed'); return true; }
  const token = env[provider.key];
  if (!token) { send(401, `missing token: ${provider.key}`); return true; }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid body');
  } catch {
    send(400, 'invalid JSON request');
    return true;
  }
  body.model = env[provider.model] || provider.defaultModel;
  const base = (env[provider.base] || provider.defaultBase).replace(/\/+$/, '');
  const controller = new AbortController();
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  if (res.destroyed) return true;
  res.once('close', onClose);
  try {
    const upstream = await fetch(`${base}/chat/completions${url.search}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = Buffer.from(await upstream.arrayBuffer());
    if (!res.destroyed) {
      const headers = {};
      for (const key of ['content-type', 'retry-after']) {
        const value = upstream.headers.get(key);
        if (value) headers[key] = value;
      }
      res.writeHead(upstream.status, headers);
      res.end(data);
    }
  } catch (error) {
    if (!controller.signal.aborted && !res.destroyed) throw error;
  } finally {
    res.off('close', onClose);
  }
  return true;
}

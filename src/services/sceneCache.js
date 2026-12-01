// 前端本地缓存客户端：使用浏览器原生 crypto.subtle 计算原图 SHA-256 指纹，
// 命中服务端 L1 缓存时直接秒回 OCR 题目文字，绕过模型一（qwen3.8-flash）。
// 若局域网非 HTTPS 环境下 crypto.subtle 不可用，自动优雅降级返回 null，不阻塞主流程。

import { requestJson } from './request.js';
import { apiPath } from './apiPath.js';

export async function hashBlobSha256(blob) {
  if (!blob || typeof blob.arrayBuffer !== 'function') return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return null;
  try {
    const buffer = await blob.arrayBuffer();
    const digest = await subtle.digest('SHA-256', buffer);
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export async function lookupImageCache(hash, { signal, timeoutMs = 4000 } = {}) {
  if (!hash) return null;
  try {
    const req = await requestJson(apiPath('/api/cache/lookup'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'image', hash }),
      signal,
      timeoutMs,
    });
    if (!req.response.ok || req.jsonError || !req.payload?.hit || !req.payload?.entry?.questionText) {
      return null;
    }
    return {
      ...req.payload.entry,
      elapsedMs: req.elapsedMs,
      httpStatus: req.response.status,
      bytes: req.bytes,
    };
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return null;
  }
}

export async function storeImageCache(hash, entry) {
  if (!hash || !entry?.questionText) return false;
  try {
    const req = await requestJson(apiPath('/api/cache/store'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'image', hash, entry }),
      timeoutMs: 4000,
    });
    return Boolean(req.response.ok && req.payload?.stored);
  } catch {
    return false;
  }
}

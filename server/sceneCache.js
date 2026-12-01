// 双层本地持久化缓存（内存 LRU + 本地 JSON 文件原子持久化，无需 Redis）
// L1: 原图 SHA-256 -> OCR 识别结果（秒回题干，跳过模型一 qwen3.8-flash）
// L2: 标准化题干 + 维度 + 修改意见 + 风格模式 SHA-256 -> 完整生成场景（秒出 HTML，跳过模型二/三）

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonBody } from './aiProxy.js';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CACHE_PATH = path.join(SERVER_DIR, '.cache', 'scene_cache.json');
const MAX_IMAGE_ENTRIES = 200;
const MAX_SCENE_ENTRIES = 100;

export function normalizeCacheText(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function computeSha256(input) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(input ?? '')));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function buildSceneCacheKey({
  questionText = '',
  description = '',
  dimension = '3D',
  instruction = '',
  forcePureStyle = false,
} = {}) {
  const payload = JSON.stringify({
    v: 3,
    q: normalizeCacheText(questionText),
    d: normalizeCacheText(description),
    dim: String(dimension || '3D').toUpperCase(),
    mod: normalizeCacheText(instruction),
    pure: Boolean(forcePureStyle),
  });
  return computeSha256(payload);
}

function lruTouch(map, key, value, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

export class SceneCacheStore {
  constructor(cacheFilePath = DEFAULT_CACHE_PATH, { maxImages = MAX_IMAGE_ENTRIES, maxScenes = MAX_SCENE_ENTRIES } = {}) {
    this.cacheFilePath = cacheFilePath;
    this.maxImages = maxImages;
    this.maxScenes = maxScenes;
    this.images = new Map();
    this.scenes = new Map();
    this.loaded = false;
    this.loadPromise = null;
    this.writeQueue = Promise.resolve();
  }

  async ensureLoaded() {
    if (this.loaded) return;
    this.loadPromise ??= (async () => {
      try {
        const raw = await fs.readFile(this.cacheFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.images)) {
          for (const [k, v] of parsed.images.slice(-this.maxImages)) {
            if (typeof k === 'string' && v && typeof v === 'object') this.images.set(k, v);
          }
        }
        if (Array.isArray(parsed?.scenes)) {
          for (const [k, v] of parsed.scenes.slice(-this.maxScenes)) {
            if (typeof k === 'string' && v && typeof v === 'object') this.scenes.set(k, v);
          }
        }
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          console.warn(`[scene-cache] 缓存文件读取异常，已降级为空缓存：${error.message}`);
        }
      } finally {
        this.loaded = true;
      }
    })();
    await this.loadPromise;
  }

  schedulePersist() {
    const snapshot = JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      images: [...this.images.entries()],
      scenes: [...this.scenes.entries()],
    });
    this.writeQueue = this.writeQueue.then(async () => {
      const dir = path.dirname(this.cacheFilePath);
      await fs.mkdir(dir, { recursive: true });
      const tmpPath = `${this.cacheFilePath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, snapshot, 'utf8');
      await fs.rename(tmpPath, this.cacheFilePath);
    }).catch((error) => {
      console.warn(`[scene-cache] 缓存落盘失败（不影响主流程）：${error.message}`);
    });
    return this.writeQueue;
  }

  async getImage(imageHash) {
    await this.ensureLoaded();
    const key = String(imageHash ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{16,128}$/.test(key)) return null;
    const hit = this.images.get(key);
    if (!hit) return null;
    lruTouch(this.images, key, { ...hit, lastHitAt: new Date().toISOString() }, this.maxImages);
    return hit;
  }

  async setImage(imageHash, record) {
    await this.ensureLoaded();
    const key = String(imageHash ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{16,128}$/.test(key) || !record?.questionText) return false;
    lruTouch(this.images, key, {
      questionText: String(record.questionText),
      runId: record.runId ?? null,
      model: record.model ?? 'qwen3.8-flash',
      cachedAt: new Date().toISOString(),
    }, this.maxImages);
    await this.schedulePersist();
    return true;
  }

  async getScene(sceneHash) {
    await this.ensureLoaded();
    const key = String(sceneHash ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{16,128}$/.test(key)) return null;
    const hit = this.scenes.get(key);
    if (!hit) return null;
    lruTouch(this.scenes, key, { ...hit, lastHitAt: new Date().toISOString() }, this.maxScenes);
    return hit;
  }

  async setScene(sceneHash, record) {
    await this.ensureLoaded();
    const key = String(sceneHash ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{16,128}$/.test(key) || !record?.sceneCode) return false;
    lruTouch(this.scenes, key, {
      sceneCode: String(record.sceneCode),
      sceneMetadata: record.sceneMetadata ?? null,
      qualityTier: record.qualityTier || 'basic',
      domain: record.domain ?? null,
      themeId: record.themeId ?? null,
      plannerModel: record.plannerModel ?? null,
      coderModel: record.coderModel ?? null,
      degraded: Boolean(record.degraded),
      fallbackUsed: Boolean(record.fallbackUsed),
      planSummary: record.planSummary ?? null,
      cachedAt: new Date().toISOString(),
    }, this.maxScenes);
    await this.schedulePersist();
    return true;
  }

  stats() {
    return { images: this.images.size, scenes: this.scenes.size };
  }
}

let defaultStore = null;
export function getDefaultSceneCache() {
  defaultStore ??= new SceneCacheStore(DEFAULT_CACHE_PATH);
  return defaultStore;
}

function sendJson(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}

export async function handleCacheRoute(req, res, options = {}) {
  const url = new URL(req.url, 'http://localhost');
  const isLookup = url.pathname === '/api/cache/lookup';
  const isStore = url.pathname === '/api/cache/store';
  if ((!isLookup && !isStore) || req.method !== 'POST') return false;

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'invalid JSON request' });
    return true;
  }

  const store = options.cacheStore ?? getDefaultSceneCache();
  const kind = body.kind === 'image' ? 'image' : body.kind === 'scene' ? 'scene' : null;
  if (!kind) {
    sendJson(res, 400, { error: 'kind must be "image" or "scene"' });
    return true;
  }

  if (isLookup) {
    if (kind === 'image') {
      const hit = await store.getImage(body.hash);
      sendJson(res, 200, { hit: Boolean(hit), kind: 'image', entry: hit }, { 'X-Cache-Hit': hit ? 'image' : 'miss' });
      return true;
    }
    const key = body.hash || await buildSceneCacheKey(body);
    const hit = await store.getScene(key);
    sendJson(res, 200, { hit: Boolean(hit), kind: 'scene', hash: key, entry: hit }, { 'X-Cache-Hit': hit ? 'scene' : 'miss' });
    return true;
  }

  if (kind === 'image') {
    const ok = await store.setImage(body.hash, body.entry);
    sendJson(res, ok ? 200 : 400, { stored: ok, kind: 'image' });
    return true;
  }

  const key = body.hash || await buildSceneCacheKey(body);
  const ok = await store.setScene(key, body.entry);
  sendJson(res, ok ? 200 : 400, { stored: ok, kind: 'scene', hash: key });
  return true;
}

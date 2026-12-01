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
  const normalize = (value) => String(value ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return computeSha256(JSON.stringify({
    v: 3,
    q: normalize(questionText),
    d: normalize(description),
    dim: String(dimension || '3D').toUpperCase(),
    mod: normalize(instruction),
    pure: Boolean(forcePureStyle),
  }));
}

async function readJson(storage, objectPath) {
  try {
    const response = await storage.download(objectPath);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function writeJson(storage, objectPath, value) {
  await storage.upload(objectPath, JSON.stringify(value), {
    contentType: 'application/json; charset=utf-8',
    upsert: true,
  });
}

export function createSceneCacheStore(storage) {
  return {
    async getImage(hash) {
      const key = String(hash ?? '').trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key)) return null;
      return readJson(storage, `scene-cache/images/${key}.json`);
    },
    async setImage(hash, record) {
      const key = String(hash ?? '').trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key) || !record?.questionText) return false;
      await writeJson(storage, `scene-cache/images/${key}.json`, {
        questionText: String(record.questionText),
        runId: record.runId ?? null,
        model: record.model ?? 'qwen3.8-flash',
        cachedAt: new Date().toISOString(),
      });
      return true;
    },
    async getScene(hash) {
      const key = String(hash ?? '').trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key)) return null;
      return readJson(storage, `scene-cache/scenes/${key}.json`);
    },
    async setScene(hash, record) {
      const key = String(hash ?? '').trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key) || !record?.sceneCode) return false;
      await writeJson(storage, `scene-cache/scenes/${key}.json`, {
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
      });
      return true;
    },
  };
}

export function getDefaultSceneCache() {
  throw new Error('Scene cache storage is not configured');
}

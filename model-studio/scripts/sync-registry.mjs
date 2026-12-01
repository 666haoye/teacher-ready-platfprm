/**
 * 单一真相源注册表同步脚本 (model-studio/scripts/sync-registry.mjs)
 *
 * 功能：
 *   从 model-studio/catalog.json 读取已构建完成（public/experiments/<slug>.html 存在）的模型，
 *   幂等同步到：
 *     1. src/data/models.json（写入前做 Ajv Schema 校验）
 *     2. server/local_assets_registry.json（自动重算 expectedCounts，写入前做 createLocalAssetIndex 校验）
 *   并将已同步条目的 catalog.json status 更新为 "done"。
 *
 * 用法：
 *   node model-studio/scripts/sync-registry.mjs           # 同步所有已产出的模型
 *   node model-studio/scripts/sync-registry.mjs --dry-run # 仅演练不落盘
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv/dist/2020.js';
import { createLocalAssetIndex } from '../../server/localAssets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(STUDIO_ROOT, '..');

const CATALOG_PATH = path.join(STUDIO_ROOT, 'catalog.json');
const MODELS_PATH = path.join(PROJECT_ROOT, 'src', 'data', 'models.json');
const MODELS_SCHEMA_PATH = path.join(PROJECT_ROOT, 'src', 'data', 'models.schema.json');
const REGISTRY_PATH = path.join(PROJECT_ROOT, 'server', 'local_assets_registry.json');
const PUBLIC_EXP_DIR = path.join(PROJECT_ROOT, 'public', 'experiments');

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function toFrontendEntry(item) {
  return {
    id: item.id,
    version: '1.0.0',
    name: item.name,
    status: 'ready',
    domain: item.domain,
    htmlPath: `/experiments/${item.slug}.html`,
    curriculumRefs: item.curriculumRefs,
    tags: item.tags,
    summary: item.summary,
    teachingInteraction: '支持 3D 立体实验场景与 2D 定量分析视图一键切换，参数实时联动与数据验证。',
    assumptions: item.assumptions,
    parameters: [],
    presets: [],
    observables: [],
    charts: [],
    viewOptions: [],
  };
}

function toRegistryEntry(item) {
  const entry = {
    id: item.id,
    type: item.type || 'textbook',
    name: item.name,
    htmlPath: `/experiments/${item.slug}.html`,
    keywords: item.keywords,
  };
  if (entry.type === 'guizhou' && Array.isArray(item.sceneKeywords)) {
    entry.sceneKeywords = item.sceneKeywords;
  }
  if (Array.isArray(item.excludeKeywords) && item.excludeKeywords.length > 0) {
    entry.excludeKeywords = item.excludeKeywords;
  }
  return entry;
}

const dryRun = process.argv.includes('--dry-run');

const catalog = JSON.parse(await fs.readFile(CATALOG_PATH, 'utf8'));
const modelsDoc = JSON.parse(await fs.readFile(MODELS_PATH, 'utf8'));
const modelsSchema = JSON.parse(await fs.readFile(MODELS_SCHEMA_PATH, 'utf8'));
const registryDoc = JSON.parse(await fs.readFile(REGISTRY_PATH, 'utf8'));

const readyItems = [];
for (const item of catalog.models || []) {
  const htmlFile = path.join(PUBLIC_EXP_DIR, `${item.slug}.html`);
  if (await exists(htmlFile)) {
    readyItems.push(item);
  }
}

if (readyItems.length === 0) {
  console.log('[sync-registry] 没有检测到已构建的模型 HTML，跳过同步。');
  process.exit(0);
}

const syncedIds = [];

// 1. 幂等更新 src/data/models.json
for (const item of readyItems) {
  const next = toFrontendEntry(item);
  const idx = modelsDoc.models.findIndex((m) => m.id === item.id);
  if (idx >= 0) {
    modelsDoc.models[idx] = next;
  } else {
    modelsDoc.models.push(next);
  }
  item.status = 'done';
  syncedIds.push(item.id);
}

// 2. 幂等更新 server/local_assets_registry.json（保持 textbook 在前、guizhou 在后更整洁）
for (const item of readyItems) {
  const next = toRegistryEntry(item);
  const idx = registryDoc.models.findIndex((m) => m.id === item.id);
  if (idx >= 0) {
    registryDoc.models[idx] = next;
  } else if (next.type === 'textbook') {
    const firstGzIdx = registryDoc.models.findIndex((m) => m.type === 'guizhou');
    if (firstGzIdx >= 0) registryDoc.models.splice(firstGzIdx, 0, next);
    else registryDoc.models.push(next);
  } else {
    registryDoc.models.push(next);
  }
}

const textbookCount = registryDoc.models.filter((m) => m.type === 'textbook').length;
const guizhouCount = registryDoc.models.filter((m) => m.type === 'guizhou').length;
registryDoc.expectedCounts = {
  textbook: textbookCount,
  guizhou: guizhouCount,
};

// 3. 落盘前双重校验（Ajv + createLocalAssetIndex）
const ajv = new Ajv({ allErrors: true, strict: false });
const validateModels = ajv.compile(modelsSchema);
if (!validateModels(modelsDoc)) {
  console.error('[sync-registry] ✗ models.json Schema 校验失败：', validateModels.errors);
  process.exit(1);
}

const verifiedIndex = createLocalAssetIndex(registryDoc);
if (modelsDoc.models.length !== verifiedIndex.counts.total) {
  console.error(`[sync-registry] ✗ 数量不一致：models.json=${modelsDoc.models.length} vs registry=${verifiedIndex.counts.total}`);
  process.exit(1);
}

if (dryRun) {
  console.log(`[sync-registry] DRY-RUN PASS：将同步 ${syncedIds.join(', ')} -> 总数 ${verifiedIndex.counts.total} (textbook=${textbookCount}, guizhou=${guizhouCount})`);
  process.exit(0);
}

await fs.writeFile(MODELS_PATH, `${JSON.stringify(modelsDoc, null, 2)}\n`, 'utf8');
await fs.writeFile(REGISTRY_PATH, `${JSON.stringify(registryDoc, null, 2)}\n`, 'utf8');
await fs.writeFile(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

console.log(`[sync-registry] ✓ 已同步 ${syncedIds.length} 项 (${syncedIds.join(', ')})`);
console.log(`[sync-registry] ✓ 当前总库：${verifiedIndex.counts.total} 个（textbook=${textbookCount}, guizhou=${guizhouCount}）`);

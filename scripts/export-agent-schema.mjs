/**
 * 把 models.json 导出为标准 JSON Schema 工具包（OpenAI Function Calling / LangChain Tool）
 *
 *   node scripts/export-agent-schema.mjs           # 写入 public/agent-tools.json
 *   node scripts/export-agent-schema.mjs --stdout  # 只打印，不落盘
 *
 * 输出结构见 src/agent/toolSchema.js 的 buildToolCatalog()：
 *   tools       —— 8 个通用工具（与 window.PhysicsLab 方法一一对应）
 *   modelTools  —— 每个模型一个"一步到位"工具（宿主只允许单函数时用）
 *   models      —— 每个模型的参数/观测量/预设说明书 + 独立入参 JSON Schema
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildToolCatalog } from '../src/agent/toolSchema.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

const catalog = read('src/data/models.json');
const curriculum = read('src/data/curriculum.json');

// 与 src/data/curriculum.js 的 chapterLabel() 保持同一格式（那边依赖 Vite 的 JSON 导入，Node 里单独实现）
const bookIndex = new Map(curriculum.books.map((book) => [book.id, book]));
const chapterLabel = (ref) => {
  if (!ref) return '';
  const book = bookIndex.get(ref.bookId);
  const title = book?.chapters.find((chapter) => chapter.id === ref.chapter)?.title ?? '';
  return `${book?.label ?? ref.bookId} · 第 ${ref.chapter} 章${title ? ` ${title}` : ''}`;
};

const definitions = catalog.models.map((model) => ({ ...model, available: model.status !== 'planned' }));
const tools = buildToolCatalog(definitions, {
  statuses: ['ready'],
  generatedAt: new Date().toISOString(),
  chapterLabel,
});

const json = `${JSON.stringify(tools, null, 2)}\n`;

// —— 同步填充 AGENT_API.md 的「模型速查表」区块 ——
const buildModelTable = () => {
  const rows = tools.models.map((model) => {
    const params = model.parameters
      .map((p) => `${p.key}=${p.default}${p.unit ? ` ${p.unit}` : ''}`)
      .join('、');
    const chapter = model.book || '—';
    return `| \`${model.id}\` | ${model.name} | ${chapter} | ${params} | ${model.presets.length} |`;
  });
  return [
    '| modelId | 名称 | 教材章节 | 参数（默认值） | 预设 |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
};

try {
  const apiPath = resolve(root, 'AGENT_API.md');
  const apiDoc = readFileSync(apiPath, 'utf8');
  const filled = apiDoc.replace(
    /(<!-- MODELS:BEGIN -->)[\s\S]*?(<!-- MODELS:END -->)/,
    `$1\n\n${buildModelTable()}\n\n$2`,
  );
  if (filled !== apiDoc) {
    writeFileSync(apiPath, filled, 'utf8');
    console.log(`已同步 AGENT_API.md 模型速查表（${tools.models.length} 行）`);
  }
} catch (error) {
  console.log(`跳过 AGENT_API.md 同步：${error.message}`);
}

if (process.argv.includes('--stdout')) {
  process.stdout.write(json);
} else {
  mkdirSync(resolve(root, 'public'), { recursive: true });
  writeFileSync(resolve(root, 'public/agent-tools.json'), json, 'utf8');
  const parameters = tools.models.reduce((sum, model) => sum + model.parameters.length, 0);
  const presets = tools.models.reduce((sum, model) => sum + model.presets.length, 0);
  console.log(`已导出 public/agent-tools.json（${(json.length / 1024).toFixed(1)} KB）`);
  console.log(`  ${tools.models.length} 个模型 · ${parameters} 个参数 · ${presets} 个预设`);
  console.log(`  ${tools.tools.length} 个通用工具 + ${tools.modelTools.length} 个模型快捷工具`);
}

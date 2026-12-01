/**
 * model-studio 单文件离线构建脚本
 *
 * 用法：
 *   node model-studio/scripts/build.mjs                   # 构建全部实验
 *   node model-studio/scripts/build.mjs exp_33_capacitor_rc # 仅构建指定实验
 *
 * 输出：public/experiments/<slug>.html（零外链、无 type="module"、纯内联单文件）
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(STUDIO_ROOT, '..');
const EXPERIMENTS_DIR = path.join(STUDIO_ROOT, 'experiments');
const SHARED_THEME = path.join(STUDIO_ROOT, 'shared', 'theme.css');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'public', 'experiments');

const safeInlineScript = (code) => code.replace(/<\/script/gi, '<\\/script');

async function listTargets(filterSlugs) {
  const entries = await fs.readdir(EXPERIMENTS_DIR, { withFileTypes: true }).catch(() => []);
  const slugs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  if (filterSlugs.length === 0) return slugs;
  for (const slug of filterSlugs) {
    if (!slugs.includes(slug)) {
      throw new Error(`未找到实验目录：model-studio/experiments/${slug}`);
    }
  }
  return filterSlugs;
}

export async function buildOne(slug) {
  const dir = path.join(EXPERIMENTS_DIR, slug);
  const demo = JSON.parse(await fs.readFile(path.join(dir, 'demo.json'), 'utf8'));
  const pageHtml = await fs.readFile(path.join(dir, 'page.html'), 'utf8');
  const sharedCss = await fs.readFile(SHARED_THEME, 'utf8');
  const localCss = await fs.readFile(path.join(dir, 'style.css'), 'utf8').catch(() => '');

  const bundled = await esbuild.build({
    entryPoints: [path.join(dir, 'main.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    write: false,
    platform: 'browser',
    legalComments: 'none',
    nodePaths: [path.join(PROJECT_ROOT, 'node_modules')],
  });

  const jsCode = bundled.outputFiles[0].text;
  const combinedCss = `${sharedCss}\n\n${localCss}`.trim();
  const title = demo.title || demo.name || slug;

  const finalHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — 高中物理交互实验</title>
  <style>
${combinedCss}
  </style>
</head>
<body>
${pageHtml.trim()}
  <script>
${safeInlineScript(jsCode)}
  </script>
</body>
</html>
`;

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const outFile = path.join(OUTPUT_DIR, `${slug}.html`);
  await fs.writeFile(outFile, finalHtml, 'utf8');
  const sizeBytes = Buffer.byteLength(finalHtml, 'utf8');
  return { slug, outFile, sizeBytes };
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const filters = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
  const targets = await listTargets(filters);
  if (targets.length === 0) {
    console.log('[model-studio:build] 当前没有可构建的实验目录。');
    process.exit(0);
  }
  for (const slug of targets) {
    const res = await buildOne(slug);
    console.log(`[model-studio:build] ✓ ${res.slug} -> ${path.relative(PROJECT_ROOT, res.outFile)} (${(res.sizeBytes / 1024).toFixed(1)} KB)`);
  }
}

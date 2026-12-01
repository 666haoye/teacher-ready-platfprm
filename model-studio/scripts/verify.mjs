/**
 * model-studio 四重自动化体检脚本
 *
 * 用法：
 *   node model-studio/scripts/verify.mjs                     # 体检全部实验
 *   node model-studio/scripts/verify.mjs exp_33_capacitor_rc # 体检单个实验
 *
 * 四重体检红线：
 *   1. 源码契约与视觉红线（demo.json、.lab-shell、.lab-back-link、科学边界、力学禁 ArrowHelper）
 *   2. 物理公式单测（node --test physics.test.mjs）
 *   3. 离线合规检查（零外部 CDN/字体外链、无 type="module"、无运行时 fetch）
 *   4. 单文件体积上限（默认 3D/混合 <= 1.5 MB，纯 2D <= 250 KB）
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(STUDIO_ROOT, '..');
const EXPERIMENTS_DIR = path.join(STUDIO_ROOT, 'experiments');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'public', 'experiments');

const MAX_BYTES_3D = Math.floor(1.5 * 1024 * 1024); // 1.5 MB 硬上限
const MAX_BYTES_2D = 250 * 1024; // 250 KB

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function verifyOne(slug) {
  const errors = [];
  const dir = path.join(EXPERIMENTS_DIR, slug);

  // 1. 源码文件与契约检查
  const requiredFiles = ['demo.json', 'physics.js', 'physics.test.mjs', 'page.html', 'style.css', 'main.js'];
  for (const file of requiredFiles) {
    if (!(await exists(path.join(dir, file)))) {
      errors.push(`缺少必需文件：${file}`);
    }
  }
  if (errors.length > 0) return { slug, ok: false, errors };

  const demo = JSON.parse(await fs.readFile(path.join(dir, 'demo.json'), 'utf8'));
  if (!demo.id || !demo.slug || !demo.name) {
    errors.push('demo.json 缺少 id / slug / name');
  }
  if (demo.slug && demo.slug !== slug) {
    errors.push(`demo.json 的 slug (${demo.slug}) 与目录名 (${slug}) 不一致`);
  }

  const pageHtml = await fs.readFile(path.join(dir, 'page.html'), 'utf8');
  for (const token of ['lab-shell', 'lab-back-link', 'data-view-pane="3d"', 'data-view-pane="2d"', 'boundary-card']) {
    if (!pageHtml.includes(token)) {
      errors.push(`page.html 缺少主站/双视图/边界必需标记：${token}`);
    }
  }

  // 运动学与力学主画布视觉红线：严禁直接叠加 ArrowHelper
  const mainJs = await fs.readFile(path.join(dir, 'main.js'), 'utf8');
  if (demo.isMechanicsNoArrows && /\bArrowHelper\b/.test(mainJs)) {
    errors.push('违反运动学/力学视觉红线：main.js 中严禁在 3D 主画布使用 ArrowHelper');
  }

  // 2. 物理公式单元测试
  const testRun = spawnSync(process.execPath, ['--test', path.join(dir, 'physics.test.mjs')], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
  });
  if (testRun.status !== 0) {
    errors.push(`physics.test.mjs 单测失败：\n${(testRun.stderr || testRun.stdout || '').trim()}`);
  }

  // 3. 构建产物存在性与离线合规
  const outFile = path.join(OUTPUT_DIR, `${slug}.html`);
  if (!(await exists(outFile))) {
    errors.push(`缺少构建产物：public/experiments/${slug}.html（请先运行 build.mjs）`);
    return { slug, ok: false, errors };
  }

  const html = await fs.readFile(outFile, 'utf8');
  const sizeBytes = Buffer.byteLength(html, 'utf8');
  const limit = demo.mode === '2d' ? MAX_BYTES_2D : MAX_BYTES_3D;
  if (sizeBytes > limit) {
    errors.push(`单文件体积 ${(sizeBytes / 1024).toFixed(1)} KB 超过上限 ${(limit / 1024).toFixed(1)} KB`);
  }

  if (/<script[^>]+type=["']module["']/i.test(html)) {
    errors.push('离线合规失败：检测到 <script type="module">，会破坏离线导出 CSP');
  }
  if (/<(?:script|link|img)[^>]+(?:src|href)=["']https?:\/\//i.test(html)) {
    errors.push('离线合规失败：检测到外部 http(s):// 脚本/样式/图片引用');
  }
  const externalUrls = [...html.matchAll(/https?:\/\/[^\s"'<>)]+/gi)]
    .map((m) => m[0])
    .filter((u) => !/^https?:\/\/www\.w3\.org\//i.test(u));
  if (externalUrls.length > 0) {
    errors.push(`离线合规失败：检测到外部 URL（示例：${externalUrls.slice(0, 3).join(', ')}）`);
  }

  // 校验内联脚本语法可解析
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  if (scriptMatches.length === 0) {
    errors.push('未检测到内联 <script> 脚本块');
  } else {
    for (let i = 0; i < scriptMatches.length; i += 1) {
      try {
        // eslint-disable-next-line no-new-func
        new Function(scriptMatches[i][1]);
      } catch (err) {
        errors.push(`内联脚本 #${i + 1} 语法错误：${err.message}`);
      }
    }
  }

  return { slug, ok: errors.length === 0, errors, sizeBytes };
}

const filters = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
const entries = await fs.readdir(EXPERIMENTS_DIR, { withFileTypes: true }).catch(() => []);
const slugs = filters.length > 0
  ? filters
  : entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();

if (slugs.length === 0) {
  console.log('[model-studio:verify] 当前没有可体检的实验目录。');
  process.exit(0);
}

let failed = 0;
for (const slug of slugs) {
  const res = await verifyOne(slug);
  if (res.ok) {
    console.log(`[model-studio:verify] ✓ PASS ${slug} (${(res.sizeBytes / 1024).toFixed(1)} KB)`);
  } else {
    failed += 1;
    console.error(`[model-studio:verify] ✗ FAIL ${slug}`);
    for (const err of res.errors) {
      console.error(`    - ${err}`);
    }
  }
}

if (failed > 0) process.exit(1);

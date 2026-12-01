import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleMobileUpload } from './mobileUpload.js';
import { handleAiProxy } from './aiProxy.js';
import { handleRagRoute } from './ragRoute.js';
import { handleQuizRoute } from './quizRoute.js';
import { loadProjectEnv } from './env.js';
import { normalizeFunctionRequestPath } from './functionPath.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

// 密钥固定从项目根目录读取：不依赖启动时的工作目录，与 vite.config.js 的开发环境共用同一份加载逻辑
loadProjectEnv(PROJECT_ROOT);

const DIST = path.resolve(PROJECT_ROOT, 'dist');

function resolveServerPort() {
  const envPort = Number(process.env.DEPLOY_RUN_PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort !== 9000) return envPort;
  try {
    const previewFile = path.join(PROJECT_ROOT, '.preview');
    if (fsSync.existsSync(previewFile)) {
      const content = fsSync.readFileSync(previewFile, 'utf8').trim();
      const match = content.match(/\b(\d{2,5})\b/);
      const parsed = match ? Number(match[1]) : NaN;
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536 && parsed !== 9000) return parsed;
    }
  } catch {
    // 忽略 .preview 读取异常，回退默认 5000
  }
  return 5000;
}

const PORT = resolveServerPort();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function applyCors(req, res, env = process.env) {
  const allowList = String(env.CORS_ALLOW_ORIGIN ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const origin = req.headers.origin;
  if (origin && allowList.length > 0 && (allowList.includes('*') || allowList.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', allowList.includes('*') ? '*' : origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }
  return false;
}

export async function serveStatic(req, res, distDir = DIST) {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  let filePath = path.resolve(distDir, '.' + pathname);
  if (filePath !== distDir && !filePath.startsWith(distDir + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let stat = null;
  try {
    stat = await fs.stat(filePath);
  } catch {
    stat = null;
  }
  if (stat && stat.isDirectory()) {
    try {
      const idx = path.join(filePath, 'index.html');
      stat = await fs.stat(idx);
      filePath = idx;
    } catch {
      stat = null;
    }
  }
  if (!stat) {
    // 含文件扩展名或位于静态资源目录（/experiments/、/assets/、/vendor/）的缺失文件严格返回 404，
    // 绝不回退 dist/index.html，防止 iframe 递归嵌套首页掩盖错误。
    const hasExtension = path.extname(pathname) !== '';
    const isAssetPrefix = /^\/(?:experiments|assets|vendor)\//i.test(pathname);
    if (hasExtension || isAssetPrefix) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    try {
      const spa = await fs.readFile(path.join(distDir, 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      return res.end(spa);
    } catch {
      res.writeHead(404);
      return res.end('Not Found');
    }
  }
  const body = await fs.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(body);
}

export function createAppServer({ distDir = DIST, env = process.env, ragOptions = {} } = {}) {
  return http.createServer(async (req, res) => {
    try {
      normalizeFunctionRequestPath(req);
      if (applyCors(req, res, env)) return;
      if (await handleMobileUpload(req, res)) return;
      const url = new URL(req.url, 'http://localhost');
      if (await handleRagRoute(req, res, { env, ...ragOptions })) return;
      if (await handleQuizRoute(req, res, { env })) return;
      if (await handleAiProxy(req, res, env)) return;
      if (url.pathname.startsWith('/api/')) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ error: 'unknown api route' }));
      }
      await serveStatic(req, res, distDir);
    } catch (err) {
      if (res.destroyed) return;
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      }
      res.end(JSON.stringify({ error: String((err && err.message) || err) }));
    }
  });
}

// 仅在直接作为入口脚本运行时监听端口，便于测试脚本导入 createAppServer / serveStatic
const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const server = createAppServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[help-physics-server] listening on 0.0.0.0:${PORT}, serving ${DIST}`);
  });
}

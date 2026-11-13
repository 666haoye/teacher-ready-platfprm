import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleMobileUpload } from './mobileUpload.js';
import { handleAiProxy } from './aiProxy.js';
import { loadProjectEnv } from './env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 密钥固定从项目根目录读取：不依赖启动时的工作目录，与 vite.config.js 的开发环境共用同一份加载逻辑
loadProjectEnv(path.resolve(__dirname, '..'));

const DIST = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.DEPLOY_RUN_PORT) || 5000;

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

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  let filePath = path.resolve(DIST, '.' + pathname);
  if (filePath !== DIST && !filePath.startsWith(DIST + path.sep)) {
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
    try {
      const spa = await fs.readFile(path.join(DIST, 'index.html'));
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

const server = http.createServer(async (req, res) => {
  try {
    if (await handleMobileUpload(req, res)) return;
    const url = new URL(req.url, 'http://localhost');
    if (await handleAiProxy(req, res)) return;
    if (url.pathname.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'unknown api route' }));
    }
    await serveStatic(req, res);
  } catch (err) {
    if (res.destroyed) return;
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String((err && err.message) || err) }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[help-physics-server] listening on 0.0.0.0:${PORT}, serving ${DIST}`);
});

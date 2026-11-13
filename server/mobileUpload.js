import { randomBytes } from 'node:crypto';
import os from 'node:os';

const TTL = 10 * 60 * 1000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_HTML_BYTES = 64 * 1024 * 1024;
const MAX_SESSIONS = 20;
const sessions = new Map();
const tokens = new Map();
const token = () => randomBytes(24).toString('base64url');

function remove(session) {
  sessions.delete(session.id);
  tokens.delete(session.pcToken);
  tokens.delete(session.mobileToken);
  session.images.clear();
}
function clean() {
  for (const session of sessions.values()) if (session.expiresAt <= Date.now()) remove(session);
}
const cleanupTimer = setInterval(clean, 60 * 1000);
cleanupTimer.unref();
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}
function addresses() {
  return Object.values(os.networkInterfaces()).flat().filter((item) => item && item.family === 'IPv4' && !item.internal && !item.address.startsWith('169.254.')).map((item) => item.address);
}
function imageType(data) {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Shared by the Node server and the Vite development server. Tokens are only sent in headers.
export async function handleMobileUpload(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/mobile-upload/')) return false;
  clean();
  if (req.method === 'POST' && url.pathname === '/api/mobile-upload/sessions') {
    if (sessions.size >= MAX_SESSIONS) { json(res, 503, { error: '当前上传会话较多，请稍后重试' }); return true; }
    const kind = url.searchParams.get('kind') === 'html' ? 'html' : 'image';
    const session = { id: token(), pcToken: token(), mobileToken: token(), expiresAt: Date.now() + TTL, state: 'waiting', kind, images: new Map(), received: new Set(), uploading: false, ended: false };
    sessions.set(session.id, session);
    tokens.set(session.pcToken, { session, role: 'pc' });
    tokens.set(session.mobileToken, { session, role: 'mobile' });
    json(res, 201, { sessionId: session.id, pcToken: session.pcToken, mobileToken: session.mobileToken, expiresAt: session.expiresAt, addresses: addresses(), baseUrl: process.env.MOBILE_UPLOAD_BASE_URL || '' });
    return true;
  }
  const access = tokens.get((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!access) { json(res, 410, { error: '上传会话已过期或结束，请在电脑端重新生成二维码' }); return true; }
  const { session, role } = access;
  const route = url.pathname.slice('/api/mobile-upload/'.length);
  if (role === 'pc' && route === 'session' && req.method === 'GET') {
    json(res, 200, { state: session.state, kind: session.kind, expiresAt: session.expiresAt, images: [...session.images.keys()], count: session.received.size });
  } else if (role === 'pc' && route === 'session' && req.method === 'DELETE') {
    remove(session); json(res, 200, { ok: true });
  } else if (role === 'pc' && route === 'image' && req.method === 'GET' && session.images.has(url.searchParams.get('id'))) {
    const image = session.images.get(url.searchParams.get('id'));
    res.writeHead(200, { 'Content-Type': image.type, 'Content-Length': image.data.length, 'Content-Disposition': 'attachment', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(image.data);
  } else if (role === 'pc' && route === 'image' && req.method === 'DELETE') {
    session.images.delete(url.searchParams.get('id'));
    json(res, 200, { ok: true });
  } else if (role === 'mobile' && route === 'connect' && req.method === 'POST') {
    if (session.state === 'waiting') session.state = 'connected';
    json(res, 200, { state: session.state, kind: session.kind, expiresAt: session.expiresAt, images: [...session.images.keys()], count: session.received.size });
  } else if (role === 'mobile' && route === 'finish' && req.method === 'POST') {
    session.ended = true; session.state = 'finished'; json(res, 200, { ok: true });
  } else if (role === 'mobile' && route === 'image' && req.method === 'POST') {
    if (session.ended) { json(res, 410, { error: '本次上传已结束，请重新扫码' }); return true; }
    const uploadId = req.headers['x-upload-id'];
    if (typeof uploadId !== 'string' || !/^[a-f0-9-]{36}$/i.test(uploadId)) { json(res, 400, { error: '上传标识无效' }); return true; }
    if (session.received.has(uploadId)) { json(res, 200, { ok: true, duplicate: true, count: session.received.size }); return true; }
    if (session.uploading) { json(res, 409, { error: '另一张图片正在上传，请稍后重试' }); return true; }
    if (session.received.size >= 100 || session.images.size >= (session.kind === 'html' ? 1 : 10)) { json(res, 429, { error: '待接收文件过多，请等待电脑处理' }); return true; }
    const limit = session.kind === 'html' ? MAX_HTML_BYTES : MAX_BYTES;
    const tooLarge = session.kind === 'html' ? 'HTML 文件不能超过 64 MB' : '图片不能超过 10 MB';
    const length = Number(req.headers['content-length']);
    if (Number.isFinite(length) && length > limit) { json(res, 413, { error: tooLarge }); return true; }
    session.uploading = true; session.state = 'uploading';
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) { const error = new Error(tooLarge); error.status = 413; throw error; }
        chunks.push(chunk);
      }
      if (!sessions.has(session.id) || session.expiresAt <= Date.now()) { json(res, 410, { error: '上传会话已失效' }); return true; }
      const data = Buffer.concat(chunks);
      const type = session.kind === 'html' ? 'text/html; charset=utf-8' : imageType(data);
      if (session.kind === 'html' && (!/^\s*(?:<!doctype\s+html\b[^>]*>\s*)?<html\b/i.test(data.toString('utf8', 0, Math.min(data.length, 2048)).replace(/^\uFEFF/, '')) || data.includes(0))) {
        json(res, 415, { error: '请选择有效的 HTML 文件' }); return true;
      }
      if (!type) { json(res, 415, { error: '请选择 JPEG、PNG 或 WebP 图片' }); return true; }
      session.images.set(uploadId, { data, type }); session.received.add(uploadId); session.state = 'connected';
      json(res, 200, { ok: true, count: session.received.size });
    } catch (error) {
      if (!res.destroyed) json(res, error.status || 400, { error: error.message || '上传失败，请重试' });
    } finally {
      session.uploading = false;
      if (sessions.has(session.id)) session.state = session.ended ? 'finished' : 'connected';
    }
  } else {
    json(res, 404, { error: '请求无效' });
  }
  return true;
}

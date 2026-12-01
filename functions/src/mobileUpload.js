const TTL_MS = 10 * 60 * 1000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_HTML_BYTES = 64 * 1024 * 1024;
const STORAGE_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_SESSIONS = 20;

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readJson(storage, objectPath) {
  try {
    const response = await storage.download(objectPath);
    return response.ok ? await response.json() : null;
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

async function removeObject(storage, objectPath) {
  try {
    await storage.remove([objectPath]);
  } catch {
    // The object may already have expired or been removed by the other role.
  }
}

async function destroySession(storage, session) {
  await Promise.all([
    removeObject(storage, `mobile-sessions/${session.id}.json`),
    removeObject(storage, `mobile-tokens/pc/${session.pcTokenHash}.json`),
    removeObject(storage, `mobile-tokens/mobile/${session.mobileTokenHash}.json`),
    ...(session.images || []).flatMap((item) => uploadObjectPaths(session, item).map((objectPath) => removeObject(storage, objectPath))),
  ]);
}

async function loadAuthorizedSession(storage, request) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { error: json(410, { error: '上传会话已过期或结束，请在电脑端重新生成二维码' }) };
  const tokenHash = await hashToken(token);
  let index = await readJson(storage, `mobile-tokens/pc/${tokenHash}.json`);
  let role = 'pc';
  if (!index?.sessionId) {
    index = await readJson(storage, `mobile-tokens/mobile/${tokenHash}.json`);
    role = 'mobile';
  }
  if (!index?.sessionId) return { error: json(410, { error: '上传会话已过期或结束，请在电脑端重新生成二维码' }) };
  const session = await readJson(storage, `mobile-sessions/${index.sessionId}.json`);
  if (!session || session.id !== index.sessionId || session.expiresAt <= Date.now()) {
    if (session) await destroySession(storage, session);
    return { error: json(410, { error: '上传会话已过期或结束，请在电脑端重新生成二维码' }) };
  }
  return { session, role };
}

function publicState(session) {
  return {
    state: session.state,
    kind: session.kind,
    expiresAt: session.expiresAt,
    images: (session.images || []).map((item) => item.id),
    count: (session.received || []).length,
  };
}

function uploadObjectPaths(session, item) {
  if (Array.isArray(item.parts)) {
    return item.parts.map((index) => `mobile-uploads/${session.id}/${item.id}/part-${String(index).padStart(3, '0')}`);
  }
  return [`mobile-uploads/${session.id}/${item.id}`];
}

function createChunkedResponse(storage, session, item) {
  let partIndex = 0;
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        if (partIndex >= item.parts.length) {
          controller.close();
          return;
        }
        const part = item.parts[partIndex++];
        const response = await storage.download(`mobile-uploads/${session.id}/${item.id}/part-${String(part).padStart(3, '0')}`);
        if (!response.ok || !response.body) throw new Error('stored chunk missing');
        const reader = response.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
        } finally {
          reader.releaseLock();
        }
      } catch {
        controller.error(new Error('stored chunk missing'));
      }
    },
    cancel() {
      partIndex = item.parts.length;
    },
  }), {
    status: 200,
    headers: {
      'Content-Type': item.type,
      'Content-Disposition': 'attachment',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function imageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'image/png';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

async function readLimitedBody(request, limit, tooLargeMessage) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        const error = new Error(tooLargeMessage);
        error.status = 413;
        throw error;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function countSessions(storage) {
  try {
    const result = await storage.list('mobile-sessions/');
    const items = result?.items || result?.objects || result?.files || [];
    return items.filter((item) => String(item.key || item.path || item.name || '').endsWith('.json')).length;
  } catch {
    return 0;
  }
}

export function createMobileUploadHandler(storage, env = {}) {
  return async function handleMobileUpload(request, url) {
    if (url.pathname === '/api/mobile-upload/sessions' && request.method === 'POST') {
      if (await countSessions(storage) >= MAX_SESSIONS) {
        return json(503, { error: '当前上传会话较多，请稍后重试' });
      }
      const id = newToken();
      const pcToken = newToken();
      const mobileToken = newToken();
      const session = {
        id,
        pcTokenHash: await hashToken(pcToken),
        mobileTokenHash: await hashToken(mobileToken),
        expiresAt: Date.now() + TTL_MS,
        state: 'waiting',
        kind: url.searchParams.get('kind') === 'html' ? 'html' : 'image',
        images: [],
        received: [],
        uploading: false,
        ended: false,
      };
      await Promise.all([
        writeJson(storage, `mobile-sessions/${session.id}.json`, session),
        writeJson(storage, `mobile-tokens/pc/${session.pcTokenHash}.json`, { sessionId: id, role: 'pc' }),
        writeJson(storage, `mobile-tokens/mobile/${session.mobileTokenHash}.json`, { sessionId: id, role: 'mobile' }),
      ]);
      return json(201, {
        sessionId: id,
        pcToken,
        mobileToken,
        expiresAt: session.expiresAt,
        addresses: [],
        baseUrl: env.MOBILE_UPLOAD_BASE_URL || '',
      });
    }

    if (!url.pathname.startsWith('/api/mobile-upload/')) return null;
    const access = await loadAuthorizedSession(storage, request);
    if (access.error) return access.error;
    const { session, role } = access;
    const route = url.pathname.slice('/api/mobile-upload/'.length);

    if (role === 'pc' && route === 'session' && request.method === 'GET') {
      return json(200, publicState(session));
    }

    if (role === 'pc' && route === 'session' && request.method === 'DELETE') {
      await destroySession(storage, session);
      return json(200, { ok: true });
    }

    if (role === 'pc' && route === 'image' && request.method === 'GET') {
      const id = url.searchParams.get('id') || '';
      const item = (session.images || []).find((entry) => entry.id === id);
      if (!item) return json(404, { error: '文件不存在或已被接收' });
      if (Array.isArray(item.parts)) return createChunkedResponse(storage, session, item);
      try {
        const response = await storage.download(`mobile-uploads/${session.id}/${id}`);
        if (!response.ok) return json(404, { error: '文件不存在或已被接收' });
        return new Response(response.body, {
          status: 200,
          headers: {
            'Content-Type': item.type,
            'Content-Disposition': 'attachment',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } catch {
        return json(404, { error: '文件不存在或已被接收' });
      }
    }

    if (role === 'pc' && route === 'image' && request.method === 'DELETE') {
      const id = url.searchParams.get('id') || '';
      const item = (session.images || []).find((entry) => entry.id === id);
      session.images = (session.images || []).filter((entry) => entry.id !== id);
      await Promise.all([
        writeJson(storage, `mobile-sessions/${session.id}.json`, session),
        ...(item ? uploadObjectPaths(session, item).map((objectPath) => removeObject(storage, objectPath)) : []),
      ]);
      return json(200, { ok: true });
    }

    if (role === 'mobile' && route === 'connect' && request.method === 'POST') {
      if (session.state === 'waiting') session.state = 'connected';
      await writeJson(storage, `mobile-sessions/${session.id}.json`, session);
      return json(200, publicState(session));
    }

    if (role === 'mobile' && route === 'finish' && request.method === 'POST') {
      session.ended = true;
      session.state = 'finished';
      await writeJson(storage, `mobile-sessions/${session.id}.json`, session);
      return json(200, { ok: true });
    }

    if (role === 'mobile' && route === 'image' && request.method === 'POST') {
      if (session.ended) return json(410, { error: '本次上传已结束，请重新扫码' });
      const uploadId = request.headers.get('X-Upload-Id') || '';
      if (!/^[a-f0-9-]{36}$/i.test(uploadId)) return json(400, { error: '上传标识无效' });
      if ((session.received || []).includes(uploadId)) {
        return json(200, { ok: true, duplicate: true, count: session.received.length });
      }
      if (session.uploading) return json(409, { error: '另一张图片正在上传，请稍后重试' });
      if ((session.received || []).length >= 100 || (session.images || []).length >= (session.kind === 'html' ? 1 : 10)) {
        return json(429, { error: '待接收文件过多，请等待电脑处理' });
      }
      const limit = session.kind === 'html' ? MAX_HTML_BYTES : MAX_IMAGE_BYTES;
      const tooLargeMessage = session.kind === 'html' ? 'HTML 文件不能超过 64 MB' : '图片不能超过 10 MB';
      const declaredLength = Number(request.headers.get('Content-Length'));
      if (Number.isFinite(declaredLength) && declaredLength > limit) return json(413, { error: tooLargeMessage });

      session.uploading = true;
      session.state = 'uploading';
      await writeJson(storage, `mobile-sessions/${session.id}.json`, session);
      let sessionInvalidated = false;
      let uploadCompleted = false;
      let uploadedPaths = [];
      try {
        const bytes = await readLimitedBody(request, limit, tooLargeMessage);
        const latest = await readJson(storage, `mobile-sessions/${session.id}.json`);
        if (!latest || latest.expiresAt <= Date.now()) {
          sessionInvalidated = true;
          if (latest) await destroySession(storage, latest);
          return json(410, { error: '上传会话已失效' });
        }
        let type;
        if (session.kind === 'html') {
          const prefix = new TextDecoder().decode(bytes.subarray(0, 2048)).replace(/^\uFEFF/, '');
          const valid = /^\s*(?:<!doctype\s+html\b[^>]*>\s*)?<html\b/i.test(prefix) && !bytes.includes(0);
          if (!valid) return json(415, { error: '请选择有效的 HTML 文件' });
          type = 'text/html; charset=utf-8';
        } else {
          type = imageType(bytes);
          if (!type) return json(415, { error: '请选择 JPEG、PNG 或 WebP 图片' });
        }
        let imageRecord = { id: uploadId, type, bytes: bytes.byteLength };
        if (bytes.byteLength > STORAGE_CHUNK_BYTES) {
          const parts = [];
          for (let offset = 0, index = 0; offset < bytes.byteLength; offset += STORAGE_CHUNK_BYTES, index += 1) {
            const objectPath = `mobile-uploads/${session.id}/${uploadId}/part-${String(index).padStart(3, '0')}`;
            await storage.upload(objectPath, bytes.subarray(offset, Math.min(offset + STORAGE_CHUNK_BYTES, bytes.byteLength)), {
              contentType: 'application/octet-stream',
              upsert: false,
            });
            uploadedPaths.push(objectPath);
            parts.push(index);
          }
          imageRecord.parts = parts;
        } else {
          const objectPath = `mobile-uploads/${session.id}/${uploadId}`;
          await storage.upload(objectPath, bytes, { contentType: type, upsert: false });
          uploadedPaths.push(objectPath);
        }
        latest.images = [...(latest.images || []), imageRecord];
        latest.received = [...new Set([...(latest.received || []), uploadId])];
        latest.state = latest.ended ? 'finished' : 'connected';
        latest.uploading = false;
        await writeJson(storage, `mobile-sessions/${session.id}.json`, latest);
        uploadCompleted = true;
        return json(200, { ok: true, count: latest.received.length });
      } catch (error) {
        await Promise.all(uploadedPaths.map((objectPath) => removeObject(storage, objectPath)));
        return json(error.status || 400, { error: error.message || '上传失败，请重试' });
      } finally {
        if (!sessionInvalidated && !uploadCompleted) {
          session.uploading = false;
          session.state = session.ended ? 'finished' : 'connected';
          await writeJson(storage, `mobile-sessions/${session.id}.json`, session);
        }
      }
    }

    return json(404, { error: '请求无效' });
  };
}

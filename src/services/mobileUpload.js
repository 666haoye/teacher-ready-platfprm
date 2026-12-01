import { apiPath } from './apiPath.js';

// 手机上传客户端：只封装现有 /api/mobile-upload/* 协议。
// 会话与图片令牌只在内存和 Authorization 请求头中传递，不写入 URL、日志或存储。

export class MobileUploadError extends Error {
  constructor(message, { status = 0, code = 'MOBILE_UPLOAD', data = null } = {}) {
    super(message);
    this.name = 'MobileUploadError';
    this.kind = 'MOBILE_UPLOAD';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

async function readPayload(response) {
  try {
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export async function createMobileUploadSession(kind = 'image') {
  const response = await fetch(apiPath(kind === 'html' ? '/api/mobile-upload/sessions?kind=html' : '/api/mobile-upload/sessions'), {
    method: 'POST',
    cache: 'no-store',
  });
  const data = await readPayload(response);
  if (!response.ok) {
    throw new MobileUploadError(data?.error || '创建手机上传会话失败', {
      status: response.status,
      code: 'MOBILE_SESSION_CREATE',
      data,
    });
  }
  return data;
}

export async function getMobileUploadSession(pcToken) {
  const response = await fetch(apiPath('/api/mobile-upload/session'), {
    headers: auth(pcToken),
    cache: 'no-store',
  });
  const data = await readPayload(response);
  if (!response.ok) {
    throw new MobileUploadError(
      data?.error || (response.status === 410 ? '上传会话已失效，请重新生成二维码' : '读取手机上传会话失败'),
      { status: response.status, code: response.status === 410 ? 'MOBILE_EXPIRED' : 'MOBILE_SESSION_READ', data },
    );
  }
  return data;
}

export function deleteMobileUploadSession(pcToken) {
  if (!pcToken) return Promise.resolve();
  return fetch(apiPath('/api/mobile-upload/session'), {
    method: 'DELETE',
    headers: auth(pcToken),
    keepalive: true,
  }).catch(() => {});
}

export async function getMobileUploadImage(pcToken, imageId) {
  const response = await fetch(apiPath(`/api/mobile-upload/image?id=${encodeURIComponent(imageId)}`), {
    headers: auth(pcToken),
    cache: 'no-store',
  });
  if (!response.ok) {
    const data = await readPayload(response);
    throw new MobileUploadError(data?.error || '接收手机图片失败', {
      status: response.status,
      code: 'MOBILE_IMAGE_READ',
      data,
    });
  }
  return response.blob();
}

export function deleteMobileUploadImage(pcToken, imageId) {
  if (!pcToken) return Promise.resolve();
  return fetch(apiPath(`/api/mobile-upload/image?id=${encodeURIComponent(imageId)}`), {
    method: 'DELETE',
    headers: auth(pcToken),
    keepalive: true,
  }).catch(() => {});
}

export async function finishMobileUpload(mobileToken) {
  const response = await fetch(apiPath('/api/mobile-upload/finish'), {
    method: 'POST',
    headers: auth(mobileToken),
    cache: 'no-store',
  });
  const data = await readPayload(response);
  if (!response.ok) {
    throw new MobileUploadError(data?.error || '结束手机上传失败', {
      status: response.status,
      code: 'MOBILE_FINISH',
      data,
    });
  }
  return data;
}

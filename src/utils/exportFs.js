// 浏览器离线文件保存辅助工具（File System Access API 权限核验、落盘字节校验与异常中文诊断）

export function formatByteSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${n} B`;
}

export function isValidHtmlBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 100) return false;
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).trimStart().toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html') || head.includes('<html');
}

export function describeFsError(error, scene = 'dir') {
  const name = error?.name || '';
  const msg = String(error?.message || '');
  if (name === 'AbortError') return { aborted: true, text: scene === 'dir' ? '已取消选择文件夹。' : '已取消保存。' };
  if (
    name === 'SecurityError'
    || /system files|sensitive|blocked|not allowed to access|restricted/i.test(msg)
  ) {
    return {
      aborted: false,
      text: scene === 'dir'
        ? '浏览器安全策略禁止直接授权「桌面 / 下载 / 文档 / 盘符根目录」整目录写入。请先在桌面新建一个空文件夹（如“物理模型”）再选它，或直接点右侧「打包导出 ZIP」存到桌面。'
        : '浏览器拒绝直接写入该位置。',
    };
  }
  if (name === 'NotAllowedError') {
    return {
      aborted: false,
      text: scene === 'dir'
        ? '未获得该文件夹的写入权限（请点击浏览器弹窗中的「允许编辑文件」），或改用右侧「打包导出 ZIP」。'
        : '未获得文件保存权限。',
    };
  }
  if (name === 'QuotaExceededError') {
    return { aborted: false, text: '目标磁盘或 U 盘剩余空间不足，请清理空间后重试。' };
  }
  return { aborted: false, text: msg || name || '未知写入错误' };
}

export async function ensureDirReadWritePermission(dirHandle) {
  if (!dirHandle) throw Object.assign(new Error('文件夹句柄无效'), { name: 'NotAllowedError' });
  if (typeof dirHandle.queryPermission === 'function') {
    let state = await dirHandle.queryPermission({ mode: 'readwrite' });
    if (state !== 'granted' && typeof dirHandle.requestPermission === 'function') {
      state = await dirHandle.requestPermission({ mode: 'readwrite' });
    }
    if (state !== 'granted') {
      throw Object.assign(new Error('用户未授予文件夹可写权限'), { name: 'NotAllowedError' });
    }
  }
}

export async function writeAndVerifyHandle(fileHandle, blob) {
  const expectedSize = blob.size;
  if (!expectedSize) throw new Error('待写入内容为空（0 B）');
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch { /* ignore */ }
    throw error;
  }
  if (typeof fileHandle.getFile === 'function') {
    const saved = await fileHandle.getFile();
    if (!saved || saved.size !== expectedSize) {
      throw new Error(`文件落盘校验失败（期望 ${expectedSize} B，实际 ${saved?.size ?? 0} B）`);
    }
  }
  return expectedSize;
}

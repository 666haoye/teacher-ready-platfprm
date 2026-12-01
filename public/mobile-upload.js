const token = location.hash.slice(1);
const htmlMode = new URLSearchParams(location.search).get('kind') === 'html';
// Keep the capability out of the visible URL and browser storage; a refresh requires a rescan.
history.replaceState(null, '', location.pathname + location.search);
// Rescanning a code may navigate the existing page by changing only the fragment.
window.addEventListener('hashchange', () => { if (location.hash.length > 1) location.reload(); });
if (htmlMode) {
  const status = document.querySelector('#status');
  const choices = document.querySelector('.choices');
  const finish = document.querySelector('#finish');
  const headers = { Authorization: `Bearer ${token}` };
  document.querySelector('h1').textContent = '上传 HTML 演示';
  document.querySelector('.description').textContent = '选择保存的 HTML 演示文件，上传后电脑会自动打开预览。';
  document.querySelectorAll('.tip').forEach(item => { item.hidden = true; });
  choices.replaceChildren();
  const label = document.createElement('label');
  label.className = 'choice primary'; label.textContent = '选择 HTML 文件';
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.html,.htm,text/html'; label.append(input); choices.append(label);
  document.querySelector('#upload-count').hidden = true;
  const message = (text, error = false) => { status.textContent = text; status.classList.toggle('error', error); };
  let busy = false, ended = false;
  async function request(path, options = {}) {
    const response = await fetch('/functions/v1/app/api/mobile-upload/' + path, { ...options, headers: { ...headers, ...options.headers }, cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(response.status === 410 ? '会话已过期，请在电脑端重新生成二维码。' : data.error || '操作失败，请重试。');
    return data;
  }
  request('connect', { method: 'POST' }).then(data => {
    if (data.kind !== 'html' || data.state === 'finished') throw new Error('上传会话已结束，请重新扫码。');
    message('已连接电脑，请选择 HTML 文件。');
  }).catch(error => { input.disabled = true; message(error.message, true); });
  input.addEventListener('change', async () => {
    const file = input.files?.[0]; input.value = '';
    if (!file || busy || ended) return;
    if (!/\.html?$/i.test(file.name) || !file.size || file.size > 64 * 1024 * 1024) { message('请选择不超过 64 MB 的 HTML 文件。', true); return; }
    busy = true; input.disabled = finish.disabled = true; message('正在上传文件…');
    try {
      const id = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('').replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
      await request('image', { method: 'POST', headers: { 'Content-Type': 'text/html', 'X-Upload-Id': id }, body: file });
      message('文件已上传，请在电脑查看预览。');
    } catch (error) { message(error.message, true); }
    finally { busy = false; input.disabled = finish.disabled = false; }
  });
  finish.addEventListener('click', async () => {
    if (busy || ended) return;
    busy = true; finish.disabled = true;
    try { await request('finish', { method: 'POST' }); ended = true; input.disabled = true; finish.textContent = '上传已完成'; message('上传已结束，可以关闭此页面。'); }
    catch (error) { message(error.message, true); finish.disabled = false; }
    finally { busy = false; }
  });
} else {
const status = document.querySelector('#status');
const upload = document.querySelector('#upload');
const reconnect = document.querySelector('#reconnect');
const inputs = [...document.querySelectorAll('input[type=file]')];
const progress = document.querySelector('progress');
if (/MicroMessenger/i.test(navigator.userAgent)) document.querySelector('#wechat-hint').hidden = false;
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('').replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
let uploadId = null;
let file = null;
let original = null;
let originalUrl = null;
let cropper = null;
let cropRevision = 0;
let previewRequest = 0;
let cropReady = false;
let fileRevision = -1;
const cropArea = document.querySelector('#crop-area');
const cropImage = document.querySelector('#crop-image');
const cropEditor = document.querySelector('#crop-editor');
const cropResult = document.querySelector('#crop-result');
const cropResultImage = document.querySelector('#crop-result-image');
const cropButton = document.querySelector('#crop-confirm');
const editButton = document.querySelector('#recrop');
let cropMode = 'edit';
function setCropMode(mode) {
  cropMode = mode;
  const editing = mode === 'edit';
  cropEditor.hidden = !editing;
  cropResult.hidden = editing;
  cropButton.hidden = !editing;
  editButton.hidden = editing;
  document.querySelector('#rotate').hidden = !editing;
  cropButton.querySelector('span').textContent = file ? '重新预览' : '预览结果';
  updateUploadAvailability();
  document.querySelector('#workspace-hint').textContent = editing
    ? '拖动框内移动，拖动八个控制点调整；双指缩放图片。'
    : '请确认题目内容清晰完整；返回编辑可继续调整。';
}
function updateUploadAvailability() {
  const area = cropReady && cropper ? cropper.getData() : null;
  upload.disabled = !original || !area || area.width < 20 || area.height < 20 || !connected || uploading || complete;
}
function startCrop() {
  if (cropper) { setCropMode('edit'); return; }
  file = null; uploadId = null; cropReady = false; upload.disabled = true;
  cropArea.hidden = false;
  document.body.classList.add('crop-active');
  cropImage.src = originalUrl;
  cropper = new Cropper(cropImage, {
    viewMode: 1, dragMode: 'move', cropBoxMovable: true, cropBoxResizable: true,
    autoCropArea: 0.82, aspectRatio: NaN, responsive: true, checkOrientation: true,
    zoomOnTouch: true, zoomOnWheel: false, toggleDragModeOnDblclick: false,
    minCropBoxWidth: 36, minCropBoxHeight: 36,
    ready() { cropReady = true; setCropMode('edit'); },
    crop() {
      cropRevision++;
      if (cropMode === 'edit' && file) {
        file = null; uploadId = null; fileRevision = -1;
        if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
      }
      updateUploadAvailability();
    },
  });
}
document.querySelector('#rotate').addEventListener('click', () => cropper?.rotate(90));
editButton.addEventListener('click', () => { if (cropper) setCropMode('edit'); });
document.querySelector('#crop-cancel').addEventListener('click', () => {
  if (!window.confirm('重新选择图片会丢弃当前裁剪范围，是否继续？')) return;
  cropper?.destroy(); cropper = null; cropArea.hidden = true; original = null; file = null; uploadId = null;
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  originalUrl = null; document.body.classList.remove('crop-active');
  document.querySelector('.choices').hidden = false;
  message('请选择或拍摄另一张图片。');
});
async function exportCrop(isCurrent = () => true) {
  if (!cropper || !original || !cropReady) throw new Error('图片尚未准备完成，请稍候。');
  const revision = cropRevision;
  const source = cropper;
  if (file && fileRevision === revision) return file;
  const canvas = cropper.getCroppedCanvas({ maxWidth: 3000, maxHeight: 3000, fillColor: original.type === 'image/jpeg' ? '#fff' : 'transparent' });
  if (!canvas || canvas.width < 20 || canvas.height < 20) throw new Error('裁剪范围太小，请重新调整。');
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, original.type || 'image/jpeg', 0.92));
  if (source !== cropper || revision !== cropRevision || !isCurrent()) throw new Error('裁剪范围已改变，请重试。');
  if (!blob || blob.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('裁剪结果过大或格式不受支持，请调整后重试。');
  file = new File([blob], 'cropped-question', { type: blob.type });
  fileRevision = revision;
  uploadId = newId();
  return file;
}
cropButton.addEventListener('click', async () => {
  if (!cropper || !original || uploading) return;
  const request = ++previewRequest;
  try {
    const cropped = await exportCrop(() => request === previewRequest && !uploading);
    if (request !== previewRequest || uploading) return;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(cropped);
    cropResultImage.src = objectUrl;
    setCropMode('preview');
    message('请检查裁剪结果，确认后上传。');
  } catch (error) { if (request === previewRequest && !uploading) message(error.message, true); }
});
let objectUrl = null;
let connected = false;
let connecting = false;
let uploading = false;
let complete = false;
let uploaded = false;
let delivered = false;
let deliveryId = null;
let deliveryTimer = null;
let watchingDelivery = false;
let finishing = false;
let finished = false;
const headers = { Authorization: `Bearer ${token}` };
function message(value, error = false) { status.textContent = value; status.classList.toggle('error', error); }
function stopDeliveryWatch() {
  watchingDelivery = false;
  if (deliveryTimer) clearTimeout(deliveryTimer);
  deliveryTimer = null;
}
function markFinished() {
  complete = true;
  connected = false;
  uploading = false;
  stopDeliveryWatch();
  upload.disabled = true;
  inputs.forEach((input) => { input.disabled = true; });
  document.querySelector('#next').hidden = true;
  document.querySelector('#reuse').hidden = true;
  const finishButton = document.querySelector('#finish');
  finishButton.textContent = '上传已完成';
  finishButton.disabled = true;
  message('上传已完成，可以关闭此页面。');
}
// 上传成功只代表图片到达电脑端服务；再用手机令牌确认电脑是否已取走这张图。
function watchDelivery(id) {
  stopDeliveryWatch();
  deliveryId = id;
  watchingDelivery = true;
  const poll = async () => {
    if (!watchingDelivery || finished) return;
    try {
      const response = await fetch('/functions/v1/app/api/mobile-upload/connect', { method: 'POST', headers, cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!watchingDelivery) return;
      if (response.status === 410) {
        stopDeliveryWatch();
        message('图片已上传；上传会话已过期或结束，请以电脑端预览为准。');
        return;
      }
      if (!response.ok) throw new Error(data.error || '状态未知');
      if (Array.isArray(data.images) && !data.images.includes(id)) {
        stopDeliveryWatch();
        delivered = true;
        message('电脑已接收图片，可以继续添加或结束上传。');
        return;
      }
      message('图片已上传，正在等待电脑接收…');
      deliveryTimer = setTimeout(poll, 1500);
    } catch {
      if (!watchingDelivery) return;
      deliveryTimer = setTimeout(poll, 3000);
    }
  };
  deliveryTimer = setTimeout(poll, 600);
}
async function connect() {
  if (connecting || uploading || complete) return;
  if (!token) { message('页面已刷新或链接无效，请返回电脑重新扫码；如二维码已失效，请重新生成。', true); return; }
  connecting = true;
  connected = false;
  upload.disabled = true;
  reconnect.hidden = true;
  message('正在连接电脑…');
  try {
    const response = await fetch('/functions/v1/app/api/mobile-upload/connect', { method: 'POST', headers, cache: 'no-store' });
    const data = await response.json();
    if (response.status === 410) {
      connected = false;
      reconnect.hidden = true;
      message('上传会话已过期，请在电脑端重新生成二维码。', true);
      return;
    }
    if (!response.ok) throw new Error(data.error || '连接失败，请重试。');
    document.querySelector('#upload-count').textContent = `本次已上传 ${data.count || 0} 道题`;
    if (data.state === 'finished') {
      markFinished();
      return;
    }
    if (data.state === 'uploading') {
      reconnect.hidden = false;
      message('图片正在上传，请稍候再重新连接。');
      return;
    }
    connected = true;
    updateUploadAvailability();
    message(original ? '已连接电脑，调整裁剪范围后即可上传。' : '已连接电脑，请选择图片。');
  } catch (error) {
    reconnect.hidden = false;
    message(error.message || '连接失败，请检查网络后重新连接。', true);
  } finally { connecting = false; }
}
reconnect.addEventListener('click', connect);
// A page restored from the back-forward cache may outlive its server session.
window.addEventListener('pageshow', (event) => { if (event.persisted && !complete) connect(); });
inputs.forEach((input) => input.addEventListener('change', () => {
  const selected = input.files?.[0];
  if (!selected || complete) return;
  file = null;
  uploadId = null;
  upload.disabled = true;
  cropper?.destroy(); cropper = null;
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  input.value = '';
  if (selected.type && !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) { message('请选择 JPEG、PNG 或 WebP 图片。', true); return; }
  if (selected.size > 30 * 1024 * 1024) { message('原始照片不能超过 30 MB，请重新选择。', true); return; }
  original = selected;
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  originalUrl = URL.createObjectURL(selected);
  progress.hidden = true;
  document.querySelector('.choices').hidden = true;
  startCrop();
  message('请调整裁剪范围，可直接上传或先预览。');
}));
upload.addEventListener('click', async () => {
  if (!original || !cropper || !cropReady || !connected || complete || uploading) return;
  uploading = true;
  previewRequest++;
  stopDeliveryWatch();
  deliveryId = null;
  upload.disabled = true;
  cropArea.querySelectorAll('button').forEach((button) => { button.disabled = true; });
  cropper.disable();
  inputs.forEach((input) => { input.disabled = true; });
  progress.value = 0; progress.hidden = false;
  message('正在处理图片…');
  function failed(text, sessionInvalid = false) {
    uploading = false;
    cropper?.enable();
    cropArea.querySelectorAll('button').forEach((button) => { button.disabled = false; });
    if (sessionInvalid) { connected = false; reconnect.hidden = true; }
    inputs.forEach((input) => { input.disabled = false; });
    updateUploadAvailability();
    message(text, true);
  }
  try { await exportCrop(); } catch (error) { failed(error.message || '图片处理失败，请重试。'); return; }
  const sentId = uploadId;
  message('正在上传…');
  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/functions/v1/app/api/mobile-upload/image');
  xhr.setRequestHeader('Authorization', `Bearer ${token}`);
  xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
  xhr.setRequestHeader('X-Upload-Id', uploadId);
  xhr.upload.onprogress = (event) => { if (event.lengthComputable) { progress.value = event.loaded / event.total * 100; message(`正在上传 ${Math.round(progress.value)}%`); } };
  xhr.onload = () => {
    let data = {}; try { data = JSON.parse(xhr.responseText); } catch {}
    if (xhr.status >= 200 && xhr.status < 300) {
      uploading = false; progress.value = 100; uploaded = true;
      message('图片已上传，正在等待电脑接收…');
      cropArea.querySelectorAll('button').forEach((button) => { button.disabled = false; });
      document.querySelector('#upload-count').textContent = `本次已上传 ${data.count} 道题`;
      const thumb = document.createElement('img'); thumb.src = URL.createObjectURL(file); thumb.alt = '已上传题目'; document.querySelector('#thumbnails').append(thumb);
      cropper?.destroy(); cropper = null; cropArea.hidden = true;
      document.body.classList.remove('crop-active');
      document.querySelector('#next').hidden = false; document.querySelector('#reuse').hidden = false;
      watchDelivery(sentId);
    } else {
      failed(data.error || '上传失败，请重新选择图片或重试。', xhr.status === 410);
      if (xhr.status === 409) { connected = false; upload.disabled = true; reconnect.hidden = false; }
    }
  };
  xhr.onerror = () => failed('网络连接失败，请重新选择图片或重试。');
  xhr.onabort = () => failed('上传中断，请重新选择图片或重试。');
  xhr.send(file);
});
document.querySelector('#next').addEventListener('click', () => {
  if (complete || finished) return;
  stopDeliveryWatch();
  deliveryId = null;
  file = null; uploadId = null; progress.hidden = true;
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  if (originalUrl) { URL.revokeObjectURL(originalUrl); originalUrl = null; }
  original = null;
  document.querySelector('#next').hidden = true; document.querySelector('#reuse').hidden = true;
  document.querySelector('.choices').hidden = false;
  inputs.forEach((input) => { input.disabled = false; });
  message('请拍摄或选择下一道题。');
});
document.querySelector('#reuse').addEventListener('click', () => {
  if (complete || finished) return;
  if (!original) { message('原始图片已清理，请拍摄或选择一张图片。', true); return; }
  document.querySelector('#next').hidden = true; document.querySelector('#reuse').hidden = true;
  progress.hidden = true; cropArea.hidden = false; document.body.classList.add('crop-active');
  startCrop(); message('请裁剪下一道题。');
});
document.querySelector('#finish').addEventListener('click', async () => {
  if (uploading || finishing || finished) return;
  finishing = true;
  const finishButton = document.querySelector('#finish');
  finishButton.disabled = true;
  try {
    const response = await fetch('/functions/v1/app/api/mobile-upload/finish', { method: 'POST', headers, cache: 'no-store' });
    if (response.status === 410) {
      finished = true;
      markFinished();
      message(uploaded ? '上传会话已过期，已上传的图片请以电脑端显示为准。' : '上传会话已过期，请在电脑端重新生成二维码。', !uploaded);
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    finished = true;
    markFinished();
  } catch {
    message(uploaded
      ? '图片已上传；结束请求未送达，可直接关闭此页面。'
      : '结束上传失败，请检查网络后重试。', !uploaded);
  } finally {
    finishing = false;
    finishButton.disabled = finished;
  }
});
connect();
}

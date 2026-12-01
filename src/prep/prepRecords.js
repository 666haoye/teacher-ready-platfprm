import { checkDimensionConsistency, parseSceneResponse } from '../ui/sceneContract.js';

const DB_NAME = 'physics-lab-prep';
const DB_VERSION = 2;
const FILE_FORMAT = 'physics-lab-prep';
const FILE_VERSION = 1;
const RECORDS = 'records';
const SUMMARIES = 'summaries';
const TASKS = 'tasks';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
let connection;

const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && !!value.trim();
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const arrayOf = (value, check) => Array.isArray(value) && value.every(check);
const strings = (value, keys) => object(value) && keys.every(key => typeof value[key] === 'string');
const validSpeed = value => Number.isFinite(value) && value >= 0.25 && value <= 2;

export function newPrepId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function openDatabase() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(SUMMARIES)) db.createObjectStore(SUMMARIES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(TASKS)) db.createObjectStore(TASKS, { keyPath: 'taskId' });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('备课数据库正在被其他标签页使用，请关闭其他工作台后重试。'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = db.onclose = () => {
        db.close();
        connection = null;
      };
      resolve(db);
    };
  }).catch(error => {
    connection = null;
    throw error;
  });
  return connection;
}

export function listPrepTasks() {
  return transact(TASKS, 'readonly', (tx, done) => {
    const request = tx.objectStore(TASKS).getAll();
    request.onsuccess = () => done(request.result);
  });
}

function changePrepTask(taskId, previous, change) {
  return transact(TASKS, 'readwrite', (tx, done, fail) => {
    const store = tx.objectStore(TASKS);
    const request = store.get(taskId);
    request.onsuccess = () => {
      if ((request.result?.revision ?? null) !== previous) {
        fail(new Error('这道题已在其他标签页修改或删除。请重新打开工作台。'));
        return;
      }
      try { change(store); } catch (error) { fail(error); }
    };
  });
}

export function writePrepTask(task, previous) {
  return changePrepTask(task.taskId, previous, store => store.put(task));
}

export function deletePrepTask(taskId, previous) {
  return changePrepTask(taskId, previous, store => store.delete(taskId));
}

async function transact(stores, mode, work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    let result;
    let problem;
    const fail = error => {
      problem = error;
      transaction.abort();
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(problem || transaction.error || new Error('数据库操作已取消。'));
    try {
      work(transaction, value => { result = value; }, fail);
    } catch (error) {
      fail(error);
    }
  });
}

function summaryOf({ id, title, createdAt, modifiedAt, demo, confirmed }) {
  return {
    id, title, createdAt, modifiedAt,
    questionText: confirmed.questionText || confirmed.description || '',
    kind: demo.kind,
    dimension: demo.dimension,
    name: demo.kind === 'model' ? demo.modelName : demo.sceneMetadata?.title || '',
  };
}

export function listPrepRecords() {
  return transact(SUMMARIES, 'readonly', (tx, done) => {
    const request = tx.objectStore(SUMMARIES).getAll();
    request.onsuccess = () => done(request.result.sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt)));
  });
}

export function readPrepRecord(id) {
  return transact(RECORDS, 'readonly', (tx, done) => {
    const request = tx.objectStore(RECORDS).get(id);
    request.onsuccess = () => done(request.result);
  });
}

function writeRecord(record, previous = null) {
  return transact([RECORDS, SUMMARIES], 'readwrite', (tx, done, fail) => {
    const records = tx.objectStore(RECORDS);
    const summaries = tx.objectStore(SUMMARIES);
    const write = () => {
      if (previous) {
        records.put(record);
        summaries.put(summaryOf(record));
      } else {
        records.add(record);
        summaries.add(summaryOf(record));
      }
      done(record);
    };
    if (!previous) {
      write();
      return;
    }
    const request = summaries.get(record.id);
    request.onsuccess = () => {
      if (request.result?.modifiedAt !== previous.modifiedAt) {
        fail(new Error('这条记录已在其他页面修改或删除。请重新打开最新记录，或将当前内容另存为新记录。'));
        return;
      }
      try { write(); } catch (error) { fail(error); }
    };
  });
}

export function savePrepRecord(content, previous) {
  const time = new Date(Math.max(Date.now(), previous ? Date.parse(previous.modifiedAt) + 1 : 0)).toISOString();
  const record = {
    ...content,
    id: previous?.id || newPrepId(),
    createdAt: previous?.createdAt || time,
    modifiedAt: time,
  };
  validatePrepRecord(record);
  return writeRecord(record, previous);
}

export function deletePrepRecord(id) {
  return transact([RECORDS, SUMMARIES], 'readwrite', tx => {
    tx.objectStore(RECORDS).delete(id);
    tx.objectStore(SUMMARIES).delete(id);
  });
}

function validFields(value, editable) {
  return object(value) &&
    arrayOf(value.quantities, q => {
      if (!strings(q, ['context']) || typeof q.value !== 'string') return false;
      return ['symbol', 'unit'].every(key => typeof q[key] === 'string' || (!editable && q[key] === null));
    }) &&
    arrayOf(value.objects, item => strings(item, ['name', 'context'])) &&
    ['motionConditions', 'geometryRelations'].every(key =>
      arrayOf(value[key], item => strings(item, ['text']) && arrayOf(item.keywords, word => typeof word === 'string')));
}

export function validatePrepRecord(record) {
  if (!object(record) || typeof record.id !== 'string' || !/^[a-z0-9-]{16,80}$/i.test(record.id) ||
      !nonempty(record.title) || record.title.length > 120 || !date(record.createdAt) || !date(record.modifiedAt) ||
      Date.parse(record.modifiedAt) < Date.parse(record.createdAt)) {
    throw new Error('备课记录的标题、编号或时间无效。');
  }
  const image = record.image;
  if (image != null && (!object(image) || !strings(image, ['name', 'source']) || !(image.blob instanceof Blob) ||
      !IMAGE_TYPES.includes(image.blob.type) || !image.blob.size || image.blob.size > MAX_IMAGE_BYTES)) {
    throw new Error('备课记录缺少有效的题目图片。');
  }
  const { recognition, original, draft, confirmed, demo } = record;
  const description = record.description ?? confirmed?.description ?? '';
  if (typeof description !== 'string' || (record.description != null && confirmed?.description !== record.description)) {
    throw new Error('备课记录的文字描述无效。');
  }
  if (recognition != null && (!image || !object(recognition) || !nonempty(recognition.questionText) ||
      (!object(recognition.raw) && typeof recognition.raw !== 'string') ||
      (recognition.httpStatus != null && !Number.isInteger(recognition.httpStatus)) ||
      (recognition.runId != null && typeof recognition.runId !== 'string' && !Number.isFinite(recognition.runId)) ||
      !object(original) || original.rawQuestion !== recognition.questionText ||
      !validFields(original.structured, false) || !strings(original.structured.questionText, ['raw', 'normalized']) ||
      !arrayOf(original.structured.units, unit => typeof unit === 'string'))) {
    throw new Error('备课记录的识图结果无效。');
  }
  if (recognition == null && original != null) throw new Error('识图原文缺少对应的识图结果。');
  if (!validFields(draft, true) || typeof draft.questionText !== 'string' ||
      !object(confirmed) || confirmed.questionText !== draft.questionText || !validFields(confirmed.structured, true) ||
      (!nonempty(confirmed.questionText) && !nonempty(description)) ||
      !arrayOf(confirmed.structured.units, unit => typeof unit === 'string') || !date(confirmed.source?.confirmedAt) ||
      typeof confirmed.source?.edited !== 'boolean' || confirmed.source.recognizedQuestionText !== (original?.rawQuestion || '')) {
    throw new Error('备课记录缺少有效的输入或教师确认快照。');
  }
  if (!object(demo) || !['2D', '3D'].includes(demo.dimension) || !validSpeed(demo.speed)) {
    throw new Error('备课记录缺少有效的演示类型或速度设置。');
  }
  if (demo.kind === 'model' && demo.dimension === '3D' && nonempty(demo.modelId) && nonempty(demo.modelName) &&
      object(demo.parameters) && Object.values(demo.parameters).every(value =>
        typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) &&
      object(demo.viewOptions) && Object.values(demo.viewOptions).every(value => typeof value === 'boolean')) return;
  if (demo.kind === 'ai' && nonempty(demo.sceneCode) &&
      (demo.cameraMode === null || nonempty(demo.cameraMode)) &&
      (demo.generation === null || (object(demo.generation) &&
        ['requestedModel', 'model'].every(key => demo.generation[key] == null || typeof demo.generation[key] === 'string') &&
        (demo.generation.httpStatus == null || Number.isInteger(demo.generation.httpStatus))))) {
    const input = demo.sceneMetadata === null ? demo.sceneCode : JSON.stringify({
      sceneCode: demo.sceneCode, sceneMetadata: demo.sceneMetadata,
    });
    parseSceneResponse(input);
    if (demo.localAsset != null && (!object(demo.localAsset) || !/^\/experiments\/[a-z0-9_-]+\.html$/i.test(String(demo.localAsset.htmlUrl ?? '')))) {
      throw new Error('备课记录的本地模型信息无效。');
    }
    const consistency = checkDimensionConsistency(demo.sceneCode, demo.dimension);
    if (consistency.status === 'mismatch' && !demo.localAsset) throw new Error('备课文件的演示类型与场景代码不一致。');
    return;
  }
  throw new Error('备课记录缺少已有模型配置或完整的 AI 场景。');
}

export async function exportPrepRecord(record) {
  let image = null;
  if (record.image) {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(record.image.blob);
    });
    image = { name: record.image.name, source: record.image.source, dataUrl };
  }
  const file = new Blob([JSON.stringify({
    format: FILE_FORMAT, version: FILE_VERSION, record: { ...record, image },
  })], { type: 'application/json' });
  if (file.size > MAX_FILE_BYTES) throw new Error('备课文件超过 64 MB，无法导出为可重新导入的文件。');
  return file;
}

export async function parsePrepFile(file) {
  if (file.size > MAX_FILE_BYTES) throw new Error('备课文件不能超过 64 MB。');
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { throw new Error('文件不是有效的备课 JSON。'); }
  if (data?.format !== FILE_FORMAT) throw new Error('请选择从教师备课工作台导出的备课文件。');
  if (data.version !== FILE_VERSION) throw new Error('当前工作台不支持此备课文件版本。');
  const { record } = data;
  const image = record?.image;
  if (image == null) {
    validatePrepRecord(record);
    return record;
  }
  const match = typeof image?.dataUrl === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image.dataUrl);
  if (!match || match[2].length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) throw new Error('文件中的题目图片格式无效或超过 10 MB。');
  let blob;
  try {
    const binary = atob(match[2]);
    const signatures = { 'image/jpeg': /^\xff\xd8\xff/, 'image/png': /^\x89PNG\r\n\x1a\n/, 'image/webp': /^RIFF[\s\S]{4}WEBP/ };
    if (!signatures[match[1]].test(binary)) throw new Error('图片格式不符');
    blob = new Blob([Uint8Array.from(binary, char => char.charCodeAt(0))], { type: match[1] });
  } catch { throw new Error('文件中的题目图片已损坏。'); }
  const content = { ...record, image: { name: image.name, source: image.source, blob } };
  validatePrepRecord(content);
  try {
    const bitmap = await createImageBitmap(blob);
    bitmap.close();
  } catch { throw new Error('文件中的题目图片无法打开。'); }
  return content;
}

export function importPrepRecord(record, copy = false) {
  return writeRecord(copy ? { ...record, id: newPrepId() } : record);
}

export function prepStorageError(error) {
  if (error.name === 'QuotaExceededError') return '浏览器存储空间不足。请导出备份后清理不需要的记录，再重试。';
  if (['SecurityError', 'InvalidStateError', 'NotAllowedError'].includes(error.name)) {
    return '浏览器未允许使用本地备课数据库，请检查站点的存储设置后重试。';
  }
  if (error.name === 'VersionError') return '本地备课数据库来自更新版本，请使用对应版本的工作台打开。';
  return error.message || '本地备课数据库暂时无法访问。';
}

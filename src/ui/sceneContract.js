// 场景生成契约的唯一实现：把模型返回的 JSON / HTML-only 内容解析成
// { sceneMetadata, sceneCode }，并检查 2D/3D 相机证据。
// AiDemo、Q2.2 测试页与教师备课页都从这里导入，不再各自复制。

const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const htmlWrapper = (code) => /^\s*(?:<!doctype\s+html\b|<html\b)/i.test(code) && /<\/html\s*>\s*$/i.test(code);

export function parseSceneResponse(content) {
  if (typeof content !== 'string' || !content.trim()) throw new Error('模型返回内容为空');
  const clean = content.trim().replace(/^```(?:json|html)?\s*/i, '').replace(/\s*```\s*$/, '');
  if (/^<!doctype\s+html\b|^<html\b/i.test(clean)) {
    if (!htmlWrapper(clean)) throw new Error('返回内容不是完整的 HTML 场景');
    return { sceneMetadata: null, sceneCode: clean, legacyHtmlOnly: true };
  }
  let result;
  try {
    result = JSON.parse(clean);
  } catch {
    throw new Error('生成结果不是有效 JSON（可能被截断或夹带解释文字）');
  }
  const metadata = result?.sceneMetadata;
  const bounds = metadata?.presentationBounds;
  if (!metadata || typeof metadata.title !== 'string' || !metadata.title.trim() ||
      !Array.isArray(metadata.objects) || !metadata.objects.every((value) => typeof value === 'string') ||
      !Array.isArray(metadata.parameters) || !metadata.parameters.every((item) => item && typeof item.name === 'string' && typeof item.value === 'string') ||
      typeof metadata.description !== 'string' || !vector(bounds?.min) || !vector(bounds?.max) ||
      bounds.min.some((value, index) => value >= bounds.max[index]) ||
      typeof result.sceneCode !== 'string' || !htmlWrapper(result.sceneCode)) {
    throw new Error('生成结果缺少有效的 sceneMetadata 或完整 HTML sceneCode');
  }
  return { sceneMetadata: metadata, sceneCode: result.sceneCode, legacyHtmlOnly: false };
}

export function inspectSceneCode(sceneCode) {
  const code = String(sceneCode ?? '');
  return {
    bytes: new TextEncoder().encode(code).length,
    hasDoctype: /<!doctype\s+html/i.test(code),
    hasHtml: /<html[\s>]/i.test(code) && /<\/html\s*>/i.test(code),
    hasScript: /<script[\s>]/i.test(code),
    importCount: (code.match(/<script[^>]+src=/gi) || []).length,
    threeVersion: (code.match(/three@([0-9.]+)/i) || [])[1] || null,
  };
}

export function detectDimensionEvidence(sceneCode) {
  const code = String(sceneCode ?? '');
  const orthographic = /OrthographicCamera/.test(code);
  const perspective = /PerspectiveCamera/.test(code);
  const orbitControls = /OrbitControls/.test(code);
  const rotationDisabled = /enableRotate\s*=\s*false/.test(code);
  let detected = 'unknown';
  if (orthographic && !perspective) detected = '2D';
  else if (perspective && !orthographic) detected = '3D';
  else if (orthographic && perspective) detected = 'mixed';
  return { orthographic, perspective, orbitControls, rotationDisabled, detected };
}

export function checkDimensionConsistency(sceneCode, dimension) {
  const evidence = detectDimensionEvidence(sceneCode);
  if (evidence.detected === 'unknown') {
    return { status: 'warn', message: '代码中未找到 OrthographicCamera / PerspectiveCamera，无法判定演示类型，需人工查看预览。', evidence };
  }
  if (evidence.detected === 'mixed') {
    return { status: 'warn', message: '代码同时出现正交与透视相机，类型判定不唯一，需人工确认预览实际使用的主相机。', evidence };
  }
  if (evidence.detected !== dimension) {
    return {
      status: 'mismatch',
      message: `教师选择 ${dimension}，但代码主相机特征偏向 ${evidence.detected}（正交=${evidence.orthographic}，透视=${evidence.perspective}）。请人工核对，未替换或改写模型代码。`,
      evidence,
    };
  }
  if (dimension === '2D' && !evidence.rotationDisabled) {
    return { status: 'warn', message: '代码使用正交相机，但未显式关闭 OrbitControls 旋转（enableRotate = false），2D 视角可能被旋转。', evidence };
  }
  if (dimension === '3D' && !evidence.orbitControls) {
    return { status: 'warn', message: '代码使用透视相机，但未找到 OrbitControls，3D 交互可能不可用。', evidence };
  }
  return {
    status: 'ok',
    message: dimension === '2D'
      ? '检测到正交相机且已关闭旋转，与教师选择的 2D 一致。'
      : '检测到透视相机与 OrbitControls，与教师选择的 3D 一致。',
    evidence,
  };
}

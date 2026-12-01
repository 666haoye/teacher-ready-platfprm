// 节点 4：纯代码静态体检（不调用大模型，毫秒级）
// 与前端 src/ui/sceneContract.js、src/prep/modelReferences.js、src/prep/htmlExport.js 严格对齐，
// 确保生成出的 HTML 既能通过沙盒首帧渲染，又能 100% 离线独立导出。

const ALLOWED_THREE_SRC = /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/(?:build\/three\.min\.js|examples\/js\/controls\/OrbitControls\.js)$/i;
const FORBIDDEN_RUNTIME_RE = /\b(?:fetch|importScripts|WebSocket|EventSource|XMLHttpRequest)\s*\(|\bimport\s*\(|@import\b|url\s*\(\s*['"]?(?:https?:|\/\/)/i;
const FORBIDDEN_PROJECT_RE = /\b(?:startPhysicsPrepModel|PhysicsLab|prep-model-runtime)\b|(?:^|[/"'])src\/models\//m;
// 非电磁学（浮玉桥宣纸暖阳风）严禁出现的典型深蓝/深黑冷科技背景色（不拦截墨绿 #163830）
const TECH_DARK_HEX_RE = /(?:#|0x)(?:0f1a2e|0b1220|0a1128|0f172a|0d1117|111827|162647|020617|08111f|0c1426)\b/gi;
const TECH_DARK_BODY_BG_RE = /(?:html|body|:root)\s*\{[^}]*background(?:-color)?\s*:\s*(?:#000(?:000)?\b|#0[0-9a-f]{5}\b|#1[0-2][0-9a-f]{4}\b|rgb\(\s*(?:[0-9]|1[0-9]|2[0-5])\s*,\s*(?:[0-9]|1[0-9]|2[0-5])\s*,\s*(?:[0-9]|[1-4][0-9])\s*\))/i;
const TECH_DARK_THREE_BG_RE = /(?:scene\.background\s*=\s*new\s+THREE\.Color|setClearColor)\s*\(\s*(?:0x0[0-9a-f]{5}|0x1[0-2][0-9a-f]{4}|['"]#0[0-9a-f]{5}['"]|['"]#000(?:000)?['"])\s*[,)]/i;

function isVector3(value) {
  return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

function hasFullHtmlWrapper(code) {
  return /^\s*(?:<!doctype\s+html\b|<html\b)/i.test(code) && /<\/html\s*>\s*$/i.test(code);
}

/**
 * 容错提取模型返回的 JSON（允许剥离 Markdown 围栏或前后少量杂质）。
 */
export function parseRawScenePayload(rawContent) {
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    return { ok: false, error: '模型返回内容为空' };
  }
  let clean = rawContent.trim();
  clean = clean.replace(/^```(?:json|html)?\s*/i, '').replace(/\s*```\s*$/, '').trim();

  if (/^<!doctype\s+html\b|^<html\b/i.test(clean)) {
    if (!hasFullHtmlWrapper(clean)) {
      return { ok: false, error: '返回 HTML 不完整（缺少 </html> 闭合标签）' };
    }
    return {
      ok: true,
      sceneMetadata: {
        title: '物理交互演示',
        objects: ['物理对象'],
        parameters: [],
        description: '',
        presentationBounds: { min: [-6, -2, -4], max: [6, 6, 4] },
      },
      sceneCode: clean,
      legacyHtmlOnly: true,
    };
  }

  let jsonText = clean;
  if (!jsonText.startsWith('{')) {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    return { ok: false, error: `生成结果不是合法 JSON（${error.message}）` };
  }

  const metadata = parsed?.sceneMetadata;
  const sceneCode = parsed?.sceneCode;
  if (!metadata || typeof metadata !== 'object' || typeof sceneCode !== 'string') {
    return { ok: false, error: 'JSON 缺少 sceneMetadata 或 sceneCode 字符串字段' };
  }

  const bounds = metadata.presentationBounds;
  const safeBounds = bounds && isVector3(bounds.min) && isVector3(bounds.max) && bounds.min.every((v, i) => v < bounds.max[i])
    ? bounds
    : { min: [-6, -2, -4], max: [6, 6, 4] };

  const normalizedMetadata = {
    title: typeof metadata.title === 'string' && metadata.title.trim() ? metadata.title.trim().slice(0, 20) : '物理交互演示',
    objects: Array.isArray(metadata.objects) && metadata.objects.every((v) => typeof v === 'string') && metadata.objects.length
      ? metadata.objects.slice(0, 12)
      : ['主要物理对象'],
    parameters: Array.isArray(metadata.parameters)
      ? metadata.parameters
        .filter((item) => item && typeof item.name === 'string' && item.value !== undefined)
        .map((item) => ({ name: String(item.name), value: String(item.value) }))
      : [],
    description: typeof metadata.description === 'string' ? metadata.description.trim().slice(0, 30) : '',
    presentationBounds: safeBounds,
  };

  return {
    ok: true,
    sceneMetadata: normalizedMetadata,
    sceneCode: sceneCode.trim(),
    legacyHtmlOnly: false,
  };
}

/**
 * 静态扫描 HTML 场景代码（结构、依赖、维度相机、离线导出兼容性、内联 JS 语法检查、暖色主题防跑偏）。
 */
export function validateSceneHtml(sceneCode, dimension = '3D', options = {}) {
  const errors = [];
  const warnings = [];
  const code = String(sceneCode ?? '');

  if (!hasFullHtmlWrapper(code)) {
    errors.push('sceneCode 不是完整 HTML 文档（需包含 <!doctype html> / <html> ... </html>）');
  }
  if (!/<script[\s>]/i.test(code)) {
    errors.push('sceneCode 缺少 <script> 执行脚本');
  }
  if (/<script[^>]+type\s*=\s*['"]?module['"]?/i.test(code)) {
    errors.push('禁止使用 <script type="module">，必须使用普通 <script> 引入 Three.js r128');
  }
  if (/<(?:link[^>]+href=|iframe\b|object\b|embed\b)/i.test(code)) {
    errors.push('禁止包含 <link href>、<iframe>、<object> 或 <embed> 外部资源标签');
  }
  if (FORBIDDEN_PROJECT_RE.test(code)) {
    errors.push('禁止引用项目内部沙盒或 src/models/ 模块');
  }

  const scriptTagRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let hasThreeMin = false;
  let hasOrbitControls = false;
  let inlineScriptIndex = 0;
  let match;

  while ((match = scriptTagRe.exec(code)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const srcMatch = attrs.match(/\bsrc\s*=\s*['"]([^'"]+)['"]/i);
    if (srcMatch) {
      const src = srcMatch[1].trim();
      if (!ALLOWED_THREE_SRC.test(src)) {
        errors.push(`外部脚本不受支持（无法离线导出）：${src}`);
      } else {
        if (/three\.min\.js$/i.test(src)) hasThreeMin = true;
        if (/OrbitControls\.js$/i.test(src)) hasOrbitControls = true;
      }
      continue;
    }

    inlineScriptIndex += 1;
    if (FORBIDDEN_RUNTIME_RE.test(body)) {
      errors.push(`第 ${inlineScriptIndex} 段内联脚本含运行时网络请求（fetch/import/XHR/@import），无法离线导出`);
    }
    if (body.trim()) {
      try {
        // 仅做 ECMAScript 语法编译检查，不执行代码
        // eslint-disable-next-line no-new-func
        new Function(body);
      } catch (syntaxError) {
        errors.push(`第 ${inlineScriptIndex} 段内联 JS 存在语法错误：${syntaxError.message}`);
      }
    }
  }

  if (!hasThreeMin) {
    errors.push('缺少 Three.js r128 依赖脚本：https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js');
  }
  if (!hasOrbitControls && dimension === '3D') {
    warnings.push('建议引入 OrbitControls.js 以支持 3D 旋转缩放');
  }

  const hasOrtho = /\bOrthographicCamera\b/.test(code);
  const hasPersp = /\bPerspectiveCamera\b/.test(code);
  const hasOrbitRef = /\bOrbitControls\b/.test(code);
  const hasRotateDisabled = /enableRotate\s*=\s*false/.test(code);

  if (dimension === '2D') {
    if (!hasOrtho || hasPersp) {
      errors.push('教师选择了 2D 演示，必须仅使用 THREE.OrthographicCamera，不得出现 PerspectiveCamera');
    }
    if (!hasRotateDisabled) {
      errors.push('2D 演示必须显式设置 controls.enableRotate = false 防止误旋转');
    }
  } else {
    if (!hasPersp || hasOrtho) {
      errors.push('教师选择了 3D 演示，必须仅使用 THREE.PerspectiveCamera，不得混用 OrthographicCamera');
    }
    if (!hasOrbitRef) {
      errors.push('3D 演示必须使用 THREE.OrbitControls 支持旋转、缩放和平移');
    }
  }

  if (!/\brequestAnimationFrame\b/.test(code)) {
    warnings.push('未检测到 requestAnimationFrame 动画循环');
  }
  if (/(?::|=)\s*(?:NaN|Infinity)\b/.test(code)) {
    errors.push('代码中出现非法字面量 NaN 或 Infinity');
  }

  // 非电磁学科（浮玉桥宣纸暖阳风）防跑偏体检：拦截深蓝/深黑冷科技背景色
  const enforceWarmTheme = options?.themeId === 'guizhou-craft'
    || options?.themeId === 'guizhou-warm'
    || (options?.allowGuizhouStyle === true && options?.themeId !== 'academic-blue');
  if (enforceWarmTheme) {
    const techHexHits = [...new Set((code.match(TECH_DARK_HEX_RE) || []).map((v) => v.toLowerCase()))];
    const hasDarkBodyBg = TECH_DARK_BODY_BG_RE.test(code);
    const hasDarkThreeBg = TECH_DARK_THREE_BG_RE.test(code);
    if (techHexHits.length > 0 || hasDarkBodyBg || hasDarkThreeBg) {
      const reasons = [];
      if (techHexHits.length > 0) reasons.push(`冷科技深色色号 ${techHexHits.slice(0, 4).join(' / ')}`);
      if (hasDarkBodyBg) reasons.push('页面 body/:root 深黑或深蓝背景');
      if (hasDarkThreeBg) reasons.push('Three.js 深黑或深蓝画布背景');
      errors.push(
        `当前为非电磁学科（浮玉桥黔山宣纸暖阳风），检测到冷科技深色背景（${reasons.join('、')}）。请将页面底色改为 #F5F4EE、卡片改为 #FFFEFA、边框 #E2E5DB、主文字 #163830、主按钮 #205749，3D/2D 画布底色改为浅暖色（#EEF1E8 或 #A4C7BC → #E8DBB6 晨雾暖阳渐变）。`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    metrics: {
      bytes: new TextEncoder().encode(code).length,
      lines: code.split('\n').length,
      inlineScripts: inlineScriptIndex,
    },
  };
}

export function validateScenePayload(rawContent, dimension = '3D', options = {}) {
  const parsed = parseRawScenePayload(rawContent);
  if (!parsed.ok) {
    return {
      ok: false,
      errors: [parsed.error],
      warnings: [],
      sceneMetadata: null,
      sceneCode: null,
    };
  }
  const check = validateSceneHtml(parsed.sceneCode, dimension, options);
  return {
    ...check,
    sceneMetadata: parsed.sceneMetadata,
    sceneCode: parsed.sceneCode,
    legacyHtmlOnly: parsed.legacyHtmlOnly,
  };
}

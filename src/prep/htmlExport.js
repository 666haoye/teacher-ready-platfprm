import { prepareGeneratedHtml } from '../ui/generatedScene.js';
import { exportPrepRecord } from './prepRecords.js';

const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'self' blob: data:";
const safeScript = value => value.replace(/<\/script/gi, '<\\/script');

async function inlineSceneDependencies(code) {
  const doc = new DOMParser().parseFromString(code, 'text/html');
  if (doc.querySelector('script[type="module"], link[href], iframe, object, embed')) throw new Error('此场景含有无法打包的外部模块或页面，暂不能导出独立 HTML。');
  const inline = [...doc.querySelectorAll('script:not([src]),style')].map(node => node.textContent).join('\n');
  if (/\b(?:fetch|importScripts|WebSocket|EventSource|XMLHttpRequest)\s*\(|\bimport\s*\(|@import\b|url\s*\(\s*['"]?(?:https?:|\/\/)/i.test(inline)) {
    throw new Error('此场景含有运行时网络依赖，无法打包为独立 HTML。');
  }
  for (const element of doc.querySelectorAll('[src]')) {
    const source = element.getAttribute('src');
    if (!source || /^data:/i.test(source)) continue;
    if (element.tagName !== 'SCRIPT' || !/^https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/(?:build\/three\.min\.js|examples\/js\/controls\/OrbitControls\.js)$/i.test(source)) {
      throw new Error(`场景包含未支持的外部依赖：${source}，无法安全打包。`);
    }
    const localName = source.endsWith('/OrbitControls.js') ? 'OrbitControls.js' : 'three.min.js';
    let response;
    try { response = await fetch(`./vendor/three-0.128.0/${localName}`); } catch { throw new Error('本地 Three.js 运行依赖不可用，无法导出。'); }
    if (!response.ok) throw new Error('本地 Three.js 运行依赖不可用，无法导出。');
    element.removeAttribute('src');
    element.textContent = safeScript(await response.text());
  }
  const prepared = prepareGeneratedHtml('<!doctype html>\n' + doc.documentElement.outerHTML);
  return prepared.replace(/<head[^>]*>/i, head => `${head}<meta http-equiv="Content-Security-Policy" content="${escape(CSP)}">`);
}

async function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob);
  });
}

export async function exportPrepHtml(record) {
  const backup = (await dataUrl(await exportPrepRecord(record))).split(',')[1];
  const image = record.image ? await dataUrl(record.image.blob) : null;
  const info = escape(JSON.stringify(record.confirmed.structured, null, 2));
  let scene;
  if (record.demo.kind === 'ai' && !record.demo.htmlPath) {
    const html = await inlineSceneDependencies(record.demo.sceneCode);
    scene = `<iframe title="演示场景" sandbox="allow-scripts" srcdoc="${escape(html)}"></iframe>`;
  } else if (record.demo.htmlPath || /^(?:exp|gz)-\d+-/.test(String(record.demo.modelId ?? ''))) {
    const htmlPath = record.demo.htmlPath || `/experiments/${String(record.demo.modelId).replace(/-/g, '_')}.html`;
    const response = await fetch(htmlPath);
    if (!response.ok) throw new Error(`实验 HTML 资源不可用（${htmlPath}），无法导出。`);
    const expHtml = await response.text();
    scene = `<iframe title="物理交互实验" sandbox="allow-scripts" srcdoc="${escape(expHtml)}"></iframe>`;
  } else {
    const response = await fetch('./vendor/prep-model-runtime.js');
    if (!response.ok) throw new Error('独立模型运行库不可用，请联系维护人员重新生成。');
    const runtime = safeScript(await response.text());
    const selection = JSON.stringify(record.demo).replaceAll('<', '\\u003c');
    const model = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${escape(CSP)}"><style>html,body{margin:0;height:100%;font:14px sans-serif;background:#eef4fb}#model-stage{height:calc(100% - 110px);min-height:220px}.engine-canvas{width:100%;height:100%;display:block}button,select,input{padding:4px;margin:3px}#model-status{margin:0 8px}#model-settings{display:flex;gap:8px;flex-wrap:wrap;padding:5px}#model-settings input[type=number]{width:65px}</style></head><body><div id="model-stage"></div><div><button id="model-play">播放</button><button id="model-pause">暂停</button><button id="model-reset">重置</button><label>速度 <select id="model-speed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label><span id="model-status">正在载入模型…</span></div><details><summary>参数与显示设置</summary><div id="model-settings"></div></details><script>${runtime}</script><script>window.startPhysicsPrepModel(${selection});</script></body></html>`;
    scene = `<iframe title="已有模型演示" sandbox="allow-scripts" srcdoc="${escape(model)}"></iframe>`;
  }
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="physics-prep-html" content="1"><meta http-equiv="Content-Security-Policy" content="${escape(CSP)}"><title>${escape(record.title)}</title><style>body{font:16px system-ui,sans-serif;background:#0b1220;color:#e8f2ff;margin:0}main{max-width:1200px;margin:auto;padding:20px}h1{font-size:24px}iframe{width:100%;height:65vh;min-height:360px;border:1px solid #405676;border-radius:8px;background:#0b1220}details{margin:16px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%;max-height:420px}</style></head><body><main><h1>${escape(record.title)}</h1><p>${escape(record.confirmed.questionText)}</p><p>${escape(record.description ?? record.confirmed.description ?? '')}</p>${scene}<details><summary>题目图片与物理信息</summary>${image ? `<img alt="原始题目" src="${escape(image)}">` : ''}<pre>${info}</pre></details></main><script type="application/json" id="physics-prep-data">${backup}</script></body></html>`;
  const result = new Blob([html], { type: 'text/html;charset=utf-8' });
  if (result.size > 64 * 1024 * 1024) throw new Error('导出的 HTML 超过 64 MB，暂无法用于导入。');
  return result;
}

export async function parseHtmlBackup(file, parsePrepFile) {
  if (!/\.html?$/i.test(file.name) || file.size > 64 * 1024 * 1024 || !file.size) throw new Error('请选择不超过 64 MB 的 HTML 备课文件。');
  const html = await file.text();
  if (!/<meta\s+name="physics-prep-html"\s+content="1"\s*\/?\s*>/i.test(html)) throw new Error('此 HTML 不是受支持的备课导出文件。');
  const encoded = /<script\s+type="application\/json"\s+id="physics-prep-data">([A-Za-z0-9+/=]+)<\/script>/i.exec(html)?.[1] || '';
  if (!/^[A-Za-z0-9+/=]+$/.test(encoded)) throw new Error('HTML 中的备课数据缺失或损坏。');
  let bytes;
  try { bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0)); } catch { throw new Error('HTML 中的备课数据损坏。'); }
  return parsePrepFile(new File([bytes], 'prep.json', { type: 'application/json' }));
}

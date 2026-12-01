import registry from './local_assets_registry.json' with { type: 'json' };
import { classifyPhysicsDomain } from './domainGate.js';
const ASSET_TYPES = ['guizhou', 'textbook'];
const STYLE_MARKER = '[贵州风格约束]';

const normalize = (value) => String(value ?? '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, '');

const unique = (values) => [...new Set(values)];

function validateTerms(model, field, required = false) {
  const terms = model[field] ?? [];
  if (!Array.isArray(terms) || terms.some((term) => typeof term !== 'string' || !term.trim())) {
    throw new Error(`${model.id} 的 ${field} 必须是非空字符串数组`);
  }
  if (required && terms.length === 0) throw new Error(`${model.id} 缺少 ${field}`);
  const normalized = terms.map(normalize);
  if (normalized.some((term) => term.length < 2)) throw new Error(`${model.id} 的 ${field} 含有过短关键词`);
  return unique(terms);
}

function addTerms(index, term, model) {
  const key = normalize(term);
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(model);
}

export function createLocalAssetIndex(registry) {
  if (!registry || !Array.isArray(registry.models)) throw new Error('资产清单格式无效');
  if (JSON.stringify(registry.routingOrder) !== JSON.stringify(ASSET_TYPES)) {
    throw new Error(`路由顺序必须是 ${ASSET_TYPES.join(' → ')}`);
  }

  const byType = { guizhou: [], textbook: [] };
  const byId = new Map();
  const htmlPaths = new Set();
  const keywordIndex = { guizhou: new Map(), textbook: new Map() };
  const sceneKeywordIndex = new Map();

  for (const model of registry.models) {
    if (!ASSET_TYPES.includes(model.type)) throw new Error(`${model.id} 的 type 无效`);
    if (!model.id || !model.name || typeof model.htmlPath !== 'string') throw new Error('资产条目缺少 id、name 或 htmlPath');
    if (!/^\/experiments\/[a-z0-9_-]+\.html$/i.test(model.htmlPath)) throw new Error(`${model.id} 的 htmlPath 无效`);
    if (byId.has(model.id)) throw new Error(`重复模型 ID：${model.id}`);
    if (htmlPaths.has(model.htmlPath)) throw new Error(`重复模型路径：${model.htmlPath}`);

    const entry = {
      ...model,
      keywords: validateTerms(model, 'keywords', true),
      sceneKeywords: validateTerms(model, 'sceneKeywords', model.type === 'guizhou'),
      excludeKeywords: validateTerms(model, 'excludeKeywords', false),
    };
    byId.set(entry.id, entry);
    htmlPaths.add(entry.htmlPath);
    byType[entry.type].push(entry);
    for (const term of entry.keywords) addTerms(keywordIndex[entry.type], term, entry);
    if (entry.type === 'guizhou') {
      for (const term of entry.sceneKeywords) addTerms(sceneKeywordIndex, term, entry);
    }
  }

  let expectedTotal = 0;
  let hasAllExpected = true;
  for (const type of ASSET_TYPES) {
    const expected = registry.expectedCounts?.[type];
    if (expected === undefined) {
      hasAllExpected = false;
      continue;
    }
    if (!Number.isInteger(expected) || expected < 0) {
      throw new Error(`expectedCounts.${type} 必须是非负整数，实际为 ${expected}`);
    }
    if (byType[type].length !== expected) {
      throw new Error(`${type} 模型数量应为 ${expected}，实际为 ${byType[type].length}`);
    }
    expectedTotal += expected;
  }
  if (hasAllExpected && registry.models.length !== expectedTotal) {
    throw new Error(`本地资产总数应为 ${expectedTotal}，实际为 ${registry.models.length}`);
  }

  const styleProfiles = byType.guizhou
    .filter((model) => model.styleProfile && (model.styleProfile.batikColors || model.styleProfile.silverMaterial))
    .map((model) => ({ sourceModelId: model.id, sourceModelName: model.name, ...model.styleProfile }));
  if (styleProfiles.length === 0) throw new Error('贵州特色库缺少蜡染或银饰风格参数');

  return {
    registry,
    byType,
    byId,
    keywordIndex,
    sceneKeywordIndex,
    styleProfiles,
    counts: { total: registry.models.length, textbook: byType.textbook.length, guizhou: byType.guizhou.length },
  };
}

export async function loadLocalAssetIndex() {
  return createLocalAssetIndex(registry);
}

function hitTerms(text, index) {
  const terms = [];
  for (const [normalizedTerm, models] of index) {
    if (models.size > 0 && text.includes(normalizedTerm)) terms.push(normalizedTerm);
  }
  return unique(terms);
}

function scoreTerms(terms) {
  return terms.reduce((score, term) => score + Math.min(term.length, 12), 0);
}

function publicModel(model) {
  return { id: model.id, type: model.type, name: model.name, htmlPath: model.htmlPath };
}

function isExcludedByTerms(normalizedText, model) {
  if (!Array.isArray(model.excludeKeywords) || model.excludeKeywords.length === 0) return false;
  return model.excludeKeywords.some((term) => {
    const key = normalize(term);
    return key && normalizedText.includes(key);
  });
}

function matchBranch(questionText, index, type) {
  const text = normalize(questionText);
  if (!text) return null;
  const sceneTerms = type === 'guizhou' ? hitTerms(text, index.sceneKeywordIndex) : [];
  if (type === 'guizhou' && sceneTerms.length === 0) return null;

  const candidates = new Set();
  for (const term of sceneTerms) {
    for (const model of index.sceneKeywordIndex.get(term)) candidates.add(model);
  }
  for (const term of hitTerms(text, index.keywordIndex[type])) {
    for (const model of index.keywordIndex[type].get(term)) candidates.add(model);
  }

  let best = null;
  for (const model of candidates) {
    if (isExcludedByTerms(text, model)) continue;
    const keywordTerms = model.keywords.map(normalize).filter((term) => text.includes(term));
    const modelSceneTerms = type === 'guizhou'
      ? model.sceneKeywords.map(normalize).filter((term) => text.includes(term))
      : [];
    if (type === 'guizhou' && modelSceneTerms.length === 0) continue;
    if (type === 'textbook' && keywordTerms.length === 0) continue;
    const name = normalize(model.name);
    const exactNameBonus = name && text.includes(name) ? 30 : 0;
    const score = scoreTerms(keywordTerms) + scoreTerms(modelSceneTerms) * 3 + exactNameBonus;
    const matchedTerms = unique([...modelSceneTerms, ...keywordTerms]);
    if (!best || score > best.score || (score === best.score && model.id.localeCompare(best.model.id) < 0)) {
      best = { model, score, matchedTerms };
    }
  }
  return best;
}

export function buildGuizhouStylePrompt(index) {
  const styles = JSON.stringify(index.styleProfiles);
  return `${STYLE_MARKER} 以下参数提取自本地贵州特色模型库（仅用于运动学与力学题）。生成本次长尾题演示时，可在背景、构件或轨迹中克制运用蜡染靛蓝、丹霞赭、潭青或苗银材质，遵循“实景引入→物理抽象→定量验证”教学范式；绝不得为了风格改变题目中的物体、物理规律、数值和运动阶段，不堆砌地标。\n贵州风格参数：${styles}`;
}

export function withGuizhouStyle(messages, index) {
  if (!Array.isArray(messages) || messages.length === 0) return messages;
  const stylePrompt = buildGuizhouStylePrompt(index);
  if (messages.some((message) => message?.role === 'system' && String(message.content ?? '').includes(STYLE_MARKER))) return messages;
  const systemIndex = messages.findIndex((message) => message?.role === 'system');
  if (systemIndex < 0) return [{ role: 'system', content: stylePrompt }, ...messages];
  return messages.map((message, idx) => idx === systemIndex
    ? { ...message, content: `${String(message.content ?? '')}\n\n${stylePrompt}` }
    : message);
}

/**
 * 精准提取题目正文：当传入的是备课工作台的长模板 Prompt 时，
 * 只截取【题目原文】与【教师文字描述】段落，彻底隔离【结构化物理信息】【演示类型要求】等模板话术，
 * 避免模板固定词触发误路由。
 */
function stripPromptBoilerplate(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) return '';
  if (text.includes('【题目原文】') || text.includes('【教师文字描述】')) {
    const parts = [];
    const originMatch = text.match(/【题目原文】[^\n]*\n([\s\S]*?)(?=\n【[^】]+】|$)/);
    if (originMatch?.[1]?.trim()) parts.push(originMatch[1].trim());
    const descMatch = text.match(/【教师文字描述】[^\n]*\n([\s\S]*?)(?=\n【[^】]+】|$)/);
    if (descMatch?.[1]?.trim()) parts.push(descMatch[1].trim());
    if (parts.length > 0) return parts.join('\n');
  }
  return text.replace(/^题目\s*[:：]\s*/, '').trim();
}

export function extractQuestionText(messages) {
  if (!Array.isArray(messages)) return '';
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== 'user') continue;
    if (typeof message.content === 'string') return stripPromptBoilerplate(message.content);
    if (Array.isArray(message.content)) {
      const joined = message.content
        .filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('\n');
      return stripPromptBoilerplate(joined);
    }
  }
  return '';
}

export function routeQuestion(questionText, index) {
  for (const type of index.registry.routingOrder) {
    const match = matchBranch(questionText, index, type);
    if (match) {
      return {
        kind: 'local',
        branch: type,
        model: publicModel(match.model),
        score: match.score,
        matchedTerms: match.matchedTerms,
        domainInfo: null,
        styleContext: null,
      };
    }
  }
  const domainInfo = classifyPhysicsDomain(questionText);
  return {
    kind: 'generate',
    branch: 'long_tail',
    model: null,
    score: 0,
    matchedTerms: [],
    domainInfo,
    styleContext: domainInfo.allowGuizhouStyle ? buildGuizhouStylePrompt(index) : null,
  };
}

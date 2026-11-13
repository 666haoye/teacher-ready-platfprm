// 纯函数：把识图模型返回的 question_text 转成可核对的结构化字段。
// 原则：只抽取原文中明确出现的信息；原文没有的单位/物体/条件一律返回空或 null，
// 由 UI 显示为 unknown，不做二次模型推断、不补全。

const GREEK = {
  theta: 'θ', mu: 'μ', alpha: 'α', beta: 'β', gamma: 'γ', omega: 'ω', phi: 'φ',
  eta: 'η', lambda: 'λ', rho: 'ρ', sigma: 'σ', tau: 'τ', Delta: 'Δ', pi: 'π',
};

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 单位按“长的在前”排列，避免 m/s² 被 m 抢先匹配。
const UNITS = [
  'm/s²', 'm/s^2', 'km/h', 'm/s', 'kg', 'mg', 'g', 'cm', 'mm', 'km', 'ms', 'min',
  'mol', 'mA', 'mV', 'kN', 'kJ', 'kW', 'kPa', 'kHz', 'm', 's', 'h', 'N', 'J', 'W',
  'Pa', 'Hz', 'V', 'A', 'Ω', 'C', 'T', 'Wb', 'F', 'H', 'K', '℃', '°C', '°', 'rad',
  'r/min', 'r/s',
];
const UNIT_ALT = UNITS.map(escapeRegExp).join('|');
const SYMBOL_ALT = '[A-Za-zμθφωαβγηλρστΩ][A-Za-z0-9₀₁₂₃₄₅₆₇₈₉]*';

const SYMBOL_QUANTITY_RE = new RegExp(
  `(?<symbol>${SYMBOL_ALT})\\s*(?:=|＝|取|为|等于)\\s*(?<value>-?\\d+(?:\\.\\d+)?)\\s*(?<unit>${UNIT_ALT})?(?![A-Za-z])`,
  'gu',
);
const BARE_QUANTITY_RE = new RegExp(
  `(?<value>-?\\d+(?:\\.\\d+)?)\\s*(?<unit>${UNIT_ALT})(?![A-Za-z])`,
  'gu',
);
const CHINESE_QUANTITY_RE = new RegExp(
  '(?<value>-?\\d+(?:\\.\\d+)?)\\s*(?<unit>秒|米|厘米|毫米|千米|分钟|小时|千克|公斤|克|牛|焦|瓦|摄氏度|度)',
  'gu',
);

const OBJECTS = [
  '长木板', '小物块', '水平面', '传送带', '导体棒', '金属棒', '电容器', '电感器',
  '变压器', '螺线管', '光屏', '障碍物', '固定斜面', '小车', '汽车', '卡车', '火车',
  '自行车', '小球', '小环', '圆环', '摆球', '单摆', '物块', '木块', '滑块', '木板',
  '斜面', '平台', '轨道', '电梯', '子弹', '木球', '铁球', '卫星', '飞机', '轮船',
  '司机', '电荷', '电子', '质子', '粒子', '磁铁', '线圈', '电阻', '电源', '透镜',
  '棱镜', '弹簧', '细线', '滑轮', '活塞', '气缸', '墙壁', '挡板', '地面', '桌面',
  '公路',
].sort((a, b) => b.length - a.length);
const OBJECT_RE = new RegExp(OBJECTS.map(escapeRegExp).join('|'), 'gu');

const MOTION_RE = /匀速|匀加速|匀减速|加速|减速|刹车|静止|抛出|平抛|斜抛|自由落体|圆周运动|简谐|振动|碰撞|滑动|转动|滚动|上升|下降|下落|飞行|运动|速度|加速度|初速度|末速度|合外力|恒力|拉力|推力|摩擦力|支持力|重力|浮力|电场力|洛伦兹力|安培力|向心力/g;
const GEOMETRY_RE = /倾角|夹角|水平|竖直|平直|半径|直径|长度|距离|间距|宽度|高度|深度|平行|垂直|边缘|圆弧|圆周|轨道|切线|法线|角度|高\s*[A-Za-z]|θ|α/g;

function texToPlain(body) {
  let s = String(body);
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|mbox)\s*\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)');
  s = s.replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°');
  s = s.replace(/\^\s*\{?\s*2\s*\}?/g, '²');
  s = s.replace(/\^\s*\{?\s*3\s*\}?/g, '³');
  s = s.replace(/\^\s*\{?\s*([A-Za-z0-9])\s*\}?/g, '$1');
  s = s.replace(/_\s*\{?\s*([0-9])\s*\}?/g, (_, d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
  s = s.replace(/\\(theta|mu|alpha|beta|gamma|omega|phi|eta|lambda|rho|sigma|tau|Delta|pi)\b/g, (_, name) => GREEK[name]);
  s = s.replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/\\div/g, '÷');
  s = s.replace(/\\left|\\right/g, '');
  s = s.replace(/\\[a-zA-Z]+/g, '');
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\\[ ,;:!]/g, ' ');
  return s.replace(/[ \t]+/g, ' ').trim();
}

export function normalizeText(text) {
  let s = String(text ?? '').replace(/\r\n?/g, '\n');
  s = s.replace(/```[a-z]*\n?/gi, '');
  s = s.replace(/^\s*#{1,6}\s*/gm, '');
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, body) => texToPlain(body));
  s = s.replace(/\$([^$\n]+?)\$/g, (_, body) => texToPlain(body));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, body) => texToPlain(body));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, body) => texToPlain(body));
  s = texToPlain(s);
  s = s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

function snippetAt(text, index, length = 0, max = 76) {
  const before = text.slice(0, index);
  const start = Math.max(
    before.lastIndexOf('。'), before.lastIndexOf('\n'), before.lastIndexOf('；'),
    before.lastIndexOf(';'), before.lastIndexOf('，'), before.lastIndexOf(','),
  ) + 1;
  let end = text.length;
  for (const ch of ['。', '\n', '；', ';']) {
    const i = text.indexOf(ch, index + length);
    if (i !== -1) end = Math.min(end, i);
  }
  let snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
  if (snippet.length > max) snippet = snippet.slice(0, max) + '…';
  return snippet;
}

function collectQuantities(text) {
  const found = [];
  const covered = [];
  const overlaps = (start, end) => covered.some(([a, b]) => start < b && end > a);

  for (const m of text.matchAll(SYMBOL_QUANTITY_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    found.push({
      symbol: m.groups.symbol,
      value: m.groups.value,
      unit: m.groups.unit || null,
      raw: m[0].trim(),
      context: snippetAt(text, start, m[0].length),
      source: 'symbol',
      index: start,
    });
    covered.push([start, end]);
  }

  for (const re of [BARE_QUANTITY_RE, CHINESE_QUANTITY_RE]) {
    for (const m of text.matchAll(re)) {
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(start, end)) continue;
      // 同一数值+单位的符号式已出现时，裸值多为图上标注的重复；保留符号式，
      // 但若裸值出现在正文更靠前的位置，用更靠前的上下文作为证据。
      const duplicate = found.find((q) => q.value === m.groups.value && q.unit === m.groups.unit);
      if (duplicate) {
        if (start < duplicate.index) {
          duplicate.index = start;
          duplicate.context = snippetAt(text, start, m[0].length);
        }
        continue;
      }
      found.push({
        symbol: null,
        value: m.groups.value,
        unit: m.groups.unit,
        raw: m[0].trim(),
        context: snippetAt(text, start, m[0].length),
        source: 'bare',
        index: start,
      });
      covered.push([start, end]);
    }
  }

  found.sort((a, b) => a.index - b.index);
  const deduped = [];
  const seen = new Set();
  for (const q of found) {
    const key = `${q.symbol ?? ''}|${q.value}|${q.unit ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { index, ...rest } = q;
    deduped.push(rest);
  }
  return deduped;
}

function collectObjects(text) {
  const matches = [];
  for (const m of text.matchAll(OBJECT_RE)) {
    matches.push({ term: m[0], index: m.index, length: m[0].length });
  }
  matches.sort((a, b) => a.index - b.index || b.length - a.length);
  const kept = [];
  for (const m of matches) {
    if (kept.some((k) => m.index < k.index + k.length && m.index + m.length > k.index)) continue;
    kept.push(m);
  }
  const seen = new Set();
  const unique = kept.filter((m) => (seen.has(m.term) ? false : seen.add(m.term)));
  // “固定斜面 / 斜面”这类被更长名称包含的同类词只保留更具体的一个。
  return unique
    .filter((m) => !unique.some((other) => other !== m && other.term.includes(m.term)))
    .map((m) => ({ name: m.term, context: snippetAt(text, m.index, m.length) }));
}

function splitFragments(text) {
  return text
    .split(/[\n。；;]/)
    .flatMap((part) => part.split(/[，,]/))
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const isQuestionFragment = (s) => /^(?:[（(]?\d+[）)]|[A-Da-d][.、．]|求|试求|计算|问|请|说明|判断|分析|比较|画出|写出|证明)/.test(s)
  || /^\d+\.\s*[^，。；,;]{0,20}$/.test(s);

function collectClauses(text, pattern, limit = 8) {
  const out = [];
  const seen = new Set();
  for (const fragment of splitFragments(text)) {
    if (fragment.length < 4 || isQuestionFragment(fragment)) continue;
    pattern.lastIndex = 0;
    const hits = [...new Set(fragment.match(pattern) || [])].slice(0, 3);
    if (!hits.length) continue;
    if (seen.has(fragment)) continue;
    seen.add(fragment);
    out.push({ text: fragment, keywords: hits });
    if (out.length >= limit) break;
  }
  return out;
}

export function structureRecognition(questionText) {
  const normalized = normalizeText(questionText);
  const quantities = collectQuantities(normalized);
  const units = [...new Set(quantities.map((q) => q.unit).filter(Boolean))];
  return {
    questionText: { raw: String(questionText ?? '').trim(), normalized },
    quantities,
    units,
    objects: collectObjects(normalized),
    motionConditions: collectClauses(normalized, MOTION_RE),
    geometryRelations: collectClauses(normalized, GEOMETRY_RE),
  };
}

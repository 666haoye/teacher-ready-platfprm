// Q2.2 prompt builder.
// Reuses the project's existing scene contract (SYSTEM_PROMPT + JSON shape) and
// only adds explicit provenance and the teacher-selected presentation type.
import { SYSTEM_PROMPT } from '../ui/scenePrompt.js';

export const DIMENSION_LABELS = Object.freeze({
  '2D': '2D 物理演示',
  '3D': '3D 物理演示',
});

const clip = (text, max = 90) => {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
};

export function formatStructuredForPrompt(structured, confirmed = false) {
  const quantities = (structured?.quantities ?? []).map((item) => {
    const symbol = item.symbol || 'unknown';
    const unit = item.unit || 'unknown';
    const context = confirmed ? '' : `；原文“${clip(item.raw || item.context)}”`;
    return `- 符号 ${symbol}；数值 ${item.value}；单位 ${unit}${context}`;
  });
  const objects = (structured?.objects ?? []).map((item) => item.term ?? item.name ?? item).filter(Boolean);
  const formatCondition = item => `- ${confirmed ? item.text : clip(item.text, 120)}`;
  const motion = (structured?.motionConditions ?? []).map(formatCondition);
  const geometry = (structured?.geometryRelations ?? []).map(formatCondition);

  return [
    `- 物理量（共 ${quantities.length} 条；unknown 表示原文未明确）：`,
    ...(quantities.length ? quantities : ['  - 未抽取到明确物理量（unknown）']),
    `- 单位：${(structured?.units ?? []).join(' / ') || 'unknown'}`,
    `- 已识别的物体：${objects.join('、') || 'unknown'}`,
    '- 运动条件：',
    ...(motion.length ? motion : ['  - unknown']),
    '- 几何关系：',
    ...(geometry.length ? geometry : ['  - unknown']),
  ].join('\n');
}

export function buildUserPrompt({ questionText = '', description = '', structured, dimension, confirmed = false }) {
  const label = DIMENSION_LABELS[dimension];
  if (!label) throw new Error('演示类型必须是教师明确选择的 2D 或 3D');
  if (!questionText.trim() && !description.trim()) throw new Error('请输入文字描述或提供识图题目');
  const second = dimension === '2D' ? '3D' : '2D';
  return `教师已明确选择演示类型：${label}（来源：教师选择，确定）。你必须严格遵守，不得自行改选为 ${second}，也不得在结果中附加其他演示类型。

${questionText.trim() ? `【题目原文】（${confirmed ? '来源：教师核对并确认，作为确定输入' : '来源：Qwen 识图，未经人工校正，可信度中'}）
${questionText.trim()}` : ''}

${description.trim() ? `【教师文字描述】（来源：教师直接输入）\n${description.trim()}` : ''}

【结构化物理信息】（规则抽取，仅作辅助参考；与原题或教师确认文字不一致时以教师确认文字为准；unknown 不得补全）
${formatStructuredForPrompt(structured, confirmed)}

【演示类型要求】
${dimension === '2D'
    ? '2D 物理演示：sceneCode 必须使用 THREE.OrthographicCamera 建立固定的正视或侧视平面视角，controls.enableRotate = false，保留缩放/平移；不得把透视相机作为主相机，不得做自由 3D 旋转。运动过程在平面内呈现。'
    : '3D 物理演示：sceneCode 必须使用 THREE.PerspectiveCamera 与 THREE.OrbitControls，允许教师旋转、缩放、平移；呈现三维空间，不得退化为固定平面的 2D 视角。'}

【一致性要求】
1. sceneMetadata.title、objects、parameters、description 与 sceneCode 必须对应上面这道题和“${label}”。
2. 只能使用题目或抽取信息中有依据的物体、条件和数值；缺少数值可用合理示意值，但必须在 parameters 中明确标注“示意值”。
3. 只输出 scenePrompt 规定的 JSON（sceneMetadata + sceneCode），不要输出 Markdown 围栏、解释或第二份代码。
4. presentationBounds 的每个轴都必须满足 min < max；2D 平面场景也要给 z 轴留出至少 1 个单位的厚度（例如 min z=-1、max z=1），不能写成 0 与 0。
5. sceneCode 是完整单文件 HTML，可直接在隔离 iframe 中运行。`;
}

export function buildMessages({ questionText, description, structured, dimension, confirmed = false }) {
  const prompt = buildUserPrompt({ questionText, description, structured, dimension, confirmed });
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: prompt },
  ];
}

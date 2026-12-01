// 高中物理 AI 出题提示词与规范配置层（独立可插拔）
// =========================================================================
// 【可插拔出题依据插槽】
// 当教师/教研团队提供具体的出题依据（如考纲细目、命题蓝图、新课标核心素养要求、
// 地方考情、评分细则或校本命题规范）时，只需把规范文本填入下方
// CUSTOM_QUIZ_GUIDELINES，或通过环境变量 QUIZ_CUSTOM_GUIDELINES 注入，
// 即可全局生效，无需改动任何路由或前端界面代码。
// =========================================================================

export const CUSTOM_QUIZ_GUIDELINES = '';

export const QUIZ_QUESTION_TYPES = {
  single: { id: 'single', label: '单选题', defaultScore: 4, hasOptions: true },
  multiple: { id: 'multiple', label: '多选题', defaultScore: 6, hasOptions: true },
  fill: { id: 'fill', label: '填空题', defaultScore: 4, hasOptions: false },
  experiment: { id: 'experiment', label: '实验题', defaultScore: 8, hasOptions: false },
  calculation: { id: 'calculation', label: '计算题', defaultScore: 12, hasOptions: false },
};

export const QUIZ_DIFFICULTIES = {
  basic: {
    id: 'basic',
    label: '基础巩固',
    guidance: '侧重基本概念、公式直接应用与单一物理过程，计算量适中，适合新课随堂检测与课后巩固。',
  },
  standard: {
    id: 'standard',
    label: '同步提高',
    guidance: '结合典型生活或实验情境，考查物理规律的综合运用与图像/临界分析，适合单元测验与同步拔高。',
  },
  gaokao: {
    id: 'gaokao',
    label: '高考压轴',
    guidance: '对标新高考全国卷与省级联考压轴难度，强调多过程衔接、临界极值、动力学与能量/动量综合或复合场分析，设问层次分明。',
  },
};

export const MAX_TOTAL_QUESTIONS = 6;
export const MAX_TOPIC_LENGTH = 2000;
export const MAX_REFERENCE_LENGTH = 4000;

/**
 * 校验并标准化前端传入的出题请求，防止超限、非法枚举或畸形入参。
 */
export function normalizeQuizRequest(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('请求体必须为 JSON 对象');
  }

  const topic = String(body.topic ?? '').trim().slice(0, MAX_TOPIC_LENGTH);
  const referenceText = String(body.referenceText ?? '').trim().slice(0, MAX_REFERENCE_LENGTH);
  const bookLabel = String(body.bookLabel ?? '').trim().slice(0, 80);
  const chapterLabel = String(body.chapterLabel ?? '').trim().slice(0, 120);
  const extraRequirements = String(body.extraRequirements ?? '').trim().slice(0, 1000);
  const customGuidelines = String(body.customGuidelines ?? '').trim().slice(0, 4000);

  if (!topic && !referenceText && !chapterLabel) {
    throw new Error('请至少填写知识点/出题要求、选择教材章节，或上传参考题图片');
  }

  const difficultyKey = Object.hasOwn(QUIZ_DIFFICULTIES, body.difficulty)
    ? body.difficulty
    : 'standard';

  const rawCounts = body.counts && typeof body.counts === 'object' ? body.counts : {};
  const counts = {};
  let totalQuestions = 0;

  for (const typeId of Object.keys(QUIZ_QUESTION_TYPES)) {
    const raw = Number(rawCounts[typeId] ?? 0);
    const n = Number.isFinite(raw) ? Math.max(0, Math.min(10, Math.floor(raw))) : 0;
    if (n > 0) {
      counts[typeId] = n;
      totalQuestions += n;
    }
  }

  if (totalQuestions === 0) {
    throw new Error('请至少选择 1 道题目');
  }
  if (totalQuestions > MAX_TOTAL_QUESTIONS) {
    throw new Error(`单次最多生成 ${MAX_TOTAL_QUESTIONS} 道题，当前选择了 ${totalQuestions} 道，请适当减少`);
  }

  return {
    mode: referenceText ? 'variant' : 'topic',
    topic,
    referenceText,
    bookLabel,
    chapterLabel,
    extraRequirements,
    customGuidelines,
    difficulty: difficultyKey,
    counts,
    totalQuestions,
  };
}

/**
 * 构建发送给大模型的 system + user 消息。
 */
export function buildQuizMessages(spec, env = process.env) {
  const difficultyMeta = QUIZ_DIFFICULTIES[spec.difficulty];
  const activeGuidelines = [
    CUSTOM_QUIZ_GUIDELINES,
    String(env?.QUIZ_CUSTOM_GUIDELINES ?? '').trim(),
    spec.customGuidelines,
  ].filter(Boolean).join('\n\n');

  const systemPrompt = [
    '你是一位资深中国高中物理命题专家与特级教研员，熟悉人教版（2019）高中物理教材与新高考物理命题规范。',
    '你的任务是根据教师给定的知识点、教材范围、题型数量、难度定位（以及可选的参考原题），命制一套物理科学性严谨、数据自洽、解析清晰的高中物理试题。',
    '',
    '【命题硬性规范】',
    '1. 物理严谨与数据自洽：所有已知量必须使用标准 SI 国际单位制（m、s、kg、N、J、W、V、A、Ω、T 等），默认重力加速度 g = 10 m/s²（若取 9.8 m/s² 须在题干明确注明）；务必选用经典整洁的整数或简单小数参数（如 sin37°=0.6、cos37°=0.8、速度/加速度为整数），避免构造需要解复杂二次方程或无理数的冷门数值，严禁出现自相矛盾或算错答案的情况。',
    '2. 题型规范：',
    '   - 单选题（single）：必须提供 4 个选项（A、B、C、D），且有且仅有 1 个正确答案；干扰项须对应真实常见错误。',
    '   - 多选题（multiple）：必须提供 4 个选项（A、B、C、D），正确答案包含 2~3 个选项（如 "AC" 或 "BD"）。',
    '   - 填空题（fill）：题干中用 "______" 标明空位，答案按空顺序清晰列出。',
    '   - 实验题（experiment）：围绕高中物理实验原理、器材选择、读数、数据处理或误差分析设问（含 2~3 个小问）。',
    '   - 计算题（calculation）：物理过程清晰，包含 (1)(2) 或 (1)(2)(3) 分层设问，解析中必须给出完整列式、代入过程、最终数值与单位。',
    '3. 公式与符号可读性：使用清晰的纯文本与常见 Unicode 物理符号（如 v₀、v²、a、θ、μ、Δx、√2、×10⁻³、m/s²、°），不要输出无法直接阅读的生僻 LaTeX 宏命令。',
    '4. 举一反三变式规范（若提供了参考原题）：',
    '   - 严禁照抄原题的题干、数字和选项；',
    '   - 必须保留原题的核心物理模型与主干考点，通过更换物理情境、调整已知/未知方向、改变临界条件或数值，命制高质量同类型变式题。',
    '5. 先推导后给答案、零草稿泄漏与篇幅精炼铁律（极重要）：',
    '   - 每道题必须严格按字段顺序先输出 "analysis"（按采分点列出关键方程、代入计算与最终结果），再输出 "answer"（直接从 analysis 最终结论提取，确保 answer 与 analysis 100% 一致，绝不矛盾）；',
    '   - 严禁在任何字段中输出自我纠错、草稿验算过程、修改题干痕迹或元语言（例如“修正思考”“自我纠错”“刚才草稿有误”“我在 stem 中设为”“基于修正后”“见解析（”等）；正文使用简洁纯文本，尽量不要堆砌 Markdown 星号；',
    '   - 篇幅精炼控制（保证快速出卷与清晰排版）：选择/填空题解析控制在 80~150 字；实验/计算题解析按高考阅卷采分点精炼在 180~320 字内（直接给标准阅卷步骤与结果，不写多余试算）；commonMistakes 限 1 句话（≤40 字）。',
    activeGuidelines ? `\n【专项出题依据与命题细则（最高优先级，必须严格遵守）】\n${activeGuidelines}` : '',
    '',
    '【严格输出格式（只输出纯 JSON，禁止 Markdown 代码块围栏之外的任何解释文字）】',
    '必须返回合法的 JSON 对象，每道题必须严格先写 analysis 再写 answer，结构如下：',
    '{',
    '  "title": "试卷标题（如：高一物理 · 抛体运动同步提高检测卷）",',
    '  "subtitle": "副标题（简述考查范围与适用场景）",',
    '  "difficultyLabel": "基础巩固 | 同步提高 | 高考压轴",',
    '  "suggestedMinutes": 25,',
    '  "totalScore": 40,',
    '  "questions": [',
    '    {',
    '      "index": 1,',
    '      "type": "single | multiple | fill | experiment | calculation",',
    '      "score": 4,',
    '      "stem": "完整题干（填空用 ______，计算/实验分小问可用换行）",',
    '      "options": ["A. 选项内容", "B. 选项内容", "C. 选项内容", "D. 选项内容"],',
    '      "analysis": "先写完整分步解析（列出关键物理规律、方程、代入计算及最终带单位结果）",',
    '      "answer": "直接与上方 analysis 最终结论 100% 一致的标准答案（单选如 B，多选如 AC，填空/实验/计算给出明确结果）",',
    '      "knowledgePoints": ["考点1", "考点2"],',
    '      "commonMistakes": "学生常见易错点与避坑提示（1~2句话）"',
    '    }',
    '  ]',
    '}',
    '注意：非选择题（fill / experiment / calculation）的 options 字段必须为空数组 []。questions 数组长度和各题型数量必须与教师要求严格一致。',
  ].filter(Boolean).join('\n');

  const countDesc = Object.entries(spec.counts)
    .map(([typeId, n]) => `${QUIZ_QUESTION_TYPES[typeId].label} ${n} 道（每题建议 ${QUIZ_QUESTION_TYPES[typeId].defaultScore} 分）`)
    .join('、');

  const userLines = [
    `【出题模式】${spec.mode === 'variant' ? '基于参考原题命制「举一反三」同类型变式题' : '按知识点/章节定向命制新题'}`,
    spec.bookLabel || spec.chapterLabel ? `【教材范围】${[spec.bookLabel, spec.chapterLabel].filter(Boolean).join(' · ')}` : '',
    spec.topic ? `【知识点与出题要求】\n${spec.topic}` : '',
    spec.referenceText ? `【参考原题内容（请命制同考点、换情境与数值的变式题，严禁照抄）】\n${spec.referenceText}` : '',
    `【难度定位】${difficultyMeta.label}——${difficultyMeta.guidance}`,
    `【题型与数量（共 ${spec.totalQuestions} 道，必须严格匹配）】${countDesc}`,
    spec.extraRequirements ? `【补充要求】${spec.extraRequirements}` : '',
    '请直接输出严格合法的 JSON 对象，不要包含额外说明。',
  ].filter(Boolean).join('\n\n');

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userLines },
  ];
}

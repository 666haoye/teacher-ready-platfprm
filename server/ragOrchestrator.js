// 四模型协同 + 双 RAG + 学科域闸门 + 静态体检与自愈编排引擎
// 节点 0A：双层本地缓存（原图 SHA-256 / 题干+维度 SHA-256）
// 节点 0B：本地 55 成品极速路由（命中直出 html_url，零大模型调用）
// 节点 1 ：视觉识图 qwen3.8-flash（由 /api/qwen 或前端调用，带 L1 缓存）
// 学科域闸门：仅运动学/力学放行 RAG 2 黔山物理克制范式；电磁/热学/光学/纯抽象严禁注入贵州元素
// 节点 2 ：物理内核与 3D 结构 JSON 规划（qwen4-max, reasoning_effort: "xhigh", stream: true）
//         Schema 校验失败带错重试 1 次；仍失败或超时则显式降级交节点 3 直出
// 节点 3 ：HTML 代码合成（deepseek-flash, low/high, stream: true + 超时重试 1 次 + 跨厂商兜底 qwen3.8-flash）
// 节点 4 ：纯代码静态体检（不调模型）；报错时按需触发 1 次节点 3 定点修复
// 接力模式：runPlanStage / runCodeStage / runHealStage 可独立执行，中间态可 JSON 序列化存入 Storage。

import styleLibrary from './rag2_style_library.json' with { type: 'json' };
import { callCoderModel, callPlannerModel } from './aiGateway.js';
import { classifyPhysicsDomain } from './domainGate.js';
import { loadLocalAssetIndex, routeQuestion } from './localAssets.js';
import { buildSceneCacheKey, getDefaultSceneCache } from './sceneCache.js';
import { validateScenePayload } from './sceneValidator.js';
import { getCatalogSummary, selectSnippetsForCoder } from './snippets/catalog.js';

async function loadStyleLibrary() {
  return styleLibrary;
}

function extractJsonObject(rawText) {
  const clean = String(rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('未找到合法的 JSON 对象边界');
  }
  return JSON.parse(clean.slice(start, end + 1));
}

export function validatePhysicsPlan(plan) {
  const errors = [];
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    return { ok: false, errors: ['规划输出必须是 JSON 对象'] };
  }
  if (typeof plan.title !== 'string' || !plan.title.trim()) errors.push('缺少 title 字符串');
  if (!Array.isArray(plan.objects) || plan.objects.length === 0) errors.push('objects 必须是非空数组');
  if (!Array.isArray(plan.phases) || plan.phases.length === 0) {
    errors.push('phases 必须包含至少 1 个物理运动/演化阶段');
  } else {
    plan.phases.forEach((phase, idx) => {
      if (!phase || typeof phase.name !== 'string' || !phase.name.trim()) {
        errors.push(`phases[${idx}] 缺少阶段名称 name`);
      }
      if (!phase || (typeof phase.equations !== 'string' && !Array.isArray(phase.equations))) {
        errors.push(`phases[${idx}] 缺少核心方程 equations`);
      }
    });
  }
  const bounds = plan.presentationBounds;
  const validVec = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!bounds || !validVec(bounds.min) || !validVec(bounds.max) || bounds.min.some((v, i) => v >= bounds.max[i])) {
    errors.push('presentationBounds 必须是有限三维数组且满足 min < max');
  }
  return { ok: errors.length === 0, errors };
}

function buildPlannerMessages({ questionText, description, structured, dimension, instruction, domainInfo, theme }) {
  const isMechanics = domainInfo.domain === 'kinematics_mechanics';
  const catalog = getCatalogSummary({ allowVectorArrow: !isMechanics });
  const systemPrompt = [
    '你是资深高中物理教研专家与 3D 交互场景架构师。你的唯一职责是做最严谨的物理推导、运动分阶段拆解与 3D/2D 结构蓝图规划。',
    '【最高红线】',
    '1. 物理规律、受力分析、守恒定律、临界条件、阶段衔接必须 100% 符合人教版高中物理标准，绝不编造题目没有的条件。',
    '2. 明确每个阶段的微分/代数运动方程、切换临界条件、无冲量状态衔接规则（如离边条件看球心投影、弹簧端点随物体连续伸缩、不可跳变重置）。',
    isMechanics
      ? '3. 【力学/运动学定性情景铁律】默认 3D/2D 情景画布只做纯净「定性现象演示」，严禁规划挂在运动物体上的受力箭头（ArrowHelper）、速度/加速度矢量或浮动文字标签；受力与定量描述留待教师确认定性无误后在独立定量画布展现。'
      : '3. 场景元素需围绕当前学科核心物理现象清晰表达，避免无关文字遮挡物理主体。',
    domainInfo.allowGuizhouStyle
      ? theme.id === 'guizhou-craft'
        ? `4. 视觉主题为【${theme.name}（浮玉桥宣纸暖阳风）】：遵循「${theme.pedagogyPattern}」，页面底色 ${theme.palette.paperBg}、卡片 ${theme.palette.cardSurface}、松绿主色 ${theme.palette.pineGreen}、墨绿主字 ${theme.palette.textPrimary}、丹霞赭 ${theme.palette.danxiaOchre}、暖金 ${theme.palette.warmGold}，画布天光渐变 ${theme.palette.skyTop} → ${theme.palette.skyHorizon}；可克制选用原木 ${theme.palette.timberBrown}、苗银（metalness 0.92 / roughness 0.22）等材质，严禁使用深蓝/纯黑科技风背景，严禁堆砌无关地标或改变任何物理参数。`
        : `4. 视觉主题为【${theme.name}（浮玉桥宣纸暖阳风 · 纯净实验台）】：整体页面、顶栏、卡片、按钮与 3D/2D 场景严格采用浮玉桥暖阳宣纸色系（页面底 ${theme.palette.paperBg}、卡片 ${theme.palette.cardSurface}、松绿主色 ${theme.palette.pineGreen}、墨绿主字 ${theme.palette.textPrimary}、暖金 ${theme.palette.warmGold}、丹霞赭 ${theme.palette.danxiaOchre}），严禁使用深蓝/纯黑科技风或霓虹风格！同时当前属于${domainInfo.label}，严禁堆砌无关亭台楼阁或贵州地标。`
      : `4. 视觉主题为【${theme.name}（电磁学实验室）】：当前属于${domainInfo.label}，严禁引入任何贵州风土、蜡染、银饰或地标元素！保持纯净高对比学术深蓝实验室风格（${JSON.stringify(theme.palette)}）。`,
    '5. 必须严格输出单个标准 JSON 对象，不得包含 Markdown 代码围栏或额外说明文字。',
    '',
    'JSON Schema：',
    '{',
    '  "title": "不超过18字的场景标题",',
    '  "physicsDomain": "力学/电磁学/热力学等具体知识点",',
    '  "dimension": "2D 或 3D",',
    '  "idealizedAssumptions": ["理想化假设1", "理想化假设2"],',
    '  "parameters": [{"name": "参数名", "symbol": "符号", "value": "数值或示意值", "unit": "单位", "isDemoValue": false}],',
    '  "objects": [{"id": "obj1", "name": "物体名", "geometry": "几何形状与尺寸", "materialTheme": "对应主题材质与色号", "initialState": "初始位置与速度"}],',
    '  "phases": [{"name": "阶段名", "equations": "核心运动/场方程", "transitionCondition": "切换到下一阶段的精确临界条件", "qualitativeVisual": "该阶段在纯净情景画布中肉眼可见的运动现象"}],',
    '  "snippetIds": ["从下方积木目录中挑选 1~4 个最匹配的 ID"],',
    '  "camera": {"type": "OrthographicCamera 或 PerspectiveCamera", "position": [x,y,z], "target": [x,y,z]},',
    '  "presentationBounds": {"min": [x,y,z], "max": [x,y,z]}',
    '}',
    '',
    '可选物理构件积木目录（仅填 ID）：',
    catalog,
  ].join('\n');

  const userParts = [
    `演示维度要求：严格 ${dimension}（${dimension === '2D' ? '必须使用 OrthographicCamera 且 enableRotate = false' : '必须使用 PerspectiveCamera 与 OrbitControls'}）`,
  ];
  if (questionText) userParts.push(`【题目原文】\n${questionText}`);
  if (description && description !== questionText) userParts.push(`【教师补充描述】\n${description}`);
  if (instruction) userParts.push(`【教师定制修改要求】\n${instruction}`);
  if (structured) userParts.push(`【规则抽取辅助信息（unknown 不得擅自捏造）】\n${JSON.stringify(structured)}`);

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userParts.join('\n\n') },
  ];
}

function buildCoderMessages({
  questionText,
  description,
  structured,
  dimension,
  instruction,
  previousSceneCode,
  previousHistory,
  domainInfo,
  theme,
  plan,
  snippets,
  enrichQuantitative = false,
}) {
  const is2D = dimension === '2D';
  const styleBlock = domainInfo.allowGuizhouStyle
    ? theme.id === 'guizhou-craft'
      ? `【视觉美学 · ${theme.name}（浮玉桥宣纸暖阳风 · 必须严格遵循）】
- 教学范式：${theme.pedagogyPattern}
- 页面与 UI 暖色令牌（直接写入 :root CSS 变量）：
  * 页面宣纸底色 background: ${theme.palette.paperBg}；卡片/顶栏/控制条纸白底 ${theme.palette.cardSurface}；柔和边框 1px solid ${theme.palette.borderColor}；圆角 14px~16px
  * 主文字墨绿 ${theme.palette.textPrimary}；次要说明文字灰绿 ${theme.palette.textMuted}；主按钮松绿背景 ${theme.palette.pineGreen}（悬停 ${theme.palette.pineHover}，白字 #FFFEFA）；次级按钮 #FFFEFA 底 + #DCE4D9 边框
  * 标题字体优先衬线宋体（'Noto Serif CJK SC', 'Songti SC', SimSun, serif）；数据高亮色块：青碧 ${theme.palette.poolTeal}（淡底 ${theme.palette.poolTealBg}）、丹霞赭 ${theme.palette.danxiaOchre}（淡底 ${theme.palette.danxiaBg}）、暖金 ${theme.palette.warmGold}（淡底 ${theme.palette.warmGoldBg}）
- 3D/2D 画布暖阳氛围：
  * 画布背景使用晨雾暖阳浅色渐变（如 CSS background: linear-gradient(${theme.palette.skyTop}, ${theme.palette.skyHorizon} 62%, ${theme.palette.canvasBg})，或 Three.js 暖米白/浅青雾底色 0xEEF1E8 / 0xE8DBB6 + 柔和暖日光 DirectionalLight(${theme.palette.sunLight}) + HemisphereLight(${theme.palette.hemiSky}, ${theme.palette.hemiGround})）
  * 【严禁科技风】绝对禁止深蓝/纯黑科技感背景（如 #0F1A2E、#0B1220、#000000）、霓虹青发光边框或赛博网格！
- 材质参数：苗银金属（color: 0xdce0df, metalness: 0.92, roughness: 0.22），原木（${theme.palette.timberBrown}），丹霞青石（${theme.palette.danxiaOchre}），矢量对比色（仅用于独立定量受力分析图：支持力 ${theme.palette.poolTeal}，重力 ${theme.palette.danxiaOchre}，速度 ${theme.palette.indigoBatik}，合力 ${theme.palette.batikGold}）
- 严禁堆砌与题意无关的亭台地标，以物理清晰和教学正确为绝对优先。`
      : `【视觉美学 · ${theme.name}（浮玉桥宣纸暖阳风 · 纯净实验台 · 必须严格遵循）】
- 教学范式：${theme.pedagogyPattern}
- 页面与 UI 暖色令牌（直接写入 :root CSS 变量）：
  * 页面宣纸底色 background: ${theme.palette.paperBg}；卡片/顶栏/控制条纸白底 ${theme.palette.cardSurface}；柔和边框 1px solid ${theme.palette.borderColor}；圆角 14px~16px
  * 主文字墨绿 ${theme.palette.textPrimary}；次要说明文字灰绿 ${theme.palette.textMuted}；主按钮松绿背景 ${theme.palette.pineGreen}（悬停 ${theme.palette.pineHover}，白字 #FFFEFA）；次级按钮 #FFFEFA 底 + #DCE4D9 边框
  * 标题字体优先衬线宋体（'Noto Serif CJK SC', 'Songti SC', SimSun, serif）；数据高亮色块：青碧 ${theme.palette.poolTeal}（淡底 ${theme.palette.poolTealBg}）、丹霞赭 ${theme.palette.danxiaOchre}（淡底 ${theme.palette.danxiaBg}）、暖金 ${theme.palette.warmGold}（淡底 ${theme.palette.warmGoldBg}）
- 3D/2D 画布暖阳氛围：
  * 画布采用温润明亮的宣纸暖米色或浅晨雾暖阳渐变（${theme.palette.canvasBg} / ${theme.palette.skyTop} → ${theme.palette.skyHorizon}）与柔和暖日光（${theme.palette.sunLight}）。
  * 【严禁科技风】绝对禁止深蓝/纯黑科技感背景（如 #0F1A2E、#0B1220）或霓虹发光样式！
  * 【暗室光学局部兜底】仅在双缝干涉、光谱、暗室光路等必须深底衬托亮纹的场景中，允许光屏/暗盒局部内部采用深黛墨绿 ${theme.palette.darkOpticalScreen} 衬托亮纹，但外层页面、顶栏、卡片与底部控制条仍必须保持宣纸暖底 ${theme.palette.paperBg}。
- 当前学科为 ${domainInfo.label}，严禁加入与题意无关的亭台楼阁、苗银、蜡染或建筑地标装饰，保持洁净温润的物理实验台。`
    : `【视觉美学 · ${theme.name}（零贵州风土）】
- 当前学科为 ${domainInfo.label}，严禁加入任何贵州风土、苗银、蜡染、建筑地标等装饰元素！
- 推荐色卡：学术深蓝背景 ${theme.palette.canvasBg}，主蓝 ${theme.palette.primaryBlue}，网格线 ${theme.palette.gridLine}，高亮青 ${theme.palette.cyanAccent}，电场/高亮琥珀 ${theme.palette.amberAccent}，矢量色（仅用于独立定量受力分析图：速度 #22C55E，受力 #EF4444，磁场 #38BDF8）。`;

  const isMechanics = domainInfo.domain === 'kinematics_mechanics';
  const qualitativeOrQuantRule = enrichQuantitative
    ? `4. 【定量分析双画布增量扩展铁律（极重要）】：
   - 必须在**完整保留原定性 HTML 的 3D/2D 物理情景、物体模型与运动方程**的基础上做增量丰富，严禁破坏原有流畅动画！
   - 【绝对禁止】仍严禁在原定性情景的运动物体上叠加受力箭头（ArrowHelper）、速度/加速度矢量或浮动标注！原定性情景画布必须保持纯净！
   - 【必须新增切换 UI】在顶栏或底栏显著位置增加一键切换按钮：「定性情景」 / 「定量分析（受力与运动）」（默认显示「定性情景」，点击即可在两个独立画布间平滑切换，且切换时不得重置仿真时钟）。
   - 【独立定量分析画布】切入「定量分析」后，全区域展示独立、清晰、不遮挡实物的定量分析视图（Flex/Grid 分区），包含：
     (a) 独立质点受力分析图画布（2D Canvas 或 SVG FBD）：将研究对象抽象为质点（圆点/小方块），随仿真时钟实时动态绘制各分力/合力矢量箭头（如 mg、F_N、f、T 等）及正交分解虚线与规范符号；
     (b) 机械运动定量描述与实时数据区：实时同步当前时刻的位移、速率、加速度、支持力/拉力数值、当前物理阶段与核心公式推导，以及一条简洁的实时运动或受力变化曲线（2D Canvas 绘图）；
   - 两个画布共享同一套物理状态与底部横排播放/暂停/重置/倍速控制条（所有按钮横向排列、white-space:nowrap，禁止竖排挤压）。`
    : isMechanics
      ? `4. 【力学/运动学定性情景纯净铁律与防遮挡分区（极重要）】：
   - 本阶段仅构建纯净的「定性情景演示」画布！**绝对禁止**在运动物体上直接绘制受力箭头（严禁在 3D 物体上挂 THREE.ArrowHelper）、速度/加速度矢量箭头或浮动文字标注！物体与装置只需以干净、直观的物理形态呈现真实运动过程。
   - 不在本阶段堆砌复杂的受力分析图或大段定量公式侧边栏（定量分析将在教师确认定性准确后再按需扩展到独立画布）；页面仅保留三区严格 Flex 分区：极简顶栏（标题 + 计时） + 满宽纯净 3D/2D 情景画布 + 底部横排控制条（播放/暂停、重置、0.5×/1×/2×、视角复位）。
   - 严禁将任何卡片或按钮用 "position:absolute/fixed" 悬浮盖住画布主体；所有控制按钮必须横向排列（"display:flex; flex-wrap:wrap; align-items:center; gap:8px"）且文字 "white-space:nowrap"。
   - 监听画布容器尺寸变化（window resize 与 ResizeObserver），按容器真实宽高更新 renderer 与 camera，保证所有主要物理对象完整居中在画布视野内。`
      : `4. 【页面分区与防遮挡铁律（极重要）】：
   - 整个 HTML 页面必须采用严格的 Flex/Grid 分区布局，将「3D/2D 渲染画布」「读数卡片」「底部横排控制条」物理隔离，严禁悬浮遮挡画布主体。
   - 所有控制按钮必须横向排列（"display:flex; flex-wrap:wrap; align-items:center; gap:8px"）且文字 "white-space:nowrap"。
   - 监听画布容器尺寸变化（window resize 与 ResizeObserver），按容器真实宽高更新 renderer 与 camera，保证所有主要物理对象完整居中在画布视野内。`;

  const systemPrompt = `你是精通高中物理与 Three.js r128 的前端工程大师。根据题目与物理蓝图，生成可直接运行且支持离线导出的完整单文件 HTML 演示。

【工程硬契约（违反任意一条会导致体检失败）】
1. 仅输出可被 JSON.parse 直接解析的标准 JSON，禁止任何 Markdown 围栏、前言或解释：
   {"sceneMetadata":{"title":"<=20字","objects":["主要物体"],"parameters":[{"name":"参数","value":"值"}],"description":"<=30字","presentationBounds":{"min":[x,y,z],"max":[x,y,z]}},"sceneCode":"<!doctype html>...</html>"}
2. sceneCode 必须严格按顺序使用普通 <script> 引入且仅允许这两个外部地址（不得使用 type="module"、<link href>、fetch、import()、@import、iframe）：
   <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script>
   <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
3. 相机与维度铁律（${dimension}）：
   ${is2D
      ? '- 必须且仅使用 THREE.OrthographicCamera（代码中严禁出现 PerspectiveCamera 字样），建立正视/侧视平面视角，并显式设置 controls.enableRotate = false（保留缩放与平移）。presentationBounds 的 z 轴必须满足 min < max（如 -1 到 1）。'
      : '- 必须且仅使用 THREE.PerspectiveCamera（代码中严禁出现 OrthographicCamera 字样）与 THREE.OrbitControls，允许旋转、缩放、平移。'}
${qualitativeOrQuantRule}
5. 动画与物理精度：
   - 仅保留一条 requestAnimationFrame 循环；每帧按 dt * (window.speedMultiplier || 1) 推进，dt 上限 clamp 到 0.05s，复杂过程用子步积分防穿透。
   - 信息栏与控制条文字保持简短清晰（严禁放长篇大论或题目原文）。
   - 弹簧两端必须每帧跟随物体连续伸缩；支撑面离边看球心投影；无冲量状态切换继承上一阶段位置与速度。
   - 若 window.PhysicsSceneHelpers 存在，优先调用 fitCameraToBounds / registerScene，但不存在时也能独立正常运行。
   - 绝不能产生 NaN / Infinity；若 WebGL 或 THREE 加载失败，在页面显示友好错误提示。
   - 严禁在外层使用静默吞错的 try/catch（若捕获初始化异常，处理提示后必须重新 throw 抛出，让宿主沙盒能第一时间拿到准确错误并自动修复）。

${styleBlock}`;

  const userSections = [];
  if (questionText) userSections.push(`【题目原文】\n${questionText}`);
  if (description && description !== questionText) userSections.push(`【教师补充描述】\n${description}`);
  if (plan) {
    userSections.push(`【节点 2 物理内核与 3D 规划蓝图（请严格按其中的分阶段方程、临界条件与参数落实）】\n${JSON.stringify(plan, null, 2)}`);
  } else if (structured) {
    userSections.push(`【结构化辅助信息（规划已降级，请直接严谨推导物理过程）】\n${JSON.stringify(structured)}`);
  }

  if (snippets.length > 0 && !enrichQuantitative) {
    userSections.push(`【可复用物理构件参考积木（按需采用并融入单文件内联 script）】\n${snippets.map((s) => s.code).join('\n\n')}`);
  }

  if (enrichQuantitative && previousSceneCode) {
    userSections.push([
      '【增量加入定量分析画布模式】',
      '教师已确认下方定性情景演示准确无误，现在请求在保持原定性情景纯净（物体上绝不画箭头）的前提下，增量新增「定性情景 / 定量分析」一键切换按钮及独立「定量分析」画布（含实时 2D 质点受力分析图 + 机械运动定量描述与实时曲线），并与原定性情景共享仿真时钟。',
      instruction ? `【教师补充要求】${instruction}` : '',
      `【已确认准确的定性演示 HTML 代码】\n${previousSceneCode}`,
    ].filter(Boolean).join('\n'));
  } else if (instruction) {
    if (previousSceneCode) {
      userSections.push(`【增量修改模式】请优先基于下方既有代码保留未修改的物理与交互，落实本次教师意见：\n【此前修改历史】${JSON.stringify(previousHistory || [])}\n【本次教师意见】${instruction}\n【当前场景代码】\n${previousSceneCode}`);
    } else {
      userSections.push(`【教师二次定制要求（已绕过本地成品整页，请重新合成满足该定制要求的专属演示）】\n${instruction}`);
    }
  }

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userSections.join('\n\n') },
  ];
}

function buildRepairMessages({ questionText, description, dimension, sceneCode, sceneMetadata, errors }) {
  return [
    {
      role: 'system',
      content: `你是 Three.js r128 与高中物理代码修复专家。下面这份单文件 HTML 物理演示在体检或首帧运行时报错。
请你只针对报错列表做最小精准修复，保留原有物理逻辑、数值、画面与交互，修复所有语法、依赖、相机维度与运行时缺陷，同时确保定性情景物体上不叠加受力/运动箭头、控制条横排不遮挡物理主体，且禁止静默吞错的 try/catch。
严格返回标准 JSON（禁止 Markdown 围栏与额外文字）：
{"sceneMetadata":${JSON.stringify(sceneMetadata || { title: '物理交互演示', objects: ['物理对象'], parameters: [], description: '', presentationBounds: { min: [-6, -2, -4], max: [6, 6, 4] } })},"sceneCode":"完整修复后的 <!doctype html>...</html>"}`,
    },
    {
      role: 'user',
      content: [
        `目标维度：${dimension}`,
        questionText ? `题目：${questionText}` : '',
        description && description !== questionText ? `补充描述：${description}` : '',
        `【必须修复的错误列表】\n${errors.map((e, i) => `${i + 1}. ${e}`).join('\n')}`,
        `【待修复 HTML 代码】\n${sceneCode}`,
      ].filter(Boolean).join('\n\n'),
    },
  ];
}

function normalizeSceneParams(params = {}) {
  const questionText = String(params.questionText ?? '').trim();
  const description = String(params.description ?? '').trim();
  const dimension = params.dimension === '2D' ? '2D' : '3D';
  const instruction = String(params.instruction ?? '').trim();
  const qualityTier = ['basic', 'enhanced', 'premium'].includes(params.qualityTier)
    ? params.qualityTier
    : 'basic';
  const enrichQuantitative = Boolean(params.enrichQuantitative);
  const isUpgrade = qualityTier !== 'basic';
  const isModification = Boolean(params.isModification || instruction || params.previousSceneCode || enrichQuantitative);
  return {
    questionText,
    description,
    primaryText: questionText || description,
    dimension,
    instruction,
    qualityTier,
    enrichQuantitative,
    isUpgrade,
    isModification,
    bypassCache: Boolean(params.bypassCache || params.skipCache || isUpgrade || enrichQuantitative),
    skipLocalAsset: Boolean(params.skipLocalAsset || isModification || isUpgrade),
    forcePureStyle: Boolean(params.forcePureStyle),
    structured: params.structured,
    effectivePreviousCode: qualityTier === 'premium' ? null : (params.previousSceneCode || null),
    previousHistory: qualityTier === 'premium' ? [] : (params.previousHistory || []),
  };
}

function planSummaryOf(plan, snippetIds, fallbackDomain = '') {
  if (!plan) return null;
  return {
    title: plan.title,
    physicsDomain: plan.physicsDomain || fallbackDomain,
    phaseCount: plan.phases.length,
    phases: plan.phases.map((p) => p.name).slice(0, 6),
    idealizedAssumptions: plan.idealizedAssumptions || [],
    snippetIds,
  };
}

function buildFinalPayload({
  checkpoint,
  validated,
  snippetIds,
  coderModel,
  coderUsage,
  fallbackUsed,
  fallbackReason,
  selfHealed,
}) {
  const { params, cacheKey, domainInfo, theme, plannerProvider, plannerModel, plannerUsage, plannerDegraded, plannerDegradeReason, plan, startedAt } = checkpoint;
  const planSummary = planSummaryOf(plan, snippetIds, domainInfo.label);
  return {
    is_local_asset: false,
    cached: false,
    cacheKey,
    sceneCode: validated.sceneCode,
    sceneMetadata: validated.sceneMetadata,
    pipeline: {
      route: 'orchestrated',
      qualityTier: params.qualityTier,
      hasQuantitative: params.enrichQuantitative,
      plannerProvider,
      domain: domainInfo.domain,
      domainLabel: domainInfo.label,
      allowGuizhouStyle: domainInfo.allowGuizhouStyle,
      themeId: theme.id,
      themeName: theme.name,
      plannerModel,
      plannerDegraded,
      plannerDegradeReason,
      coderModel,
      fallbackUsed,
      fallbackReason,
      selfHealed,
      warnings: validated.warnings,
      planSummary,
      usage: {
        planner: plannerUsage,
        coder: coderUsage,
      },
      elapsedMs: Math.round(Date.now() - startedAt),
    },
  };
}

async function persistSceneCache(store, { checkpoint, validated, snippetIds, coderModel, fallbackUsed }) {
  const { params, domainInfo, theme, plannerModel, plannerDegraded } = checkpoint;
  // 基础档：无源码增量修改时落盘；升档：无个人反馈/定制意见时覆写公共缓存键
  const shouldWriteCache = !params.enrichQuantitative && !params.instruction
    && (!params.effectivePreviousCode || params.isUpgrade);
  if (!shouldWriteCache) return;
  const publicCacheKey = await buildSceneCacheKey({
    questionText: params.questionText,
    description: params.description,
    dimension: params.dimension,
    instruction: '',
    forcePureStyle: params.forcePureStyle,
  });
  await store.setScene(publicCacheKey, {
    sceneCode: validated.sceneCode,
    sceneMetadata: validated.sceneMetadata,
    qualityTier: params.qualityTier,
    domain: domainInfo.domain,
    themeId: theme.id,
    plannerModel,
    coderModel,
    degraded: plannerDegraded,
    fallbackUsed,
    planSummary: planSummaryOf(checkpoint.plan, snippetIds, domainInfo.label),
  });
}

/**
 * 第 1 棒：缓存/本地库/学科域判定/物理规划。命中缓存或本地精品库时直接返回 done。
 */
export async function runPlanStage(rawParams, {
  env = process.env,
  index = null,
  cacheStore = null,
  onEvent = () => {},
  signal,
  deadlineAt,
  streamIdleMs = 25_000,
} = {}) {
  const startedAt = Date.now();
  const params = normalizeSceneParams(rawParams);
  const {
    questionText, description, primaryText, dimension, instruction,
    qualityTier, enrichQuantitative, bypassCache, skipLocalAsset, forcePureStyle,
  } = params;

  if (!primaryText) {
    throw new Error('缺少题目文本或物理情境描述');
  }

  const store = cacheStore ?? getDefaultSceneCache();
  const cacheKey = await buildSceneCacheKey({
    questionText,
    description,
    dimension,
    instruction,
    forcePureStyle,
  });

  // 节点 0A：查 L2 本地场景缓存（仅基础档且非带源码增量修改时查重）
  if (!bypassCache && !params.effectivePreviousCode) {
    onEvent('stage', { stage: 'cache_check', label: '正在检索本地历史缓存…', qualityTier });
    const cached = await store.getScene(cacheKey);
    if (cached?.sceneCode) {
      const payload = {
        is_local_asset: false,
        cached: true,
        cacheKey,
        sceneCode: cached.sceneCode,
        sceneMetadata: cached.sceneMetadata,
        pipeline: {
          route: 'cache',
          qualityTier: cached.qualityTier || 'basic',
          domain: cached.domain,
          themeId: cached.themeId,
          plannerModel: cached.plannerModel,
          coderModel: cached.coderModel,
          plannerDegraded: Boolean(cached.degraded),
          fallbackUsed: Boolean(cached.fallbackUsed),
          selfHealed: false,
          planSummary: cached.planSummary,
          elapsedMs: Math.round(Date.now() - startedAt),
        },
      };
      onEvent('result', payload);
      return { done: true, result: payload };
    }
  }

  // 节点 0B：查本地精品模型库（零大模型）
  if (!skipLocalAsset) {
    onEvent('stage', { stage: 'local_route', label: '正在检索本地精品物理模型库…' });
    const assetIndex = index ?? await loadLocalAssetIndex();
    const route = routeQuestion(primaryText, assetIndex);
    if (route.kind === 'local') {
      const payload = {
        is_local_asset: true,
        cached: false,
        route: route.branch,
        asset: { ...route.model, html_url: route.model.htmlPath },
        matched_terms: route.matchedTerms,
        score: route.score,
        pipeline: {
          route: route.branch,
          modelId: route.model.id,
          elapsedMs: Math.round(Date.now() - startedAt),
        },
      };
      onEvent('result', payload);
      return { done: true, result: payload };
    }
  }

  // 学科域闸门（纯代码决定是否放行 RAG 2）
  const domainInfo = classifyPhysicsDomain(questionText, {
    extraText: `${description}\n${instruction}`,
    forcePureStyle,
  });
  const styleLib = await loadStyleLibrary();
  const theme = styleLib.themes[domainInfo.themeId] || styleLib.themes['guizhou-warm'];

  onEvent('stage', {
    stage: 'domain_gate',
    label: `学科判定：${domainInfo.label} · 启用${theme.name}`,
    domain: domainInfo.domain,
    domainLabel: domainInfo.label,
    allowGuizhouStyle: domainInfo.allowGuizhouStyle,
    themeId: theme.id,
    themeName: theme.name,
  });

  // 节点 2：物理内核与 3D 规划
  let plan = null;
  let plannerModel = null;
  let plannerUsage = null;
  let plannerDegraded = false;
  let plannerDegradeReason = null;
  const skipPlannerForRefine = (qualityTier === 'enhanced' || enrichQuantitative) && Boolean(params.effectivePreviousCode);
  const plannerProvider = qualityTier === 'premium' ? 'qwen-premium' : 'deepseek';
  const plannerEffort = qualityTier === 'basic' ? 'low' : 'high';

  if (skipPlannerForRefine) {
    onEvent('stage', {
      stage: 'planned',
      qualityTier,
      enrichQuantitative,
      label: enrichQuantitative
        ? '保留已确认的定性情景，等待进入「定量分析」独立画布增量生成…'
        : '一般满意精修档：保留当前场景结构，等待进入高强度定向精修…',
    });
  } else {
    onEvent('stage', {
      stage: 'planning',
      qualityTier,
      plannerProvider,
      label: qualityTier === 'premium'
        ? '正在使用高参数模型 qwen4-max（高强度思考）重新推导物理蓝图，可能会耗费更多时间，请稍等…'
        : plannerEffort === 'high'
          ? '物理规划引擎 deepseek-flash（高强度思考）正在推导方程与 3D 结构蓝图…'
          : '基础极速档：deepseek-flash 正在快速推导物理方程与 3D 蓝图…',
    });

    const plannerBaseMessages = buildPlannerMessages({
      questionText,
      description,
      structured: params.structured,
      dimension,
      instruction,
      domainInfo,
      theme,
    });

    let lastPlanErrors = [];
    let lastPlanRaw = '';
    // 规划重试共享本棒剩余预算；超过预算自动降级，把时间让给代码合成棒。
    const plannerDeadline = deadlineAt ? Math.min(deadlineAt, Date.now() + 100_000) : Infinity;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const remaining = plannerDeadline - Date.now();
      if (remaining <= 0) break;
      try {
        const messages = attempt === 1
          ? plannerBaseMessages
          : [
            ...plannerBaseMessages,
            { role: 'assistant', content: lastPlanRaw.slice(0, 3000) || '{}' },
            {
              role: 'user',
              content: `上一次规划 JSON 未通过校验，请立即修正并仅输出合法 JSON：\n${lastPlanErrors.map((e, i) => `${i + 1}. ${e}`).join('\n')}`,
            },
          ];

        let lastEmitAt = 0;
        const planRes = await callPlannerModel({
          messages,
          env,
          provider: plannerProvider,
          reasoningEffort: plannerEffort,
          timeoutMs: Number.isFinite(remaining) ? remaining : undefined,
          streamIdleMs: Number.isFinite(remaining) ? streamIdleMs : undefined,
          signal,
          onReasoningDelta: (_chunk, totalLen) => {
            const now = Date.now();
            if (now - lastEmitAt > 600) {
              lastEmitAt = now;
              onEvent('progress', {
                stage: 'planning',
                qualityTier,
                thinkingChars: totalLen,
                attempt,
                label: qualityTier === 'premium'
                  ? `高参数模型 qwen4-max 深度思考中（已思考 ${totalLen} 字，耗时稍长请耐心等待）…`
                  : `物理规划推导中（已思考 ${totalLen} 字）…`,
              });
            }
          },
        });
        plannerModel = planRes.model;
        plannerUsage = planRes.usage;
        lastPlanRaw = planRes.content || '';
        console.log(`[orchestrator][planner] tier=${qualityTier} provider=${plannerProvider} attempt=${attempt} model=${plannerModel} elapsed=${planRes.elapsedMs}ms finish=${planRes.finishReason} reasoning=${planRes.reasoning?.length || 0} content=${lastPlanRaw.length}`);
        if (!lastPlanRaw.trim()) {
          throw new Error(`规划模型返回空内容（finish_reason=${planRes.finishReason || 'unknown'}，reasoningChars=${planRes.reasoning?.length || 0}）`);
        }
        const candidate = extractJsonObject(lastPlanRaw);
        const check = validatePhysicsPlan(candidate);
        if (check.ok) {
          plan = candidate;
          break;
        }
        lastPlanErrors = check.errors;
        console.warn(`[orchestrator][planner] 第 ${attempt} 次蓝图校验未通过：${check.errors.join('；')}`);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        lastPlanErrors = [error.message || '规划模型异常'];
        console.warn(`[orchestrator][planner] 第 ${attempt} 次规划失败：${error.message}`);
        if (error?.status === 401 || error?.code === 'UPSTREAM_TIMEOUT' || error?.code === 'MISSING_API_KEY' || error?.code === 'UPSTREAM_STREAM_STALLED') {
          break;
        }
      }
    }

    if (!plan) {
      plannerDegraded = true;
      plannerDegradeReason = lastPlanErrors.join('；') || '物理规划超时或格式异常';
      onEvent('stage', {
        stage: 'planning_degraded',
        qualityTier,
        label: '规划阶段已自动降级，切换高思考强度直出代码…',
        reason: plannerDegradeReason,
      });
    } else {
      onEvent('stage', {
        stage: 'planned',
        qualityTier,
        label: `物理蓝图就绪：${plan.phases.length} 个物理阶段 · ${plan.objects.length} 个构件`,
        planSummary: {
          title: plan.title,
          physicsDomain: plan.physicsDomain || domainInfo.label,
          phaseCount: plan.phases.length,
          phases: plan.phases.map((p) => p.name).slice(0, 6),
          snippetIds: plan.snippetIds || [],
        },
      });
    }
  }

  return {
    done: false,
    checkpoint: {
      params,
      cacheKey,
      domainInfo,
      theme,
      plannerProvider,
      plannerModel,
      plannerUsage,
      plannerDegraded,
      plannerDegradeReason,
      plan,
      startedAt,
    },
  };
}

/**
 * 第 2 棒：HTML 代码合成 + 静态体检。体检不过时返回可序列化的自愈中间态。
 */
export async function runCodeStage(checkpoint, {
  env = process.env,
  cacheStore = null,
  onEvent = () => {},
  signal,
  deadlineAt,
  stepBudgetMs = 0,
  preferFallback = false,
} = {}) {
  const { params, domainInfo, theme, plan, plannerDegraded } = checkpoint;
  const {
    questionText, description, dimension, instruction,
    qualityTier, enrichQuantitative, structured, effectivePreviousCode, previousHistory,
  } = params;

  const coderHighEffort = plannerDegraded || qualityTier === 'enhanced' || qualityTier === 'premium';
  const allowVectorArrow = !(domainInfo.domain === 'kinematics_mechanics' && !enrichQuantitative);
  const snippets = selectSnippetsForCoder(plan?.snippetIds || [], domainInfo.domain, { allowVectorArrow });
  const snippetIds = snippets.map((s) => s.id);
  const coderMessages = buildCoderMessages({
    questionText,
    description,
    structured,
    dimension,
    instruction,
    previousSceneCode: effectivePreviousCode,
    previousHistory,
    domainInfo,
    theme,
    plan,
    snippets,
    enrichQuantitative,
  });

  onEvent('stage', {
    stage: 'coding',
    qualityTier,
    enrichQuantitative,
    label: enrichQuantitative
      ? '正在基于当前定性情景增量生成「定量分析」画布（质点受力图 + 运动曲线 + 切换按钮）…'
      : coderHighEffort
        ? '代码引擎 deepseek-flash（高强度思考模式）正在精修构建交互场景，请稍候…'
        : '代码引擎 deepseek-flash 正在按物理蓝图合成纯净定性场景…',
    highEffort: coderHighEffort,
    snippetIds,
  });

  let lastCodeEmitAt = 0;
  let newlineCount = 0;
  let fallbackNotice = null;
  const coderRes = await callCoderModel({
    messages: coderMessages,
    env,
    highEffort: coderHighEffort,
    deadlineAt,
    stepBudgetMs,
    preferFallback,
    signal,
    onFallback: (info) => {
      newlineCount = 0;
      lastCodeEmitAt = 0;
      fallbackNotice = info;
      onEvent('stage', {
        stage: 'coder_fallback',
        label: `DeepSeek 响应异常，已自动切换百炼 ${info.toModel} 极速兜底合成…`,
        ...info,
      });
    },
    onContentDelta: (chunk, totalChars) => {
      for (let i = 0; i < chunk.length; i += 1) {
        if (chunk.charCodeAt(i) === 10) newlineCount += 1;
      }
      const now = Date.now();
      if (now - lastCodeEmitAt > 350) {
        lastCodeEmitAt = now;
        onEvent('progress', {
          stage: 'coding',
          chars: totalChars,
          lines: Math.max(1, newlineCount),
          label: `正在合成场景代码（已输出 ${totalChars} 字符 / 约 ${Math.max(1, newlineCount)} 行）…`,
        });
      }
    },
  });

  onEvent('stage', { stage: 'validating', label: '正在执行静态代码与物理契约体检…' });
  const validated = validateScenePayload(coderRes.content, dimension, {
    themeId: checkpoint.theme?.id,
    allowGuizhouStyle: checkpoint.domainInfo?.allowGuizhouStyle,
  });
  const fallbackUsed = Boolean(coderRes.fallbackUsed);
  const fallbackReason = fallbackNotice?.reason || coderRes.fallbackReason || null;

  if (!validated.ok) {
    return {
      done: false,
      needsHeal: true,
      healCheckpoint: {
        ...checkpoint,
        snippetIds,
        draftSceneCode: validated.sceneCode || coderRes.content || '',
        draftSceneMetadata: validated.sceneMetadata,
        validationErrors: validated.errors,
        coderModel: coderRes.model,
        coderUsage: coderRes.usage,
        fallbackUsed,
        fallbackReason,
      },
    };
  }

  const store = cacheStore ?? getDefaultSceneCache();
  await persistSceneCache(store, {
    checkpoint,
    validated,
    snippetIds,
    coderModel: coderRes.model,
    fallbackUsed,
  });
  const result = buildFinalPayload({
    checkpoint,
    validated,
    snippetIds,
    coderModel: coderRes.model,
    coderUsage: coderRes.usage,
    fallbackUsed,
    fallbackReason,
    selfHealed: false,
  });
  onEvent('result', result);
  return { done: true, result };
}

/**
 * 第 3 棒：按需自愈修复 + 复检。
 */
export async function runHealStage(healCheckpoint, {
  env = process.env,
  cacheStore = null,
  onEvent = () => {},
  signal,
  deadlineAt,
  stepBudgetMs = 0,
  preferFallback = false,
} = {}) {
  const { params, draftSceneCode, draftSceneMetadata, validationErrors } = healCheckpoint;
  const { questionText, description, dimension } = params;
  const checkpoint = { ...healCheckpoint };
  const snippetIds = healCheckpoint.snippetIds || [];

  onEvent('stage', {
    stage: 'self_healing',
    label: `检测到 ${validationErrors.length} 项代码契约问题，正在自动定点自愈…`,
    errors: validationErrors,
  });

  const repairMessages = buildRepairMessages({
    questionText,
    description,
    dimension,
    sceneCode: draftSceneCode,
    sceneMetadata: draftSceneMetadata,
    errors: validationErrors,
  });
  let fallbackNotice = null;
  const repairRes = await callCoderModel({
    messages: repairMessages,
    env,
    highEffort: false,
    deadlineAt,
    stepBudgetMs,
    preferFallback,
    signal,
    onFallback: (info) => {
      fallbackNotice = info;
      onEvent('stage', {
        stage: 'coder_fallback',
        label: `自愈修复切换百炼 ${info.toModel} 兜底…`,
        ...info,
      });
    },
  });
  const fallbackUsed = Boolean(healCheckpoint.fallbackUsed || repairRes.fallbackUsed);
  const fallbackReason = fallbackNotice?.reason || healCheckpoint.fallbackReason || repairRes.fallbackReason || null;

  const rechecked = validateScenePayload(repairRes.content, dimension, {
    themeId: checkpoint.theme?.id,
    allowGuizhouStyle: checkpoint.domainInfo?.allowGuizhouStyle,
  });
  if (!rechecked.ok) {
    throw new Error(`场景代码体检与自愈均未通过：${rechecked.errors.join('；')}`);
  }

  const store = cacheStore ?? getDefaultSceneCache();
  await persistSceneCache(store, {
    checkpoint,
    validated: rechecked,
    snippetIds,
    coderModel: repairRes.model,
    fallbackUsed,
  });
  const result = buildFinalPayload({
    checkpoint,
    validated: rechecked,
    snippetIds,
    coderModel: repairRes.model,
    coderUsage: repairRes.usage,
    fallbackUsed,
    fallbackReason,
    selfHealed: true,
  });
  onEvent('result', result);
  return { done: true, result };
}

/**
 * 本地 / SSE 兼容入口：依次串联三棒，行为与旧版 orchestrateScene 保持一致。
 */
export async function orchestrateScene(params, {
  env = process.env,
  index = null,
  cacheStore = null,
  onEvent = () => {},
  signal,
  deadlineAt,
} = {}) {
  const planOutcome = await runPlanStage(params, {
    env, index, cacheStore, onEvent, signal, deadlineAt,
  });
  if (planOutcome.done) return planOutcome.result;
  const codeOutcome = await runCodeStage(planOutcome.checkpoint, {
    env, cacheStore, onEvent, signal, deadlineAt,
  });
  if (codeOutcome.done) return codeOutcome.result;
  const healOutcome = await runHealStage(codeOutcome.healCheckpoint, {
    env, cacheStore, onEvent, signal, deadlineAt,
  });
  return healOutcome.result;
}

/**
 * 首帧运行期自愈接口（POST /api/scene/repair）：仅当 iframe 首帧运行报错时触发，最多 1 次。
 */
export async function repairSceneRuntime({
  questionText = '',
  description = '',
  dimension = '3D',
  sceneCode = '',
  sceneMetadata = null,
  runtimeError = '',
}, { env = process.env, signal } = {}) {
  const startedAt = performance.now();
  if (!sceneCode || !runtimeError) {
    throw new Error('缺少待修复的 sceneCode 或 runtimeError');
  }
  const messages = buildRepairMessages({
    questionText,
    description,
    dimension: dimension === '2D' ? '2D' : '3D',
    sceneCode,
    sceneMetadata,
    errors: [`浏览器沙盒首帧运行报错：${String(runtimeError).slice(0, 400)}`],
  });
  const res = await callCoderModel({
    messages,
    env,
    highEffort: true,
    signal,
  });
  const validated = validateScenePayload(res.content, dimension === '2D' ? '2D' : '3D');
  if (!validated.ok) {
    throw new Error(`运行时自愈后的代码未通过体检：${validated.errors.join('；')}`);
  }
  return {
    sceneCode: validated.sceneCode,
    sceneMetadata: validated.sceneMetadata,
    repairMeta: {
      model: res.model,
      fallbackUsed: res.fallbackUsed,
      elapsedMs: Math.round(performance.now() - startedAt),
    },
  };
}

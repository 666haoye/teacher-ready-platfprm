// AI 出题后端自动化测试：覆盖入参校验、可插拔出题依据注入、JSON 解析自愈、
// 跨厂商兜底、POST /api/quiz/generate HTTP 路由及离线 HTML 试卷导出安全性（XSS 转义）

import assert from 'node:assert/strict';
import http from 'node:http';
import { createAppServer } from '../server/index.js';
import { buildQuizMessages, normalizeQuizRequest } from '../server/quizPromptSpec.js';
import { extractJsonObject, validateAndNormalizeQuiz } from '../server/quizGenerator.js';
import { buildOfflineQuizHtml } from '../src/quiz/quizExport.js';

// 1. 入参校验与上限防护
assert.throws(() => normalizeQuizRequest({}), /请至少填写/, '空输入应被拦截');
assert.throws(() => normalizeQuizRequest({ topic: '牛顿定律', counts: { single: 0 } }), /至少选择 1 道/, '0 题应被拦截');
assert.throws(
  () => normalizeQuizRequest({ topic: '牛顿定律', counts: { single: 4, multiple: 3 } }),
  /单次最多生成 6 道/,
  '超过上限应被拦截',
);
const norm = normalizeQuizRequest({
  topic: '平抛运动与斜面结合',
  difficulty: 'gaokao',
  counts: { single: 2, calculation: 1 },
});
assert.equal(norm.mode, 'topic');
assert.equal(norm.totalQuestions, 3);
assert.equal(norm.difficulty, 'gaokao');
console.log('PASS 1/5 入参标准化与超限防护通过');

// 2. 可插拔出题依据注入校验
const msgs = buildQuizMessages(
  normalizeQuizRequest({
    referenceText: '一物块从斜面顶端静止滑下...',
    difficulty: 'standard',
    counts: { single: 1 },
    customGuidelines: '【校本细则】所有数值须为整数且 g=10 m/s²',
  }),
  { QUIZ_CUSTOM_GUIDELINES: '【教研规范】紧密结合核心素养物理观念' },
);
assert.equal(msgs.length, 2);
assert.match(msgs[0].content, /紧密结合核心素养物理观念/, '环境变量出题依据应自动注入 system prompt');
assert.match(msgs[0].content, /所有数值须为整数/, '请求级出题依据应自动注入 system prompt');
assert.match(msgs[1].content, /举一反三/, '存在参考原题时应自动切换为变式题模式');
console.log('PASS 2/5 可插拔出题依据与变式模式提示词组装通过');

// 3. JSON 健壮提取与结构化校验
const dirtyJson = '以下是生成的试卷：\n```json\n{"title":"抛体测试","questions":[{"type":"single","stem":"某球平抛...","options":["A. 1s","B. 2s","C. 3s","D. 4s"],"answer":"B","analysis":"由 h=1/2gt² 得 t=2s","knowledgePoints":["平抛运动"],"commonMistakes":"混淆竖直与水平方向",},]}\n```';
const extracted = extractJsonObject(dirtyJson);
const validated = validateAndNormalizeQuiz(extracted, norm);
assert.equal(validated.questions.length, 1);
assert.equal(validated.totalScore, 4);
assert.equal(validated.questions[0].typeLabel, '单选题');
assert.throws(
  () => validateAndNormalizeQuiz({
    title: '草稿测试',
    questions: [{
      type: 'calculation',
      stem: '某物块沿斜面下滑',
      options: [],
      answer: '2.5 s',
      analysis: '*(注：此处修正思考)* 自我纠错：刚才草稿里写的 2.5s 是错误的，应为 3s',
    }],
  }, norm),
  /草稿自我纠错/,
  '包含模型草稿自纠泄漏词时必须被校验层拦截',
);
console.log('PASS 3/5 脏 JSON 剥离修复、草稿泄漏拦截与试卷结构校验通过');

// 4. 离线 HTML 试卷导出与 XSS 转义防护（含安全 **粗体** 渲染）
const xssQuiz = {
  ...validated,
  title: '物理卷 <script>alert(1)</script>',
  questions: [{
    ...validated.questions[0],
    stem: '若 v < 10 & a > 0，求 <img src=x onerror=alert(1)>',
    analysis: '**受力分析**：重力与支持力合成，严禁执行 **<script>alert(2)</script>**',
  }],
};
const offlineHtml = buildOfflineQuizHtml(xssQuiz, 'student');
assert.ok(offlineHtml.includes('data-edition="student"'), '应包含学生版默认标记');
assert.ok(offlineHtml.includes('data-set-edition="teacher"'), '离线 HTML 应内置教师版切换按钮');
assert.ok(offlineHtml.includes('@media print'), '离线 HTML 应内置打印样式');
assert.ok(!offlineHtml.includes('<script>alert(1)</script>'), '标题中的脚本标签必须被转义');
assert.ok(!offlineHtml.includes('<script>alert(2)</script>'), '粗体包裹的脚本标签也必须被转义');
assert.ok(!offlineHtml.includes('<img src=x onerror=alert(1)>'), '题干中的恶意 HTML 必须被转义');
assert.ok(offlineHtml.includes('<strong>受力分析</strong>'), '解析中的 **粗体** 应安全渲染为 <strong>');
console.log('PASS 4/5 离线单文件 HTML 试卷导出、粗体渲染与 XSS 转义防护通过');

// 5. HTTP 路由集成测试（模拟 JSON 首轮损坏自动自愈 + 400/405 边界）
const originalFetch = globalThis.fetch;
let callCount = 0;

function sseOnce(content) {
  const chunk = `data: ${JSON.stringify({ id: 'q1', model: 'deepseek-flash', choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`;
  return new Response(new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode(chunk));
      ctrl.close();
    },
  }), { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

globalThis.fetch = async (url, init) => {
  const target = String(url);
  if (target.startsWith('http://127.0.0.1')) return originalFetch(url, init);
  callCount += 1;
  if (callCount === 1) {
    // 第一次故意返回损坏 JSON，验证自愈重试
    return sseOnce('{ broken json');
  }
  return sseOnce(JSON.stringify({
    title: '平抛运动随堂检测卷',
    subtitle: '必修第二册 · 第 5 章',
    suggestedMinutes: 15,
    questions: [
      {
        index: 1,
        type: 'single',
        score: 4,
        stem: '从距地面 20 m 高处水平抛出一小球，g = 10 m/s²，小球落地时间为（  ）',
        options: ['A. 1 s', 'B. 2 s', 'C. 3 s', 'D. 4 s'],
        answer: 'B',
        analysis: '竖直方向做自由落体运动，由 h = ½gt² 得 t = √(2×20/10) = 2 s。',
        knowledgePoints: ['平抛运动', '竖直方向自由落体'],
        commonMistakes: '误用水平初速度计算落地时间。',
      },
      {
        index: 2,
        type: 'calculation',
        score: 12,
        stem: '从高 45 m 处以 v₀ = 10 m/s 水平抛出一小球（g = 10 m/s²）。求：(1) 落地时间；(2) 水平射程。',
        options: [],
        answer: '(1) 3 s；(2) 30 m',
        analysis: '(1) t = √(2h/g) = 3 s；(2) x = v₀t = 10 × 3 = 30 m。',
        knowledgePoints: ['平抛运动规律'],
        commonMistakes: '忘记写单位或错把速度当位移。',
      },
    ],
  }));
};

const server = createAppServer({
  env: {
    DEEPSEEK_API_KEY: 'mock-ds',
    DEEPSEEK_BASE_URL: 'https://mock-ds.invalid',
    QWEN_API_KEY: 'mock-qwen',
    QWEN_BASE_URL: 'https://mock-qwen.invalid/v1',
  },
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

function reqHttp(pathStr, method = 'POST', body = null) {
  const payload = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: pathStr,
      method,
      headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {},
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (payload) req.end(payload);
    else req.end();
  });
}

try {
  const getResp = await reqHttp('/api/quiz/generate', 'GET');
  assert.equal(getResp.status, 405, 'GET /api/quiz/generate 应返回 405');

  const badResp = await reqHttp('/api/quiz/generate', 'POST', { topic: '', counts: { single: 2 } });
  assert.equal(badResp.status, 400, '空主题应返回 400');

  const okResp = await reqHttp('/api/quiz/generate', 'POST', {
    topic: '平抛运动基础规律',
    difficulty: 'basic',
    counts: { single: 1, calculation: 1 },
  });
  assert.equal(okResp.status, 200, `应返回 200，实际 ${okResp.status}: ${okResp.text}`);
  const data = JSON.parse(okResp.text);
  assert.equal(data.quiz.questions.length, 2);
  assert.equal(data.quiz.totalScore, 16);
  assert.equal(data.meta.attempts, 2, '首轮 JSON 损坏后应自动重试 1 次并成功');
  console.log('PASS 5/5 POST /api/quiz/generate 路由、405/400 边界与 JSON 自愈重试通过');
} finally {
  globalThis.fetch = originalFetch;
  await new Promise((resolve) => server.close(resolve));
}

// 高中物理 AI 出题核心服务：复用 server/aiGateway.js（自动继承重试与跨厂商兜底）
// 并对模型输出的 JSON 试题做健壮提取、结构化校验与 1 次带错自愈。

import { callCoderModel, GatewayError } from './aiGateway.js';
import {
  buildQuizMessages,
  normalizeQuizRequest,
  QUIZ_DIFFICULTIES,
  QUIZ_QUESTION_TYPES,
} from './quizPromptSpec.js';

/**
 * 从模型输出文本中健壮提取 JSON 对象（容忍 ```json 围栏与前后少量杂文）。
 */
export function extractJsonObject(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) throw new Error('模型返回内容为空');

  const stripped = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();

  const tryParse = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(stripped);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;

  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = stripped.slice(firstBrace, lastBrace + 1);
    parsed = tryParse(slice) || tryParse(slice.replace(/,\s*([}\]])/g, '$1'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  }

  throw new Error('模型输出不是合法的 JSON 试卷结构');
}

const LEAKED_DRAFT_RE = /(自我纠错|此处修正思考|修正思考|刚才草稿|草稿里写的|之前的草稿|草稿答案有误|现修正为标准解析|重新核对草稿|我在\s*stem|基于.*修正后|此处提供通用公式|见解析（)/;

/**
 * 规范化并校验单份试卷结构，确保前端渲染与 HTML 导出永不因缺字段崩溃，
 * 并拦截模型草稿自纠文本泄漏。
 */
export function validateAndNormalizeQuiz(rawQuiz, spec) {
  if (!rawQuiz || typeof rawQuiz !== 'object') {
    throw new Error('试卷根节点不是对象');
  }
  const rawQuestions = Array.isArray(rawQuiz.questions) ? rawQuiz.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('试卷未包含任何题目');
  }

  const questions = rawQuestions.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`第 ${idx + 1} 题格式无效`);
    }
    const rawType = String(item.type ?? '').trim().toLowerCase();
    const type = Object.hasOwn(QUIZ_QUESTION_TYPES, rawType) ? rawType : 'single';
    const typeMeta = QUIZ_QUESTION_TYPES[type];

    const stem = String(item.stem ?? '').trim();
    if (!stem) {
      throw new Error(`第 ${idx + 1} 题缺少题干`);
    }

    let options = [];
    if (typeMeta.hasOptions) {
      options = Array.isArray(item.options)
        ? item.options.map((opt) => String(opt ?? '').trim()).filter(Boolean)
        : [];
      if (options.length < 2) {
        throw new Error(`第 ${idx + 1} 题（${typeMeta.label}）缺少完整选项`);
      }
    }

    const answer = String(item.answer ?? '').trim();
    if (!answer) {
      throw new Error(`第 ${idx + 1} 题缺少标准答案`);
    }

    const analysis = String(item.analysis ?? '').trim() || '请结合相关物理规律逐步推导求解。';
    if (LEAKED_DRAFT_RE.test(analysis) || LEAKED_DRAFT_RE.test(answer)) {
      throw new Error(`第 ${idx + 1} 题包含草稿自我纠错文字，必须输出干净、自洽的正式解析与答案`);
    }
    const knowledgePoints = Array.isArray(item.knowledgePoints)
      ? item.knowledgePoints.map((k) => String(k ?? '').trim()).filter(Boolean).slice(0, 6)
      : [];
    const commonMistakes = String(item.commonMistakes ?? '').trim();

    const parsedScore = Number(item.score);
    const score = Number.isFinite(parsedScore) && parsedScore > 0
      ? Math.round(parsedScore)
      : typeMeta.defaultScore;

    return {
      index: idx + 1,
      type,
      typeLabel: typeMeta.label,
      score,
      stem,
      options,
      answer,
      analysis,
      knowledgePoints,
      commonMistakes,
    };
  });

  const totalScore = questions.reduce((sum, q) => sum + q.score, 0);
  const diffMeta = QUIZ_DIFFICULTIES[spec.difficulty];
  const parsedMinutes = Number(rawQuiz.suggestedMinutes);
  const suggestedMinutes = Number.isFinite(parsedMinutes) && parsedMinutes >= 5 && parsedMinutes <= 180
    ? Math.round(parsedMinutes)
    : Math.max(10, Math.min(90, questions.length * 5));

  const title = String(rawQuiz.title ?? '').trim()
    || `高中物理 · ${spec.chapterLabel || spec.topic.slice(0, 18) || '专题'}训练卷`;
  const subtitle = String(rawQuiz.subtitle ?? '').trim()
    || `${diffMeta.label} · 共 ${questions.length} 题 · 满分 ${totalScore} 分`;

  return {
    title,
    subtitle,
    difficulty: spec.difficulty,
    difficultyLabel: diffMeta.label,
    mode: spec.mode,
    suggestedMinutes,
    totalScore,
    generatedAt: new Date().toISOString(),
    questions,
  };
}

/**
 * 调用 AI 网关生成一份结构化物理试卷，带 1 次 JSON 格式自愈重试。
 */
export async function generateQuiz(rawBody, { env = process.env, signal } = {}) {
  const spec = normalizeQuizRequest(rawBody);
  const startedAt = performance.now();

  // 同步 HTTP 需稳定控制在网关 60s 时限内，全难度统一关闭深度思考极速直出，
  // 通过「先 analysis 推导、再 answer 抄写结论」的 JSON 字段顺序保证计算严谨自洽。
  const baseMessages = buildQuizMessages(spec, env);
  const overallDeadlineAt = Date.now() + 55_000;
  let lastParseError = null;
  let lastRawContent = '';
  let lastResult = null;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    if (overallDeadlineAt - Date.now() < 8_000) break;
    const messages = attempt === 1
      ? baseMessages
      : [
        ...baseMessages,
        { role: 'assistant', content: lastRawContent.slice(0, 6000) },
        {
          role: 'user',
          content: `你上一次返回的 JSON 校验失败（原因：${lastParseError.message}）。请严格按 system 中的 JSON 格式重新输出完整、合法的纯 JSON 试卷对象（每题先写 analysis 推导再写一致的 answer，严禁包含任何草稿自纠文字），不要附加任何解释或 Markdown 围栏。`,
        },
      ];

    const remainingMs = overallDeadlineAt - Date.now();
    const callResult = await callCoderModel({
      messages,
      env,
      highEffort: false,
      timeoutMs: Math.max(10_000, remainingMs),
      signal,
    });
    lastResult = callResult;
    lastRawContent = callResult.content || '';

    try {
      const parsed = extractJsonObject(lastRawContent);
      const quiz = validateAndNormalizeQuiz(parsed, spec);
      const elapsedMs = Math.round(performance.now() - startedAt);
      console.log(
        `[quiz] 生成成功 mode=${spec.mode} diff=${spec.difficulty} count=${quiz.questions.length} `
        + `model=${callResult.model || 'unknown'} fallback=${Boolean(callResult.fallbackUsed)} elapsed=${elapsedMs}ms`,
      );
      return {
        quiz,
        meta: {
          model: callResult.model || null,
          fallbackUsed: Boolean(callResult.fallbackUsed),
          fallbackReason: callResult.fallbackReason || null,
          attempts: attempt,
          elapsedMs,
        },
      };
    } catch (error) {
      lastParseError = error;
      console.warn(`[quiz] 第 ${attempt} 次 JSON 校验失败：${error.message}`);
    }
  }

  throw new GatewayError(`试题格式化失败：${lastParseError?.message || '模型未返回合法 JSON'}`, {
    code: 'QUIZ_PARSE_ERROR',
    status: 502,
    provider: 'quiz-generator',
    model: lastResult?.model || '',
  });
}

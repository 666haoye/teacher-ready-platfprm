// 分阶段接力任务：每根“接力棒”只执行一个阶段，单棒结束后由前端轮询触发下一棒，
// 每次进入下一阶段都会获得全新的云函数执行额度，规避单次 waitUntil 的硬时限。

const JOB_TTL_MS = 15 * 60 * 1000;
const HEARTBEAT_MS = 5_000;
const STALE_MS = 35_000;
const MAX_EVENTS = 2000;
const DEFAULT_BUDGETS = { planning: 50_000, coding: 110_000, healing: 90_000 };
const ACTIVE_STATES = new Set(['planning', 'coding', 'healing']);
const TERMINAL_STATES = new Set(['done', 'error']);

const STAGE_LABELS = {
  planning: '物理规划',
  coding: '代码生成',
  healing: '自愈修复',
};

async function readJob(storage, id) {
  try {
    const response = await storage.download(`scene-jobs/${id}.json`);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function writeJob(storage, job) {
  await storage.upload(`scene-jobs/${job.id}.json`, JSON.stringify(job), {
    contentType: 'application/json; charset=utf-8',
    upsert: true,
  });
}

function summarize(job) {
  return {
    id: job.id,
    state: job.state,
    currentStage: job.currentStage || job.state,
    stepAttempt: job.stepAttempt || 0,
    stageStartedAt: job.stageStartedAt || job.createdAt,
    lastHeartbeatAt: job.lastHeartbeatAt || job.updatedAt,
    updatedAt: job.updatedAt,
    expiresAt: job.expiresAt,
    events: job.events || [],
    result: job.state === 'done' ? job.result : null,
    error: job.state === 'error' ? job.error : null,
  };
}

function timeoutError(stage) {
  return {
    message: `生成任务在「${STAGE_LABELS[stage] || stage}」阶段超过单棒时限，请重试。`,
    code: 'ORCHESTRATE_JOB_TIMEOUT',
    httpStatus: 504,
    retryAfter: null,
  };
}

/**
 * @param storage   Storage 适配器（upload/download/remove）
 * @param runners   { plan(payload, ctx), code(checkpoint, ctx), heal(healCheckpoint, ctx) }
 *                  ctx = { onEvent, signal, deadlineAt, stepBudgetMs, preferFallback }
 */
export function createSceneJobManager(storage, runners, { budgets = {} } = {}) {
  const limits = { ...DEFAULT_BUDGETS, ...budgets };

  const launch = (job, stage, runner, payload, { preferFallback = false } = {}) => {
    const startedAt = Date.now();
    job.state = stage;
    job.currentStage = stage;
    job.stageStartedAt = startedAt;
    job.lastHeartbeatAt = startedAt;
    job.updatedAt = startedAt;
    job.error = null;

    let nextIndex = job.events?.length ? job.events[job.events.length - 1].index + 1 : 0;
    let flushing = false;
    let dirty = false;
    let lastFlushAt = 0;
    let pendingWrite;

    const flush = () => {
      dirty = true;
      if (flushing) return pendingWrite;
      flushing = true;
      pendingWrite = (async () => {
        try {
          do {
            dirty = false;
            try {
              await writeJob(storage, job);
              lastFlushAt = job.updatedAt;
            } catch (error) {
              console.warn(`[scene-jobs] 保存任务 ${job.id} 失败：${error.message}`);
            }
          } while (dirty);
        } finally {
          flushing = false;
        }
      })();
      return pendingWrite;
    };
    const pushEvent = (event, data) => {
      if (!job.events) job.events = [];
      if (job.events.length >= MAX_EVENTS) return;
      // 最终场景单独保存在 job.result，避免事件体重复占用 Storage
      job.events.push({ index: nextIndex++, event, data: event === 'result' ? null : data, at: Date.now() });
      if (event !== 'progress' || Date.now() - lastFlushAt > 1000) void flush();
    };

    const budget = limits[stage] || 110_000;
    const controller = new AbortController();
    const stageTimer = setTimeout(() => {
      controller.abort(new Error(`单棒超过 ${Math.round(budget / 1000)} 秒`));
    }, budget);
    const signal = controller.signal;
    const heartbeat = setInterval(() => {
      job.lastHeartbeatAt = Date.now();
      job.updatedAt = Date.now();
      void flush();
    }, HEARTBEAT_MS);

    // 先落盘本棒状态，确保被平台强杀后前端仍能读到阶段与心跳基线
    const promise = (async () => {
      await flush();
      try {
        const outcome = await runner(payload, {
          onEvent: pushEvent,
          signal,
          deadlineAt: startedAt + budget,
          stepBudgetMs: budget,
          preferFallback,
        });
        if (stage === 'planning') {
          if (outcome?.done) {
            job.state = 'done';
            job.currentStage = 'done';
            job.result = outcome.result;
            job.checkpoint = null;
            job.healCheckpoint = null;
          } else if (outcome?.checkpoint) {
            job.state = 'planned';
            job.currentStage = 'planned';
            job.checkpoint = outcome.checkpoint;
          } else {
            throw new Error('规划阶段未返回可接力的中间态');
          }
        } else if (stage === 'coding') {
          if (outcome?.done) {
            job.state = 'done';
            job.currentStage = 'done';
            job.result = outcome.result;
            job.checkpoint = null;
            job.healCheckpoint = null;
          } else if (outcome?.needsHeal) {
            job.state = 'needs_heal';
            job.currentStage = 'needs_heal';
            job.healCheckpoint = outcome.healCheckpoint;
          } else {
            throw new Error('代码阶段未返回可接力的中间态');
          }
        } else {
          if (!outcome?.done) throw new Error('自愈阶段未返回最终结果');
          job.state = 'done';
          job.currentStage = 'done';
          job.result = outcome.result;
          job.checkpoint = null;
          job.healCheckpoint = null;
        }
      } catch (error) {
        job.state = 'error';
        job.error = signal.aborted
          ? timeoutError(stage)
          : {
            message: String(error?.message || error),
            code: error?.code || 'ORCHESTRATE_ERROR',
            httpStatus: error?.status || 500,
            retryAfter: error?.retryAfter || null,
          };
      } finally {
        clearInterval(heartbeat);
        clearTimeout(stageTimer);
        job.updatedAt = Date.now();
        job.lastHeartbeatAt = job.updatedAt;
        // 最终状态必须完整写入 Storage 后才结束本棒
        await flush();
      }
    })();
    globalThis.EdgeRuntime?.waitUntil?.(promise);
    return promise;
  };

  return {
    async create(payload) {
      const id = crypto.randomUUID();
      const now = Date.now();
      const job = {
        id,
        state: 'planning',
        currentStage: 'planning',
        stepAttempt: 0,
        stageStartedAt: now,
        lastHeartbeatAt: now,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + JOB_TTL_MS,
        events: [],
        input: payload,
        checkpoint: null,
        healCheckpoint: null,
        result: null,
        error: null,
      };
      await writeJob(storage, job);
      launch(job, 'planning', runners.plan, payload);
      return summarize(job);
    },

    async advance(id) {
      if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
      const job = await readJob(storage, id);
      if (!job) return null;
      if (job.expiresAt <= Date.now()) {
        try { await storage.remove([`scene-jobs/${id}.json`]); } catch {}
        return null;
      }
      if (TERMINAL_STATES.has(job.state)) return summarize(job);

      const stale = Date.now() - (job.lastHeartbeatAt || job.updatedAt || 0);
      if (ACTIVE_STATES.has(job.state)) {
        if (stale < STALE_MS) return { ...summarize(job), alreadyRunning: true };
        // 当前棒疑似被平台强杀：允许自动续跑 1 次（代码/自愈棒直接走备用模型）
        if ((job.stepAttempt || 0) >= 2) {
          job.state = 'error';
          job.error = timeoutError(job.currentStage || job.state);
          job.updatedAt = Date.now();
          await writeJob(storage, job);
          return summarize(job);
        }
        job.stepAttempt = (job.stepAttempt || 0) + 1;
        const stage = job.currentStage === 'healing' ? 'healing' : job.currentStage === 'coding' ? 'coding' : 'planning';
        const payload = stage === 'planning'
          ? job.input
          : stage === 'coding'
            ? job.checkpoint
            : job.healCheckpoint;
        if (!payload) {
          job.state = 'error';
          job.error = {
            message: '任务中间态缺失，无法续跑，请重试。',
            code: 'ORCHESTRATE_CHECKPOINT_MISSING',
            httpStatus: 500,
            retryAfter: null,
          };
          job.updatedAt = Date.now();
          await writeJob(storage, job);
          return summarize(job);
        }
        const runner = stage === 'planning' ? runners.plan : stage === 'coding' ? runners.code : runners.heal;
        await writeJob(storage, job);
        launch(job, stage, runner, payload, { preferFallback: stage !== 'planning' });
        return summarize(job);
      }

      if (job.state === 'planned' || job.state === 'needs_heal') {
        const stage = job.state === 'planned' ? 'coding' : 'healing';
        const payload = stage === 'coding' ? job.checkpoint : job.healCheckpoint;
        if (!payload) {
          job.state = 'error';
          job.error = {
            message: '任务中间态缺失，无法进入下一阶段，请重试。',
            code: 'ORCHESTRATE_CHECKPOINT_MISSING',
            httpStatus: 500,
            retryAfter: null,
          };
          job.updatedAt = Date.now();
          await writeJob(storage, job);
          return summarize(job);
        }
        job.stepAttempt = (job.stepAttempt || 0) + 1;
        await writeJob(storage, job);
        launch(job, stage, stage === 'coding' ? runners.code : runners.heal, payload);
        return summarize(job);
      }

      return summarize(job);
    },

    async get(id, after = 0) {
      if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
      const job = await readJob(storage, id);
      if (!job) return null;
      if (job.expiresAt <= Date.now()) {
        try { await storage.remove([`scene-jobs/${id}.json`]); } catch {}
        return null;
      }
      const summary = summarize(job);
      summary.events = (job.events || []).filter((item) => item.index >= after);
      return summary;
    },
  };
}

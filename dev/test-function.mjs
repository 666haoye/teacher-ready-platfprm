import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { createHandler } from '../functions/app.js';
import { orchestrateSceneStream } from '../src/services/sceneOrchestrator.js';
import { createFakeStorage } from './storage-fake.mjs';

const storage = createFakeStorage();
const handler = createHandler(storage, {});
const origin = 'https://example.test';
const call = (path, options = {}) => handler(new Request(`${origin}${path}`, options));
const postJson = (path, body) => call(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

let response = await call('/functions/v1/app/health');
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { ok: true });

response = await call('/gateway/functions/v1/physical-function-name/health');
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { ok: true });

response = await postJson('/gateway/functions/v1/physical-function-name/api/rag/resolve', { question_text: '匀强电场中的带电粒子偏转' });
assert.equal(response.status, 200);
assert.equal((await response.json()).domain, 'electromagnetism');

response = await call('/api/qwen/chat/completions', { method: 'POST', body: '{}' });
assert.equal(response.status, 401);

response = await postJson('/api/rag/resolve', { question_text: '匀强电场中的带电粒子偏转' });
assert.equal(response.status, 200);
assert.equal((await response.json()).domain, 'electromagnetism');

const hash = 'a'.repeat(64);
response = await postJson('/api/cache/store', {
  kind: 'image', hash, entry: { questionText: '测试题目', model: 'test' },
});
assert.equal(response.status, 200);
response = await postJson('/api/cache/lookup', { kind: 'image', hash });
assert.equal((await response.json()).entry.questionText, '测试题目');

response = await call('/api/mobile-upload/sessions', { method: 'POST' });
assert.equal(response.status, 201);
const session = await response.json();
const pcAuth = { Authorization: `Bearer ${session.pcToken}` };
const mobileAuth = { Authorization: `Bearer ${session.mobileToken}` };
assert.ok(![...storage.objects.keys()].some((key) => key.includes(session.pcToken) || key.includes(session.mobileToken)));

response = await call('/api/mobile-upload/connect', { method: 'POST', headers: mobileAuth });
assert.equal((await response.json()).state, 'connected');

const uploadId = '11111111-1111-4111-8111-111111111111';
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
response = await call('/api/mobile-upload/image', {
  method: 'POST',
  headers: { ...mobileAuth, 'Content-Type': 'image/jpeg', 'X-Upload-Id': uploadId },
  body: jpeg,
});
assert.equal(response.status, 200);
assert.equal((await response.json()).count, 1);

response = await call('/api/mobile-upload/image', {
  method: 'POST',
  headers: { ...mobileAuth, 'Content-Type': 'image/jpeg', 'X-Upload-Id': uploadId },
  body: jpeg,
});
assert.equal((await response.json()).duplicate, true);

response = await call('/api/mobile-upload/session', { headers: pcAuth });
assert.deepEqual((await response.json()).images, [uploadId]);
response = await call(`/api/mobile-upload/image?id=${uploadId}`, { headers: pcAuth });
assert.equal(response.status, 200);
assert.deepEqual(new Uint8Array(await response.arrayBuffer()), jpeg);

response = await call(`/api/mobile-upload/image?id=${uploadId}`, { method: 'DELETE', headers: pcAuth });
assert.equal(response.status, 200);
response = await call('/api/mobile-upload/session', { method: 'DELETE', headers: pcAuth });
assert.equal(response.status, 200);
response = await call('/api/mobile-upload/connect', { method: 'POST', headers: mobileAuth });
assert.equal(response.status, 410);

response = await call('/api/mobile-upload/sessions?kind=html', { method: 'POST' });
const htmlSession = await response.json();
const htmlUploadId = '22222222-2222-4222-8222-222222222222';
response = await call('/api/mobile-upload/image', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${htmlSession.mobileToken}`,
    'Content-Type': 'text/html',
    'X-Upload-Id': htmlUploadId,
  },
  body: '<!doctype html><html><body>ok</body></html>',
});
assert.equal(response.status, 200);

response = await call('/api/mobile-upload/sessions?kind=html', { method: 'POST' });
const largeSession = await response.json();
const largeUploadId = '33333333-3333-4333-8333-333333333333';
const largeHtml = '<!doctype html><html><body>' + 'a'.repeat(8.5 * 1024 * 1024) + '</body></html>';
response = await call('/api/mobile-upload/image', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${largeSession.mobileToken}`,
    'Content-Type': 'text/html',
    'X-Upload-Id': largeUploadId,
  },
  body: largeHtml,
});
assert.equal(response.status, 200);
response = await call(`/api/mobile-upload/image?id=${largeUploadId}`, {
  headers: { Authorization: `Bearer ${largeSession.pcToken}` },
});
assert.equal(response.status, 200);
assert.equal(await response.text(), largeHtml);
await call('/api/mobile-upload/session', {
  method: 'DELETE',
  headers: { Authorization: `Bearer ${largeSession.pcToken}` },
});

response = await postJson('/api/scene/orchestrate', {
  questionText: '使用打点计时器研究匀变速直线运动',
  dimension: '3D',
  qualityTier: 'basic',
});
assert.equal(response.status, 200);
const sse = await response.text();
assert.match(sse, /event: result/);
assert.match(sse, /exp_01_ticker_vt\.html/);

response = await postJson('/api/scene/jobs', {
  questionText: '使用打点计时器研究匀变速直线运动',
  dimension: '3D',
  qualityTier: 'basic',
});
assert.equal(response.status, 202);
const { jobId } = await response.json();
let job = null;
for (let attempt = 0; attempt < 40; attempt += 1) {
  response = await call(`/api/scene/jobs?id=${jobId}&after=0`);
  assert.equal(response.status, 200);
  job = await response.json();
  if (job.state === 'done' || job.state === 'error') break;
  await new Promise((resolve) => setTimeout(resolve, 100));
}
assert.equal(job.state, 'done');
assert.equal(job.result.is_local_asset, true);
assert.ok(job.events.some((item) => item.event === 'result'));

const originalFetch = globalThis.fetch;
const originalRuntime = globalThis.EdgeRuntime;
const nextTurn = () => new Promise((resolve) => setImmediate(resolve));
const sceneCode = `<!doctype html><html><body>
  <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
  <script>const camera = new THREE.PerspectiveCamera();</script>
</body></html>`;

try {
  let worker;
  globalThis.EdgeRuntime = { waitUntil(promise) { worker = promise; } };
  mock.timers.enable({ apis: ['setTimeout'] });
  const encoder = new TextEncoder();
  const sseHeaders = { 'Content-Type': 'text/event-stream' };
  const delta = (value) => `data: ${JSON.stringify({ choices: [{ delta: value }] })}\n\n`;
  let primaryStream;
  let primarySignal;
  let fallbackCalls = 0;
  let fallbackPayload = null;
  globalThis.fetch = async (url, { signal, body }) => {
    if (String(url).startsWith('https://qwen.test/')) {
      fallbackCalls += 1;
      fallbackPayload = JSON.parse(body);
      return new Response(delta({ content: sceneCode }) + 'data: [DONE]\n\n', { headers: sseHeaders });
    }
    assert.ok(String(url).startsWith('https://deepseek.test/'));
    assert.equal(primaryStream, undefined);
    primarySignal = signal;
    return new Response(new ReadableStream({
      start(controller) {
        primaryStream = controller;
        controller.enqueue(encoder.encode(delta({ reasoning_content: '准备相机' })));
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
      },
    }), { headers: sseHeaders });
  };
  const jobHandler = createHandler(createFakeStorage(), {
    DEEPSEEK_API_KEY: 'test',
    DEEPSEEK_BASE_URL: 'https://deepseek.test',
    QWEN_API_KEY: 'test',
    QWEN_BASE_URL: 'https://qwen.test',
  });
  const submitted = await jobHandler(new Request(`${origin}/api/scene/jobs`, {
    method: 'POST',
    body: JSON.stringify({
      questionText: '传送带上的物块先加速后匀速',
      dimension: '3D',
      qualityTier: 'enhanced',
      previousSceneCode: sceneCode,
    }),
  }));
  assert.equal(submitted.status, 202);
  const { jobId: stalledJobId } = await submitted.json();
  await nextTurn();
  await nextTurn();
  let gate = await (await jobHandler(new Request(`${origin}/api/scene/jobs?id=${stalledJobId}`))).json();
  assert.equal(gate.state, 'planned');
  const stepped = await jobHandler(new Request(`${origin}/api/scene/jobs?id=${stalledJobId}&action=step`, { method: 'POST' }));
  assert.equal(stepped.status, 202);
  await nextTurn();
  assert.ok(primaryStream);
  mock.timers.tick(20_000);
  primaryStream.enqueue(encoder.encode(delta({ content: '<!doctype html><html>' })));
  await nextTurn();
  mock.timers.tick(29_999);
  await nextTurn();
  assert.equal(primarySignal.aborted, false);
  primaryStream.enqueue(encoder.encode(': heartbeat\n\n'));
  await nextTurn();
  mock.timers.tick(1);
  await worker;
  assert.equal(primarySignal.aborted, true);
  assert.equal(fallbackCalls, 1);
  assert.equal(fallbackPayload?.enable_thinking, false);
  const terminal = await jobHandler(new Request(`${origin}/api/scene/jobs?id=${stalledJobId}`));
  const result = await terminal.json();
  assert.equal(result.state, 'done');
  assert.equal(result.result.sceneCode, sceneCode);
  assert.equal(result.result.pipeline.fallbackUsed, true);
  assert.ok(result.events.some((item) => item.data?.stage === 'coder_fallback'));

  let polls = 0;
  globalThis.fetch = async (_url, options) => {
    if (options.method === 'POST') return Response.json({ jobId }, { status: 202 });
    polls += 1;
    if (polls === 1) return new Response(null, { status: 404 });
    if (polls === 2) throw new TypeError('simulated lost connection');
    return Response.json({ state: 'done', events: [], result: { sceneCode } });
  };
  const polled = orchestrateSceneStream({});
  await nextTurn();
  mock.timers.tick(1000);
  await nextTurn();
  mock.timers.tick(1000);
  assert.equal((await polled).sceneCode, sceneCode);
  assert.equal(polls, 3);

  globalThis.fetch = async (_url, options) => options.method === 'POST'
    ? Response.json({ jobId }, { status: 202 })
    : Response.json({
      state: 'error',
      events: [],
      error: { message: '上游暂时限流', code: 'RATE_LIMIT', httpStatus: 429, retryAfter: '5' },
    });
  await assert.rejects(orchestrateSceneStream({}), (error) => {
    assert.equal(error.code, 'RATE_LIMIT');
    assert.equal(error.result.jobId, jobId);
    assert.equal(error.result.httpStatus, 200);
    assert.equal(error.result.upstreamStatus, 429);
    assert.equal(error.result.retryAfter, '5');
    return true;
  });

  const mockEnv = {
    DEEPSEEK_API_KEY: 'test',
    DEEPSEEK_BASE_URL: 'https://deepseek.test',
    QWEN_API_KEY: 'test',
    QWEN_BASE_URL: 'https://qwen.test',
  };
  const streamOnce = (text) => new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\ndata: [DONE]\n\n`,
    { headers: sseHeaders },
  );
  const validPayload = JSON.stringify({
    sceneMetadata: {
      title: '测试场景', objects: ['物块'], parameters: [], description: '',
      presentationBounds: { min: [-6, -2, -4], max: [6, 6, 4] },
    },
    sceneCode,
  });
  const invalidPayload = JSON.stringify({
    sceneMetadata: {
      title: '测试场景', objects: ['物块'], parameters: [], description: '',
      presentationBounds: { min: [-6, -2, -4], max: [6, 6, 4] },
    },
    sceneCode: '<!doctype html><html><body>missing three.js</body></html>',
  });
  const getJob = async (h, id) => (await h(new Request(`${origin}/api/scene/jobs?id=${id}`))).json();
  const waitSettledLeg = async (h, id, settledStates, rounds = 12) => {
    let state = null;
    for (let i = 0; i < rounds; i += 1) {
      await nextTurn();
      state = await getJob(h, id);
      if (settledStates.includes(state.state)) return state;
    }
    return state;
  };
  const stepJob = (h, id) => h(new Request(`${origin}/api/scene/jobs?id=${id}&action=step`, { method: 'POST' }));

  // 1. 三阶段接力完整走通：planning → planned → coding(体检失败) → needs_heal → healing → done
  {
    const relayStore = createFakeStorage();
    let coderCalls = 0;
    globalThis.fetch = async (url) => {
      assert.ok(String(url).startsWith('https://deepseek.test/'));
      coderCalls += 1;
      return streamOnce(coderCalls === 1 ? invalidPayload : validPayload);
    };
    const h = createHandler(relayStore, mockEnv);
    const created = await h(new Request(`${origin}/api/scene/jobs`, {
      method: 'POST',
      body: JSON.stringify({
        questionText: '传送带上的物块先加速后匀速',
        dimension: '3D',
        qualityTier: 'enhanced',
        previousSceneCode: sceneCode,
      }),
    }));
    const { jobId: relayId } = await created.json();
    let state = await waitSettledLeg(h, relayId, ['planned', 'error']);
    assert.equal(state.state, 'planned');
    assert.equal((await stepJob(h, relayId)).status, 202);
    await worker;
    state = await getJob(h, relayId);
    assert.equal(state.state, 'needs_heal');
    assert.ok(state.events.some((item) => item.data?.stage === 'validating'));
    assert.equal((await stepJob(h, relayId)).status, 202);
    await worker;
    state = await getJob(h, relayId);
    assert.equal(state.state, 'done');
    assert.equal(state.result.sceneCode, sceneCode);
    assert.equal(state.result.pipeline.selfHealed, true);
    assert.ok(state.events.some((item) => item.data?.stage === 'self_healing'));
    assert.ok(state.events.some((item) => item.event === 'result'));
  }

  // 2. 规划流停滞自动降级：planning 不报错，降级进入 planned，再由 coding 成功直出
  {
    const degradeStore = createFakeStorage();
    let plannerCalls = 0;
    let coderCalls = 0;
    let plannerStarted = false;
    globalThis.fetch = async (url, { signal }) => {
      assert.ok(String(url).startsWith('https://deepseek.test/'));
      if (plannerCalls + coderCalls === 0) {
        plannerCalls += 1;
        return new Response(new ReadableStream({
          start(controller) {
            plannerStarted = true;
            controller.enqueue(encoder.encode(delta({ reasoning_content: '正在推导…' })));
            signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
          },
        }), { headers: sseHeaders });
      }
      coderCalls += 1;
      return streamOnce(validPayload);
    };
    const h = createHandler(degradeStore, mockEnv);
    const created = await h(new Request(`${origin}/api/scene/jobs`, {
      method: 'POST',
      body: JSON.stringify({
        questionText: '水平传送带上的物块先加速后匀速，求总时间与相对滑动距离',
        dimension: '3D',
        qualityTier: 'basic',
      }),
    }));
    const { jobId: degradeId } = await created.json();
    for (let i = 0; i < 100 && !plannerStarted; i += 1) await nextTurn();
    assert.equal(plannerStarted, true);
    await nextTurn();
    await nextTurn();
    mock.timers.tick(25_000);
    await nextTurn();
    await worker;
    let state = await getJob(h, degradeId);
    assert.equal(state.state, 'planned', JSON.stringify(state.error));
    assert.ok(state.events.some((item) => item.data?.stage === 'planning_degraded'));
    assert.equal((await stepJob(h, degradeId)).status, 202);
    await worker;
    state = await getJob(h, degradeId);
    assert.equal(state.state, 'done');
    assert.equal(state.result.pipeline.plannerDegraded, true);
    assert.equal(state.result.sceneCode, sceneCode);
  }

  // 3. 防并发重入幂等：coding 心跳新鲜时重复 step 返回 alreadyRunning，不重复调上游
  {
    const idempotentStore = createFakeStorage();
    let deepseekCalls = 0;
    let firstStarted = false;
    globalThis.fetch = async (url, { signal }) => {
      if (String(url).startsWith('https://qwen.test/')) return streamOnce(validPayload);
      deepseekCalls += 1;
      return new Response(new ReadableStream({
        start(controller) {
          firstStarted = true;
          controller.enqueue(encoder.encode(delta({ reasoning_content: '准备写代码' })));
          signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
        },
      }), { headers: sseHeaders });
    };
    const h = createHandler(idempotentStore, mockEnv);
    const created = await h(new Request(`${origin}/api/scene/jobs`, {
      method: 'POST',
      body: JSON.stringify({
        questionText: '传送带上的物块先加速后匀速',
        dimension: '3D',
        qualityTier: 'enhanced',
        previousSceneCode: sceneCode,
      }),
    }));
    const { jobId: idemId } = await created.json();
    await waitSettledLeg(h, idemId, ['planned', 'error']);
    assert.equal((await stepJob(h, idemId)).status, 202);
    for (let i = 0; i < 8 && !firstStarted; i += 1) await nextTurn();
    assert.equal(deepseekCalls, 1);
    const again = await stepJob(h, idemId);
    assert.equal(again.status, 202);
    assert.equal((await again.json()).alreadyRunning, true);
    assert.equal(deepseekCalls, 1);
    await nextTurn();
    await nextTurn();
    mock.timers.tick(30_000);
    await worker;
    const state = await getJob(h, idemId);
    assert.equal(state.state, 'done');
  }

  // 4. 单棒被强杀后断点续跑：coding 心跳过期 → step 续跑并直接切换千问极速兜底
  {
    const resumeStore = createFakeStorage();
    let deepseekCalls = 0;
    let qwenCalls = 0;
    let resumeBody = null;
    globalThis.fetch = async (url, { signal, body }) => {
      if (String(url).startsWith('https://qwen.test/')) {
        qwenCalls += 1;
        resumeBody = JSON.parse(body);
        return streamOnce(validPayload);
      }
      deepseekCalls += 1;
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(delta({ reasoning_content: '准备写代码' })));
          signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
        },
      }), { headers: sseHeaders });
    };
    const h = createHandler(resumeStore, mockEnv);
    const created = await h(new Request(`${origin}/api/scene/jobs`, {
      method: 'POST',
      body: JSON.stringify({
        questionText: '传送带上的物块先加速后匀速',
        dimension: '3D',
        qualityTier: 'enhanced',
        previousSceneCode: sceneCode,
      }),
    }));
    const { jobId: resumeId } = await created.json();
    await waitSettledLeg(h, resumeId, ['planned', 'error']);
    assert.equal((await stepJob(h, resumeId)).status, 202);
    await nextTurn();
    assert.equal(deepseekCalls, 1);
    const key = `scene-jobs/${resumeId}.json`;
    const frozen = JSON.parse(new TextDecoder().decode(resumeStore.objects.get(key)));
    frozen.lastHeartbeatAt = Date.now() - 40_000;
    frozen.updatedAt = frozen.lastHeartbeatAt;
    frozen.stepAttempt = 1;
    frozen.state = 'coding';
    frozen.currentStage = 'coding';
    resumeStore.objects.set(key, new TextEncoder().encode(JSON.stringify(frozen)));
    const resumed = await stepJob(h, resumeId);
    assert.equal(resumed.status, 202);
    await nextTurn();
    await worker;
    const state = await getJob(h, resumeId);
    assert.equal(state.state, 'done');
    assert.equal(state.result.sceneCode, sceneCode);
    assert.equal(state.result.pipeline.fallbackUsed, true);
    assert.equal(resumeBody?.enable_thinking, false);
    assert.equal(deepseekCalls, 1);
    assert.equal(qwenCalls, 1);
  }
} finally {
  mock.timers.reset();
  globalThis.fetch = originalFetch;
  globalThis.EdgeRuntime = originalRuntime;
}

console.log('[functions] local contract checks passed');

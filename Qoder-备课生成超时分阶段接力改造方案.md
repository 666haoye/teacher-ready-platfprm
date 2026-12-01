# Qoder 线上「教师备课生成 HTML」超时（ORCHESTRATE_STALLED）分阶段接力改造方案

> **适用项目**：`D:\物理教师备课平台`  
> **线上站点**：`https://physics-lab-k7s9cskuyo2.qoder.zone/?prep=1`  
> **目标受众**：交给 Qoder 侧开发 / 部署 Agent 直接按本方案完成编码、构建、发布与线上端到端验收。

---

## 一、故障现象与根因定位

### 1.1 线上故障现象
- **正常功能**：AI 出题（`/api/quiz/generate`）正常；教师备课图片识别（`/api/qwen/chat/completions`）正常；健康检查（`/functions/v1/app/health`）返回 `200 {"ok":true}`。
- **故障功能**：教师备课工作台使用传送带题（`physics_belt_problem.png`）走「生成与验收」最后一步时失败：
  - 请求编号：`70bf689359df3e1a4eb2787b7dc26236`
  - 后台任务：`a29f2eb9-3000-42f8-b4bd-f8477dffeac3`
  - 最近一次 HTTP：`200`
  - 错误代码：`ORCHESTRATE_STALLED`
  - 提示文案：`生成任务长时间无进度，请重试。`

### 1.2 代码级根因结论
1. **核心矛盾（铁证）**：
   - 前端在 `src/services/sceneOrchestrator.js`（约 L277）中轮询 `GET /api/scene/jobs`，仅当 `state === 'running'` 且 `Date.now() - data.updatedAt > 90000`（超过 90 秒无任何更新）时抛出 `ORCHESTRATE_STALLED`。
   - 但后端 `functions/src/sceneJobs.js`（L69）已设有 **每 10 秒执行一次的心跳定时器** `setInterval(flushProgress, 10000)`，只要后台进程存活，即使大模型卡住，`updatedAt` 每 10 秒也会刷新一次，不可能超过 90 秒无变化。
   - 因此，线上返回 `HTTP 200` + `state: 'running'` + `updatedAt` 停滞超 90 秒，说明 **Qoder EdgeRuntime（Deno 无服务器函数）在后台任务跑完前触发了单次调用硬时限（Wall Clock Limit），直接强杀了该次函数实例**。强杀发生后 `finally` 块无法执行，`heartbeat` 终止，Storage 中的任务 JSON 永久冻结在 `running`。
2. **为什么出题/识图正常，唯独备课生成撞墙**：
   - 识图（2～6s）、AI 出题（15～35s）均为单次短调用；
   - 备课生成将 **节点 2 物理蓝图规划（含重试）→ 节点 3 HTML 代码合成（含 40s 停滞切备用模型）→ 节点 4 静态体检与自愈重写** 全部串联塞进**同一次 `POST /api/scene/jobs` 的 `EdgeRuntime.waitUntil(promise)`** 中（代码预算 280s），总耗时极易超过无服务器函数单次执行硬上限。
3. **叠加隐患**：
   - `server/ragOrchestrator.js`（L413）调用 `callPlannerModel` 时**漏传了 `streamIdleMs`**，规划流卡死时会白等满 100s；
   - 前端停滞检测阈值高达 90s（而心跳周期仅 10s），后台被杀后用户还要白等 1.5 分钟；
   - 诊断信息缺少「卡死在哪个阶段」「最后心跳距今秒数」，不利于线上排障。

---

## 二、总体改造架构：分阶段“接力”状态机

核心原则：**绝不把多个串行大模型调用塞进同一次 `EdgeRuntime.waitUntil`**，而是拆分为多段独立的短云函数调用（每段只执行 1 个阶段，单段控制在平台安全时限内），中间态存入 Storage，由前端轮询自动接力触发下一阶段，从而**每次进入下一阶段都重新获得全新的云函数执行额度**。

### 2.1 状态流转图

```text
POST /api/scene/jobs（创建任务并启动第 1 棒）
  │
  ▼
[planning]  ──(命中 L2 缓存 / 本地精品库)───────────────────────► [done]
  │
  │ (规划完成，或规划超时/校验失败自动降级)
  ▼
[planned]   ◄── 前端轮询检测到此状态，立即调用 POST /api/scene/jobs?id=...&action=step
  │
  ▼
[coding]    ──(代码合成完成 + 静态体检通过 + 写入 L2 缓存)────────► [done]
  │
  │ (静态体检未通过，把 errors 与草稿代码存入 Storage)
  ▼
[needs_heal] ◄── 前端轮询检测到此状态，立即调用 POST /api/scene/jobs?id=...&action=step
  │
  ▼
[healing]   ──(自愈完成 + 复检通过 + 写入 L2 缓存)────────────────► [done]
  │
  │ (任何阶段出现不可恢复错误)
  ▼
[error]
```

### 2.2 每阶段时间预算分配（防单次强杀）
- **第 1 棒（`planning`）**：单棒硬上限 **50s**；`callPlannerModel` 接入 `streamIdleMs: 25_000`。若规划流 25s 无输出或超 50s 未完成，不报错，直接标记 `plannerDegraded = true` 并落盘进入 `planned`（由第 2 棒高强度直出代码）。
- **第 2 棒（`coding`）**：全新云函数调用，单棒硬上限 **110s**；主模型 DeepSeek `streamIdleMs: 30_000`，主模型上限预留 **45s** 给备用模型 `qwen3.8-flash`（并预留 5s 写 Storage）。
- **第 3 棒（`healing`，按需）**：全新云函数调用，单棒硬上限 **90s**；主模型 `streamIdleMs: 25_000`，同样支持自动切换备用模型。

> **注**：如果 Qoder 平台实测单次 `EdgeRuntime.waitUntil` 上限为 60s（而非 120s+），请在 Qoder 侧根据平台日志把单棒硬上限调整为对应平台上限减去 10s（如 50s），并在「验收阶段」记录实测单次上限。

---

## 三、逐文件详细改造清单

### 3.1 `server/aiGateway.js`
1. **给 `callPlannerModel` 补齐 `streamIdleMs` 参数**：
   - 在 `callPlannerModel` 参数列表中接收 `streamIdleMs = 0`，透传给 `callOpenAiCompatible`（覆盖 `deepseek` 和 `qwen` 两个分支）。
2. **调整后台任务流停滞与预留常量**（可保留环境变量覆盖，便于线上热调）：
   - `JOB_STREAM_IDLE_MS`：从 `40_000` 调整为 `30_000`（支持 `env.JOB_STREAM_IDLE_MS` 覆盖）；
   - `JOB_FALLBACK_RESERVE_MS`：支持按当前单棒剩余时间动态计算（例如 `Math.min(60_000, Math.floor(stepBudgetMs * 0.45))`），避免短单棒下预留 90s 导致主模型连启动预算都没有！
   - **关键检查点**：原代码 `primaryDeadline = resultDeadline - 90_000`，若单棒预算设为 110s，主模型只剩 15s 会直接跳过 DeepSeek；拆阶段后必须按比例动态预留（例如单棒 110s 时：主模型最多 55s、备用模型 50s、落盘 5s）。

### 3.2 `server/ragOrchestrator.js`
保持原有导出 `orchestrateScene(...)` 与 `repairSceneRuntime(...)` 签名和行为**100% 向后兼容**（保障本地 `server/index.js` SSE 路径零破坏），同时把内部编排逻辑拆分为 3 个可独立调用、中间态可序列化的纯步骤函数：

1. **`runPlanStage(params, { env, index, cacheStore, signal, deadlineAt, onEvent })`**
   - 执行：参数归一化 → L2 缓存查询 → 节点 0B 本地精品库路由 → 学科域闸门 → 节点 2 物理蓝图规划（传 `streamIdleMs: 25_000`，预算控制在 `deadlineAt` 内；若 `skipPlannerForRefine` 为真则直接跳过规划）。
   - 返回：
     - 若命中缓存或本地库：`{ done: true, result: finalPayload }`
     - 否则：`{ done: false, checkpoint: { normalizedParams, cacheKey, domainInfo, theme, qualityTier, enrichQuantitative, isUpgrade, effectivePreviousCode, plannerProvider, plannerModel, plannerUsage, plannerDegraded, plannerDegradeReason, plan, startedAt } }`
2. **`runCodeStage(checkpoint, { env, cacheStore, signal, deadlineAt, onEvent })`**
   - 基于 `checkpoint` 执行：节点 3 HTML 代码合成（`callCoderModel`）→ 节点 4 `validateScenePayload` 静态体检。
   - 若体检通过：写入 L2 缓存，触发 `onEvent('result', finalPayload)`，返回 `{ done: true, result: finalPayload }`。
   - 若体检未通过：返回 `{ done: false, needsHeal: true, healCheckpoint: { ...checkpoint, draftSceneCode, draftSceneMetadata, validationErrors, coderModel, coderUsage, fallbackUsed, fallbackReason } }`。
3. **`runHealStage(healCheckpoint, { env, cacheStore, signal, deadlineAt, onEvent })`**
   - 基于 `healCheckpoint` 执行 1 次 `buildRepairMessages` + `callCoderModel` + `validateScenePayload` 复检。
   - 复检通过：写入 L2 缓存，触发 `onEvent('result', finalPayload)`，返回 `{ done: true, result: finalPayload }`。
   - 复检仍未通过：抛出明确错误（含具体 `rechecked.errors`）。
4. **原有 `orchestrateScene`** 内部改为依次串联调用 `runPlanStage` → `runCodeStage` → `runHealStage`，消除重复代码。

### 3.3 `functions/src/sceneJobs.js`
将任务管理器改造为支持分阶段接力的持久化状态机：

1. **任务对象数据结构（写入 `scene-jobs/${id}.json`）**：
   ```js
   {
     id,
     state: 'planning', // 'planning' | 'planned' | 'coding' | 'needs_heal' | 'healing' | 'done' | 'error'
     currentStage: 'planning',
     stepAttempt: 0,           // 防止并发重入的递增版本号
     stageStartedAt: Date.now(),
     lastHeartbeatAt: Date.now(),
     createdAt: Date.now(),
     updatedAt: Date.now(),
     expiresAt: Date.now() + 15 * 60 * 1000, // 延长 TTL 至 15 分钟
     events: [],
     checkpoint: null,         // planning → coding 的序列化中间态（不含大体积无关字段）
     healCheckpoint: null,     // coding → healing 的序列化中间态
     result: null,             // 仅 state === 'done' 时落盘，同时清空 checkpoint / healCheckpoint 节省空间
     error: null,
   }
   ```
2. **拆出两个核心方法**：
   - `create(payload)`：初始化任务落盘后，**仅启动第 1 棒 `planning`**（在 `EdgeRuntime.waitUntil` 中执行），立即返回 `202 { jobId, state: 'planning', pollAfterMs: 1000 }`。
   - `advance(id)`（供下一棒调用）：
     - 读取 `job`，若不存在返回 `null`；
     - **幂等防重入保护**：
       - 若 `job.state === 'done'` 或 `'error'`，直接返回当前摘要（200）；
       - 若 `job.state` 处于运行态（`'planning' | 'coding' | 'healing'`）且 `Date.now() - job.lastHeartbeatAt < 35_000`，说明当前棒仍在正常执行，直接返回 `202 { jobId, state: job.state, alreadyRunning: true }`，**绝不重复启动大模型调用**；
       - 若 `job.state === 'planned'`：先将 `state` 翻转为 `'coding'`、`stepAttempt += 1`、`stageStartedAt = updatedAt = lastHeartbeatAt = Date.now()` 并**先落盘**，再用 `EdgeRuntime.waitUntil` 启动 `runCodeStage`；
       - 若 `job.state === 'needs_heal'`：先将 `state` 翻转为 `'healing'`、`stepAttempt += 1` 并**先落盘**，再启动 `runHealStage`；
       - **单棒被平台强杀后的断点续跑（重要生产级兜底）**：若 `job.state` 停留在 `'coding'` 且 `Date.now() - job.lastHeartbeatAt >= 35_000` 且 `job.stepAttempt < 2`（最多自动续跑 1 次），允许重入 `coding`（并传入 `preferFallback: true` 直接走千问备用模型），彻底挽救偶发强杀！
3. **心跳与错误收敛**：
   - 心跳间隔调整为 **5 秒**（`setInterval(flushHeartbeat, 5000)`），每次刷新 `job.lastHeartbeatAt = job.updatedAt = Date.now()`；
   - `flush` 失败时打印具体 `error.message`（不要吞掉错误原因），便于在 Qoder 后台日志定位 Storage 写入异常；
   - `get(id, after)` 返回给前端时**不要下发庞大的 `checkpoint` / `healCheckpoint`**，只返回 `{ id, state, currentStage, stageStartedAt, lastHeartbeatAt, updatedAt, expiresAt, events, result, error }`，减轻轮询带宽。

### 3.4 `functions/src/handler.js`
在 `/api/scene/jobs` 路由中增加推进动作：
- `POST /api/scene/jobs`：
  - 若带 `?id=<uuid>&action=step`（或新增 `POST /api/scene/jobs/step`）：调用 `sceneJobs.advance(id)`，不存在返回 `404`，成功返回 `202 { jobId, state, pollAfterMs: 1000 }`；
  - 否则按原逻辑调用 `sceneJobs.create(body)` 返回 `202`。
- `GET /api/scene/jobs?id=<uuid>&after=<cursor>`：保持不变，返回精简后的状态与增量事件。

### 3.5 `src/services/sceneOrchestrator.js`
1. **轮询状态机适配**：
   - 将合法运行态扩展为 `['running', 'planning', 'planned', 'coding', 'needs_heal', 'healing']`（保留 `'running'` 兼容旧后端）。
   - 当轮询拿到 `data.state === 'planned'` 或 `data.state === 'needs_heal'` 时：
     - 立即调用 `POST /api/scene/jobs?id=${encodeURIComponent(jobId)}&action=step` 触发下一棒；
     - 用本地变量 `triggeredSteps`（如 `${data.state}:${data.updatedAt}`）防止重复触发，遇到临时网络抖动最多重试 2 次。
2. **更敏锐的断流检测与清晰诊断**：
   - 将心跳断流阈值从 `90_000` 调整为 **`45_000`**（配合后端 5 秒心跳，已留足 9 倍容错）；
   - 当检测到运行态（如 `coding`）心跳断流超过 `40_000` 时，先尝试调用 1 次 `action=step` 触发后端断点续跑（自动切备用模型）；若仍无进度才抛出 `ORCHESTRATE_STALLED`，并在报错信息中明确带出阶段名与已耗时，例如：
     `生成任务在「${stageLabel}」阶段长时间无进度（最近心跳距今 ${staleSec} 秒），请重试。`

### 3.6 `dev/test-function.mjs`（自动化回归测试）
在现有测试基础上新增以下 4 组用例（均使用 `createFakeStorage` + `mock.method(globalThis, 'fetch', ...)`）：
1. **三阶段接力完整走通**：`create`（`planning` → `planned`）→ 前端自动 `action=step`（`coding` 首次故意产出不合规 HTML → `needs_heal`）→ 前端自动 `action=step`（`healing` → `done`），断言最终返回有效 `sceneCode` 且 `events` 顺序完整；
2. **规划流停滞自动降级**：模拟规划阶段流停滞超过 `streamIdleMs`，断言不报错，自动进入 `planned`（`plannerDegraded: true`）并由 `coding` 成功生成；
3. **防并发重入幂等**：任务处于 `coding` 且心跳新鲜时，并发调用 `action=step` 返回 `alreadyRunning: true` 且不重复调用上游大模型；
4. **单棒被强杀后的断点续跑**：人为把 Storage 中处于 `coding` 的任务 `lastHeartbeatAt` 改早 40 秒，触发 `action=step`，断言能自动续跑切备用模型并最终返回 `done`。

---

## 四、工程约束与红线（不可违反）

1. **包管理器**：仅使用 `pnpm`（Windows 下 `pnpm.cmd`），禁止 `npm` / `yarn`。
2. **密钥安全**：严禁将 `DEEPSEEK_API_KEY`、`QWEN_API_KEY` 等写入前端代码、Storage JSON 或控制台日志（日志仅记录是否已配置）。
3. **兼容性保护**：
   - 不破坏本地 Node 服务 `server/index.js` 的 `/api/scene/orchestrate` SSE 入口；
   - 不改动 `src/data/models.json`、本地 65 个离线模型及 AI 出题 `/api/quiz/generate` 逻辑；
   - 不破坏工作区已有未提交修改，不随意 `git reset` / 清理文件。
4. **教学视觉铁律**：不修改 `ragOrchestrator.js` 中关于「力学/运动学定性情景严禁在运动物体上叠加受力箭头、定量分析独立画布切换」的提示词红线。

---

## 五、构建、发布与线上验收标准

### 5.1 本地构建与自动化验收
在项目根目录依次执行（每项必须全绿通过）：
1. `pnpm build`（确保同时产出最新 `functions/app.js` 与 `dist/`）
2. `pnpm verify:functions`（全量通过，含新增 4 组接力与容错测试）
3. `pnpm verify:rag`（确认本地路由与模型分类未受影响）

### 5.2 Qoder 发布核对
- 确保本次发布的 `dist/` 与 `functions/app.js` 来自同一次 `pnpm build`；
- 核对 Qoder Functions 环境变量中 `DEEPSEEK_API_KEY` 与 `QWEN_API_KEY` 均已绑定。

### 5.3 线上真实端到端验收（核心通过标准）
在 `https://physics-lab-k7s9cskuyo2.qoder.zone/?prep=1` 完成以下验证并记录证据：
1. **核心复现用例（传送带题，未命中缓存）**：
   - 上传原 `physics_belt_problem.png` → 识图 → 选择 2D → 点击生成；
   - 观察浏览器 Network 面板：
     - 发出 `POST /functions/v1/app/api/scene/jobs` 返回 `202` + `jobId`；
     - 轮询 `GET /functions/v1/app/api/scene/jobs?id=...` 看到 `planning` → `planned`；
     - 前端自动发出 `POST /functions/v1/app/api/scene/jobs?id=...&action=step` 返回 `202`，进入 `coding`；
     - 最终返回 `state: "done"` 且包含有效 `sceneCode`；
     - **验收通过底线**：备课 1280×720 画布首屏正常渲染、无白屏/报错、可正常播放。
2. **本地精品库路由回归**：输入打点计时器题，确认在 `planning` 第一棒直接命中本地模型返回 `done`（零大模型耗时）。
3. **AI 出题与识图回归**：确认 AI 出题与识图功能无任何回退。
4. **若线上某棒仍出现异常**：记录该任务的 `jobId`、`currentStage`、最后一次 `lastHeartbeatAt` 与 `stageStartedAt` 的差值（即可精确测出 Qoder 平台的单次 `waitUntil` 硬时限秒数），以及 Qoder 后台对应时间点的函数运行日志。

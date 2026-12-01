## 项目概述
面向高中物理课堂的交互式 3D 力学演示沙盒（"高中物理教学系统"）。数据驱动：模型元信息集中在 `src/data/models.json`，目录树、参数面板、观测值、显示开关、联动曲线全部由配置生成。当前形态：首页（六本教材 + 模型库）→ 沙盒详情页，支持专注模式投屏与一键导出 PNG。也可通过 `window.PhysicsLab` 供外部 Agent / 控制台驱动。

## 技术栈
- Vite 7 + 原生 JavaScript（ESM），SPA 前端 + Node 原生 http 后端代理（`server/index.js`）
- Three.js（3D 场景）、cannon-es（碰撞物理）、chart.js（联动曲线）、ajv（schema 校验）
- 包管理器：pnpm（已从 npm 迁移，lock 为 `pnpm-lock.yaml`）
- 运行时：Node.js 24（`requires = ["nodejs-24"]`）

## 目录结构
- `src/main.js`：入口，挂载 `App` + `installPhysicsLab(app)`（暴露 `window.PhysicsLab`）
- `src/app/App.js`：应用根
- `src/core/`：引擎核心（`Engine.js`、`ModelManager.js`、`AssetManager.js`、`BaseModel.js`、`SimulationClock.js`、`EventBus.js`、`ResourceTracker.js`、`CollisionWorld.js`、`ModelRegistry.js`）
- `src/data/`：`models.json`（模型配置）、`models.schema.json`、`curriculum.*`（教材章节）、`domains.js`（学科领域）
- `src/models/`：各模型 `BaseModel` 子类（按 `kinematics/*`、`dynamics/*` 等 module 前缀自动推断领域）
- `server/index.js`：后端服务（承载 `dist/` 静态资源 + 把 `/api/deepseek`、`/api/coze` 转发到外部，从环境变量读 token 注入 `Authorization: Bearer`）
- `src/ui/`、`src/agent/`、`src/utils/`、`src/styles/`
- `scripts/`：校验与自检脚本 + 本项目的 preview/deploy 包装脚本
- `public/covers/`、`public/docs/`、`public/agent-tools.json`

## 关键入口 / 核心模块
- SPA 入口：`index.html` → `src/main.js`
- 模型声明机制：实现一个 `BaseModel` 子类 + 在 `models.json` 声明 `charts`/参数/观测，即可被目录树、参数面板、联动曲线自动集成
- 回归测试（Node 侧，无浏览器）：`pnpm verify`（`node scripts/verify-models.mjs`；实际结果以运行输出为准）
- 浏览器自检脚本见下：
  - `pnpm verify:browser`（headless Edge + CDP，需先起 dev 服务）
  - `pnpm verify:api`（`window.PhysicsLab` 全链路）
  - `scripts/e2e-charts.html` / `scripts/e2e-ui.html`（无头浏览器 E2E，断言写入页面 `<pre id="e2e-result">`）

## 运行与预览
- 预览型（`preview_enable = "enabled"`），端口 5000（`.preview` 的 `expose_port`，不可 hardcode，读不到 fallback 5000）
- 前后端一体化：`server/index.js`（Node 原生 http）承载 `dist/` 静态资源，并把 `/api/deepseek`、`/api/coze` 转发到外部 API，**从环境变量读取 token 注入 `Authorization: Bearer <token>`**（前端只发相对路径，不触碰任何 secret）
- 预览入口与部署入口（`.coze` 的 `[dev]` / `[deploy]`）统一：`scripts/build.sh`（pnpm install + `vite build` 产出 dist）+ `scripts/run.sh`（`node server/index.js`，监听 5000）
- `vite.config.js` 的 `server.proxy` 仅用于**本地开发**（`pnpm dev`），同样支持注入 `VISION_API_TOKEN`/`DEEPSEEK_API_KEY`；线上不依赖该 proxy，一律走 `server/index.js`
- 注意：这是 Vite 构建工程，页面需由服务端承载（`pnpm dev` 或 `node server/index.js`）经 http:// 访问；直接双击 `index.html`（file://）会白屏（页面有提示兜底）

## 用户偏好与长期约束
- Node 项目只用 pnpm，禁止 npm / yarn
- 端口只暴露 5000，禁止 hardcode，从 `.preview` 读取；9000 系统保留端口禁用
- 预览/部署脚本、`.coze`、`.preview` 相关改动需保持与上面的映射一致
- `public/`、`src/data/models.json` 是模型内容来源，新增模型优先走配置驱动，不硬编码 UI

## 常见问题和预防
- **file:// 白屏**：必须经 http:// 访问，不要直接双击 index.html
- **线上 AI 401 Missing authorization header**：由 `server/index.js` 后端代理解决——前端相对路径 `/api/...`，后端从环境变量读 `VISION_API_TOKEN`（图片识题 coze）与 `DEEPSEEK_API_KEY`（AI 生成 deepseek）注入 `Authorization: Bearer`。未配置对应变量时，代理返回明确 401（`missing token for /api/...`）而非静默无鉴权转发
- **HMR/代理失效**：dev server 需绑定 0.0.0.0；本地 `pnpm dev` 的 `/api/deepseek`、`/api/coze` proxy 需对应环境变量（`DEEPSEEK_API_KEY`、`VISION_API_TOKEN`/`COZE_API_TOKEN`）才注入 Authorization
- **观测量 NaN**：模型接入回归测试会判失败，改模型后跑 `pnpm verify`
- **端口占用**：先检查占用进程及影响，不擅自清理进程；绝不碰 9000

## 项目协作与验收补充（以当前代码为准）
- 当前 `models.json` 有 95 条目，其中 93 个 `ready` 静态模型、2 个 `planned`；数量随配置变化，以实际清单为准。修改模型或共享引擎后运行 `pnpm verify`，检查配置、物理行为及观测值有限性；该脚本并不等同于所有模型的完整浏览器验收。按影响范围补充浏览器和人工检查，不固定宣称断言数量。
- `src/ui/AiDemo.js` 负责题目队列、调用 `/api/coze/run` 识图和 `/api/deepseek/chat/completions` 生成；`scenePrompt.js` 定义提示词，`generatedScene.js` 提供生成场景辅助能力，生成结果在 sandbox iframe 展示。`server/index.js` 代理并从环境变量注入密钥；严禁将密钥写入前端、日志或仓库。真实服务验证必须使用实际响应，标记时间、场景和结果，不得以模拟冒充。
- 静态模型由 `Engine.js` 管理 Three.js 场景、透视相机和 OrbitControls；结合模型 bounds、`fitView.js` 和配置相机取景，尺寸变化更新投影。AI 场景通过 `generatedScene.js` 的取景和相机管理器协调自由视角与跟随；避免播放期间反复重置用户视角，检查资源释放、横竖屏及遮挡。
- **全局视觉与教学铁律（定性/定量双画布分离）**：对于 AI 生成及新建物理演示，严禁在运动物体上直接叠加受力箭头（`ArrowHelper`）、速度/加速度矢量或浮动文字标注；默认情景画布仅做纯净「定性现象演示」。受力分析与机械运动定量描述须在教师确认定性无误后按需增量加入，放在通过画布内 UI 按钮一键切换的独立「定量分析画布」（独立质点受力图 FBD + 机械运动描述与实时数据/曲线）中，两画布共享仿真时钟与播放控制，互不遮挡。
- 手机端 `public/mobile-upload.*` 配合 `server/mobileUpload.js` 的内存会话及分角色令牌上传图片；电脑端 `AiDemo.js` 生成二维码、轮询接收并管理多题队列。会话有过期、上传大小和队列限制；修改时核查重复上传、结束、过期、切题及清理。内存会话不保证服务重启后保留。
- 测试命令以 `package.json` 为准：`pnpm verify`、`pnpm verify:browser`、`pnpm verify:api`、`pnpm audit:models`、`pnpm audit:browser`；`pnpm build` 验证构建。浏览器脚本当前硬编码本机 Edge、调试端口及 `127.0.0.1:5199`，需要对应服务和环境；这些是现存脚本限制，不授权新增对外端口。`scripts/e2e-charts.html`、`scripts/e2e-ui.html` 是页面测试入口，先核实其运行方式。当前工作区缺少 `.preview`，端口按既有约束处理；`index.html` 当前在工作区被删除，构建和浏览器验证可能受阻，须保护这一既有改动。
- 物理场景开发使用 `physics-scene-development` 技能：先定义阶段验收，再自主实施、测试、修复和审查；将可独立的分析和测试交给可用的子 Agent，由主 Agent 汇总核验。若运行环境不允许委派，主 Agent 完成并说明限制。
- 明确授权的开发任务中，普通实现决策、调查、测试和修复无需逐步确认。删除重要文件、大规模架构重构、修改其他项目、密钥账号或全局配置、Git commit/push、部署及可能丢失数据的操作必须事先获得用户授权。保护已有未提交修改；不清理 Git 工作区，不修改无关文件。操作前检查状态，结束时核对差异。
- 每阶段定义验收标准并记录证据，必要测试未通过不得宣布阶段完成。最终报告分别列出真实服务验证、实际浏览器验证、自动化测试、模拟测试和未验证项；缺少凭据或环境时如实报告阻塞，不伪造通过。

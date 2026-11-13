# 物理沙盒 · 高中力学 3D 演示

面向高中物理课堂的交互式演示沙盒。基于 **Vite + Three.js + 原生 JavaScript**，数据驱动：模型元信息集中在 `src/data/models.json`，目录树、参数面板、观测值、显示开关、联动曲线全部由配置生成，新增模型只需实现一个 `BaseModel` 子类并声明 `charts`。

当前形态：**首页（六本教材 + 模型库）→ 沙盒详情页**，支持专注模式投屏与一键导出 PNG。

---

## 手机拍照上传

在「AI 现场生成」或「教师备课」中选择「手机拍照上传」，手机扫码后拍照或选择 JPEG、PNG、WebP 图片（原图最大 30 MB），调整裁剪范围并预览后上传（裁剪结果最大 10 MB）。上传后可以继续裁剪同一张照片或选择新照片，无需重新扫码；电脑会按顺序识题、生成并在题目列表中管理演示。点击题目可切换场景，重置演示会从头播放。二维码有效期为 10 分钟，重新生成二维码会取消原上传会话。

教师备课（T3）的扫码入口在 `http://localhost:5173/?prep=1` 第一步「上传题目」：电脑端生成二维码 → 手机微信「扫一扫」打开上传页 → 拍照/相册选择 → 裁剪并上传 → 电脑自动收到图片并更新预览 → 点击「开始识图」调用真实 Coze。手机与电脑必须访问同一个 Vite 服务，不能用 `127.0.0.1` 启动后让手机扫码；二维码应显示 `10.x` / `172.16–31.x` / `192.168.x` 局域网地址。会话过期、二维码被重新生成或电脑重启后，需要在电脑端点击「重新生成二维码」再扫。

本地开发必须让 Vite 监听所有网卡，手机才能访问二维码里的局域网地址：

```sh
pnpm dev --host 0.0.0.0 --port 5173 --strictPort
```

仓库的 `vite.config.js` 已默认 `server.host: '0.0.0.0'`，但命令行显式传 `--host 127.0.0.1` 会覆盖它，导致手机无法连接。构建后的完整服务使用 `pnpm build` 和 `pnpm start`。手机和电脑需访问同一服务：本地测试时应连接同一局域网，允许手机访问电脑的服务端口（Windows 首次启动 Node 时，防火墙弹窗需允许“专用网络”；当前网络为“公用”时也要允许 Node.js 入站）。电脑使用 localhost 时会自动选取局域网地址；如果存在多个网卡，可在二维码下切换地址。部署在反向代理后、服务器地址与外部访问地址不一致时，可设置 `MOBILE_UPLOAD_BASE_URL` 为手机可以访问的站点根地址（例如 `https://physics.example.com`）。公网环境必须使用可由手机访问的 HTTPS 域名；如果电脑访问的地址不是该域名，请配置 `MOBILE_UPLOAD_BASE_URL`。二维码不会使用 localhost 地址。

验证监听是否正确：电脑上执行 `Get-NetTCPConnection -LocalPort 5173 -State Listen`，`LocalAddress` 应为 `0.0.0.0`（不是 `127.0.0.1`）；再用手机浏览器打开二维码里的 `http://<局域网IP>:5173/mobile-upload.html` 应能加载页面。

手机页面刷新后需重新扫码；若二维码已过期，需在电脑端点击「重新生成二维码」后再扫。微信内置浏览器的拍照和相册行为受微信、手机系统与权限设置影响，需要在真实设备上验证。

上传会话暂存在单个 Node 进程内，图片由电脑接收后清除，过期后会话清除，不写入磁盘。题目与生成结果只保存在当前电脑页面内，刷新页面后不会保留。使用多进程或多实例时，需要共享会话存储及图片存储并保证过期清理；单纯静态托管和 `vite preview` 不提供此功能。视觉识别和演示生成分别使用 `QWEN_API_KEY` 与 `DEEPSEEK_API_KEY`。

本地在 `.env.local` 中配置两个密钥。可选的 `QWEN_BASE_URL`、`QWEN_MODEL_ID`、`DEEPSEEK_BASE_URL` 和 `DEEPSEEK_MODEL_ID` 分别设置接口地址和模型，默认使用北京地域 Qwen 兼容接口、`qwen3.8-flash`、DeepSeek 官方接口和 `deepseek-flash`。阿里云密钥与地域对应，其他地域或工作空间专属地址请设置 `QWEN_BASE_URL`。服务进程已有的环境变量优先于 `.env.local`，修改配置后重启服务。仓库提供了一个不含真实密钥的模板 `.env.example`，新克隆后先复制为 `.env.local`（Windows：`Copy-Item .env.example .env.local`；Linux/macOS：`cp .env.example .env.local`）再填值。

---


## 快速开始

需要 Node.js **20.19+**，包管理器只用 pnpm。

```sh
pnpm install
pnpm dev --host 0.0.0.0 --port 5173 --strictPort
# 电脑：http://localhost:5173
# 手机扫码：使用二维码里的 http://<局域网IP>:5173 地址（需同一局域网）
```

教师备课（T3）入口：`http://localhost:5173/?prep=1`。

Windows 下同样只使用 pnpm（仓库不提供 `.bat` 启动脚本），按上面的命令执行即可。
**注意**：本工程是 Vite 项目，直接双击 `index.html` 会走 `file://` 协议、ES 模块被浏览器拦截，页面会给出提示而不是白屏。

生产构建与本地运行（`pnpm start` 启动 Node 服务，同时承载 `dist/`、`/api/*` 代理与手机扫码上传）：

```sh
pnpm build
pnpm start            # 默认 http://127.0.0.1:5000
```

回归测试（Node 侧，无需浏览器，676 项断言）：

```sh
pnpm verify           # = node scripts/verify-models.mjs
```

浏览器端自检（开发期，需先 `pnpm dev` 起在 5199 端口）：

| 脚本 | 用途 |
| --- | --- |
| `pnpm verify:browser` | headless Edge + CDP 逐个载入模型，校验 3D 场景 / 参数面板 / 观测行 / 图表同步，并把截图写到 `$SHOT_DIR`（默认 `/tmp/labshots`）。观测量出现 NaN 会直接判失败。 |
| `pnpm verify:api` | 验证 `window.PhysicsLab` 全链路：载入 → 设参 → 播放 → 快进 → 取状态，确认界面与 3D 真正跟着变。 |
| `/scripts/e2e-charts.html` | 连续切换 5 个模型 3 轮，断言 Chart.js 实例销毁重建、无泄漏 |
| `/scripts/e2e-ui.html` | 首页（6 教材卡 + 模型库入口）→ 模型库（4 领域 / 34 卡）→ 进入沙盒 → 参数/图表 → 导出 PNG → 专注模式 → 切模型 → 返回首页 全链路 |

断言结果写进页面里的 `<pre id="e2e-result">`，便于无头浏览器抓取。

---

## 界面与交互

### 首页 / 教材 + 模型库

首页只保留两个入口，避免卡片墙与筛选器堆叠：

- **教材**：六张卡片（必修一 / 必修二 / 必修三 / 选修一 / 选修二 / 选修三），左侧是该册**人教版 PDF 的原始封面**（`public/covers/`，已随仓库提交；如需重新生成，用 `pnpm covers` 从本地 `教材资料/` 的第 1 页渲染，该目录是本地资料、不随仓库提供），右侧是册名、定位、章节数 / 模型数，下方列出该册**有模型的章节清单**。点击进入该册的章节页——顶部信息卡同样用大尺寸封面，模型按章节分组排列。
- **模型库**：首页上只是一张入口卡（显示四领域与各自模型数），点击进入独立的模型库页。库内**按学科领域分类**而不是教材：力学 / 热力学 / 光学 / 电学（`src/data/domains.js`），顶部领域标签带数量，下方是该领域的模型卡片网格与搜索框。
  - 领域由 `module` 目录前缀自动推断（`kinematics/*`、`dynamics/*`、`waves/*` → 力学），新增模型不用改配置；模型自带 `domain` 字段时优先生效。
  - 四个领域均已交付：力学 22 个、电学 6 个、热力学 3 个、光学 3 个，共 34 个可交互模型。
- 点击卡片 → 淡入切换到沙盒，URL 同步为 `?model=<id>`；浏览器前进/后退、直接分享链接均可用。返回首页会回到总览，而不是停在上次那一册或模型库。
- 停留在首页时不创建 WebGL 上下文（引擎懒加载），也不渲染场景。

### 沙盒

- 左侧目录为**两级折叠**：教材册 → 章 → 模型，折叠状态在会话内保留；搜索时自动展开。
- 舞台下方是**图表条**（不再浮在 3D 画面上遮挡落点），可点右上角 `−` 收起；无图表的模型整条隐藏，画布自动占满。
- 右侧参数栏为独立卡片列：模型信息 / 参数（滑块 + 数值）/ 实时观测 / 教学提示。
- 每个模型可在 `models.json` 里声明 `camera`（`position` + `target`），切换模型时自动取景，「重置视角」回到该取景。
- 快捷键：`空格` 播放/暂停、`F` 专注模式、`Esc` 退出专注。

### 专注模式（投屏）

点右上角「专注模式」或播放条最右侧的全屏图标：隐藏侧栏、顶栏、参数栏、页脚与图表条，舞台铺满视口，播放控制条变成底部居中的悬浮玻璃胶囊。同时会尝试进入浏览器全屏；被策略拦截时仍保留无侧栏布局，按 `Esc` 或右上角「退出专注」返回。

### 导出图片

播放条上的「导出图片」把当前 3D 画面 + 曲线 + 标题/章节/参数摘要合成为一张 1600px 宽的 PNG 并下载。

实现要点：

- WebGL 渲染器以 `preserveDrawingBuffer: true` 创建，导出前手动 `renderNow()` 重绘一帧，规避「截图全黑」；
- 3D 画布是 **alpha 透明**的，渐变底由 CSS 承载；合成时在 Canvas 2D 里用同一组色标重绘渐变，再 `drawImage` 叠加，避免透明底变黑；
- 图表直接用 Chart.js 的 canvas 二次绘制，圆角裁切 + 统一页脚水印。

---

## 目录结构

```
src/
├── core/                     # 与具体物理模型无关的引擎层
│   ├── Engine.js             # 场景、相机、渐变底、渲染循环、OrbitControls、取景
│   ├── SimulationClock.js    # 固定步长（1/120 s）时钟，支持暂停/单步/倍速
│   ├── BaseModel.js          # 模型基类：init / update / reset / getState / dispose
│   ├── ModelManager.js       # 模型切换、加载、生命周期编排
│   ├── ModelRegistry.js      # 读取 models.json + schema 校验 + 动态 import
│   ├── CollisionWorld.js     # 外部引擎适配层（cannon-es 懒加载 + 资源释放）
│   ├── ResourceTracker.js    # 几何体/材质/纹理的统一释放
│   ├── AssetManager.js       # 共享资源引用计数（预留）
│   └── EventBus.js           # 模型 → 界面的事件总线
├── models/                   # 物理模型（每个模型一个目录）
│   ├── kinematics/horizontal-projectile/   # 平抛运动（双球对照）
│   ├── kinematics/oblique-projectile/      # 斜抛运动（轨迹族 + 最大射程角）
│   ├── kinematics/free-fall-tube/          # 自由落体 / 牛顿管（真空对照）
│   ├── dynamics/inclined-plane/            # 斜面受力与滑动
│   ├── dynamics/block-on-board/            # 滑块—木板（板块模型）
│   ├── dynamics/conveyor-belt/             # 水平传送带
│   ├── dynamics/friction/                  # 摩擦力（静摩擦→滑动摩擦）
│   ├── dynamics/elevator/                  # 电梯超重与失重
│   ├── circular-motion/conical-pendulum/   # 圆锥摆
│   ├── circular-motion/bridge-arc/         # 汽车过拱形桥（凸/凹）
│   ├── circular-motion/train-turn/         # 火车转弯（内外轨高度差）
│   ├── gravitation/kepler-orbit/           # 开普勒三定律（椭圆 + 面积扫描）
│   ├── energy/air-track/                   # 气垫导轨验证机械能守恒
│   ├── momentum/rocket-recoil/             # 火箭反冲（变质量 + 粒子尾焰）
│   ├── momentum/collision-restitution/     # 弹性/非弹性碰撞（恢复系数连续可调）
│   ├── oscillations/spring-oscillator/     # 水平弹簧振子
│   ├── oscillations/simple-pendulum/       # 单摆
│   ├── oscillations/damped-oscillator/     # 阻尼振动（包络线 + 机械能衰减）
│   ├── oscillations/resonance/             # 共振（五摆阵列 + A–ω 曲线）
│   ├── waves/string-wave/                  # 绳波的形成与传播
│   ├── waves/doppler/                      # 多普勒效应（波前挤压 + 双观察者）
│   ├── momentum/central-collision/         # 两球对心碰撞（cannon-es）
│   ├── electrostatics/point-charge-field/  # 库仑定律与电场叠加（场强箭头阵列）
│   ├── electrostatics/parallel-plate/      # 带电粒子在平行板间的偏转（类平抛）
│   ├── circuits/closed-circuit/            # 闭合电路欧姆定律（U–R / P–R 曲线）
│   ├── magnetism/lorentz-circle/           # 洛伦兹力圆周运动（复数旋转解析解）
│   ├── induction/motional-emf/             # 导体棒切割磁感线（楞次定律）
│   ├── induction/ac-generator/             # 交变电流的产生（线圈旋转 + 波形）
│   ├── thermodynamics/kinetic-theory/      # 分子热运动与压强（冲量统计）
│   ├── thermodynamics/gas-laws/            # 气体实验定律（p–V 图面板）
│   ├── thermodynamics/first-law/           # 热力学第一定律（三根能量条）
│   ├── optics/refraction-tir/              # 光的折射与全反射（菲涅尔亮度）
│   ├── optics/double-slit/                 # 双缝干涉（屏上条纹 + 光强曲线）
│   └── optics/photoelectric/               # 光电效应（遏止电压 + 截止波长）
│   （每个目录内：physics.js 纯公式 + index.js 渲染与交互）
├── ui/
│   ├── HomeView.js           # 首页：总览（教材六卡 + 模型库入口）/ 教材页 / 模型库页
│   ├── catalogTree.js        # 「册 → 章 → 模型」目录树（沙盒侧栏）
│   ├── ChartPanel.js         # Chart.js 实例管理：mount / sample / update / unmount
│   └── chartSampler.js       # 纯数据层：时间窗口、去重、时间轴回退自动清空
├── utils/
│   ├── render.js             # 矢量箭头 / 频闪点池 / 轨迹线 / 十字准星 / 参考线 / 曲线面板
│   ├── capture.js            # 导出 PNG：渐变底 + 3D 画面 + 图表卡片合成
│   ├── format.js             # 数值格式化
│   └── validation.js         # 参数校验与默认值
├── data/
│   ├── models.json           # 模型清单（教材引用、参数、预设、观测、图表、开关、取景）
│   ├── models.schema.json    # JSON Schema 校验
│   ├── covers.js             # 教材封面路径（首页/教材页/侧栏共用）
│   ├── curriculum.json       # 教材章节映射
│   ├── curriculum.js         # 章节标题/短标签查询
│   └── domains.js            # 学科领域（力学/热力学/光学/电学）与模型归类
├── app/App.js                # 视图路由、目录树、参数面板、专注模式、导出
├── styles/main.css           # 设计令牌 + 组件样式（浅色 SaaS 风格）
└── main.js
```

---

## 当前进度

`src/data/models.json` 已登记 **80 个模型**，其中 34 个已接入物理内核（力学 22 · 电学 6 · 热力学 3 · 光学 3）：

| 模型 | 用到的解法 | 教学要点 |
| --- | --- | --- |
| 平抛运动 `horizontal-projectile` | 解析解 `x=v₀t`、`y=h−½gt²` | 双球对照验证「落地时间与初速度无关」；频闪打点、分速度矢量、地面/墙面投影、vy–t 与 V–t 曲线 |
| 斜抛运动 `compulsory-2-ch5-4` | 飞行时间/射程/最高点解析式 | `t*=(v₀sinθ+√(v₀²sin²θ+2gh))/g`；最大射程角 `tanθ*=v₀/√(v₀²+2gh)`（h=0 时 45°）；五档抛角轨迹族、分速度矢量 |
| 自由落体 / 牛顿管 `compulsory-1-ch2-2` | 真空 `a=g` / 有空气终极速度模型 | 硬币与羽毛同管对照：真空同时落地，有空气羽毛显著滞后；频闪残影、下落高度/速度曲线 |
| 斜面受力与滑动 `inclined-plane` | 分段动力学 + 静摩擦临界 | 重力分解 G₁/G₂、支持力、摩擦力；`tanθ ≤ μs` 时静止 |
| 摩擦力 `compulsory-1-ch3-2` | 静摩擦→滑动摩擦分段 + 起滑临界 | 弹簧测力计锯齿线、起滑时刻 `t=μs·mg/k`、痕迹与临界点标记；f–t 与 x–v 曲线 |
| 滑块—木板 `block-on-board` | 分段动力学 + 共速时刻解析截断 | 一对摩擦力相互作用、共速速度 `mv₀/(m+M)`、动能损失 = `f·Δs`；v–t 与能量曲线 |
| 水平传送带 `compulsory-1-ch4-7` | 追及带速的分段解析 | `a=μg` 与质量无关、划痕 `Δs=(v带−v₀)²/2μg`、共速后静摩擦为零 |
| 电梯中的超重与失重 `compulsory-1-ch4-5` | 解析运动剖面（加速→匀速→减速） | 视重 `N=m(g+a)`：加速上升超重、减速上升失重、完全失重时人脱离托板；视重条与参考虚线 |
| 圆锥摆 `compulsory-2-ch6-3` | 稳态解析 `ω=√(g/(Lcosθ))` | `T=mg/cosθ`、向心力 `mg·tanθ`；力三角形、圆锥面、水平投影的简谐曲线 |
| 汽车过拱形桥 `compulsory-2-ch6-6` | 曲率判据 `N=m(g·cosφ+sign·v²κ)` | 桥顶 `N=m(g−v²/R)`；`v≥√(gR)` 时脱离桥面转斜抛；凹形桥 `N=m(g+v²/R)` 永不腾空 |
| 火车转弯 `compulsory-2-ch6-5` | 侧向力精确分解 + 摩擦饱和判据 | 设计速度 `v₀=√(gr·tanθ)` 时轮缘力为 0；超速内侧挤压、失速外侧挤压；侧滑临界 `v_max=√(gr(tanθ+μ)/(1−μtanθ))`；横截面五力图 |
| 开普勒三定律 `compulsory-2-ch7-1` | 椭圆极坐标 + 偏近点角牛顿迭代 | 太阳在焦点、面积速度 `πab/T` 恒定、`T²∝a³/M`；实时扫过扇形与等面积对照 |
| 气垫导轨验证机械能守恒 `compulsory-2-ch8-6` | 速度 Verlet（恒加速度下精确） | `Eₖ+Eₚ=E` 三柱实时配平、`v²=2gh` 直线斜率 2g、光电门测速 |
| 反冲现象（火箭） `selective-1-ch1-5` | 变质量系统 + 齐奥尔科夫斯基公式 | 推力 `F=u·μ`、推重比不足则原地不动、`v=u·ln(m₀/m)−gt`、尾焰粒子 |
| 弹性碰撞与非弹性碰撞 `selective-1-ch1-3` | 恢复系数冲量解 `v₂′−v₁′=−e(v₂−v₁)` | 动量严格守恒、动能损失比例 `(1−e²)·m₂/(m₁+m₂)`；e 从 1 连续调到 0，碰撞闪光环 |
| 水平弹簧振子 `spring-oscillator` | 解析解 `x=Acos(ωt−φ)` | 位移与速度 90° 相位差、相位轮、能量转化、x–t 与 v–t 曲线 |
| 单摆 `selective-1-ch2-3` | 小角近似 `θ=θ₀cos(ωt)` | `T=2π√(L/g)` 与摆角、质量无关；切向速度、拉力、回复力分量、量角器 |
| 阻尼振动 `selective-1-ch2-6` | 欠阻尼精确解 `x=A₀e^(−βt)[cosω_dt+(β/ω_d)sinω_dt]` | 振幅按 `e^(−βt)` 衰减、周期略大于无阻尼、机械能持续下降；包络线图画布 + 振幅条 |
| 共振 `selective-1-ch2-8` | 受迫振动稳态解 `A=F/√((ω₀²−ω²)²+(2βω)²)` | 五摆阵列只有与驱动同频的摆大幅起摆；A–ω 共振曲线 + 当前频率标记球，与摆幅实时联动 |
| 绳波的形成与传播 `selective-1-ch3-1` | 行波 `y=A·sin(kx−ωt)` | `v=√(T/μ)`、`λ=v/f`；质点只上下振动不随波迁移、波峰锥、三条波长虚线、探点轨迹 |
| 多普勒效应 `selective-1-ch3-5` | 观测频率 `f′=f·v/(v∓v_s)` | 前方波前挤压（频率升高）、后方稀疏（频率降低）；两位观察者频率条、马赫数、波前按年龄渐隐 |
| 两球对心碰撞 `selective-1-ch1-1` | cannon-es 检测 + 解析冲量 | 动量守恒、分离速度 = e × 接近速度、动能损失；p–t 曲线 |
| 库仑定律与电场叠加 `compulsory-3-ch9-2` | 库仑定律 + 场强矢量叠加 + 速度 Verlet | `F=kQ₁Q₂/r²`、`E=kQ/r²`；等量同种电荷中点场强为零、异种电荷中点最强；场强箭头阵列 + 中点探针 |
| 带电粒子在平行板间的偏转 `compulsory-3-ch10-5` | 类平抛解析 `y=qUL²/(2mdv₀²)` | 临界电压 `U_c=md²v₀²/(qL²)` 恰好擦边飞出；电子向上、正离子向下；偏转量正比于电压 |
| 闭合电路的欧姆定律 `compulsory-3-ch12-2` | 外阻扫描 + 功率匹配 | `I=ε/(R+r)`、`U=ε−Ir`；`R=r` 时输出功率最大 `ε²/(4r)`、效率恰为 50%；U–R 与 P–R 曲线面板 |
| 带电粒子在匀强磁场中的运动 `selective-2-ch1-3` | 复数旋转解析解（无积分漂移） | `r=mv/(qB)`、`T=2πm/(qB)` 与速率无关；正负电荷绕行方向相反；磁场标记 + 速度/洛伦兹力矢量 |
| 导体棒切割磁感线 `selective-2-ch2-1` | 一阶线性方程解析解 | `ε=BLv`、`F_A=B²L²v/R` 恒阻碍运动；`v=v∞+(v₀−v∞)e^(−t/τ)`、`τ=mR/(B²L²)`、`v∞=FR/(B²L²)` |
| 交变电流的产生 `selective-2-ch3-1` | 线圈匀速转动解析解 | `e=NBSω·sin(ωt)`、`Φ=BScos(ωt)`；`E_m=NBSω`、`E=E_m/√2`；中性面 e=0、Φ 最大；电流方向每半周反转 |
| 分子热运动与气体压强 `selective-3-ch1-1` | 真实分子动力学 + 冲量统计 | 逐分子弹性碰壁、`p=Σ冲量/(A·Δt)` 与 `p=NkT/V` 对照；实测压强围绕理论值涨落；麦克斯韦速率分布随温度右移 |
| 气体实验定律 `selective-3-ch2-2` | 状态方程 + 过程插值 | 等温 `pV=常量`、等压 `V/T=常量`、等容 `p/T=常量`；p–V 图面板实时标出状态点；等温做功 `nRT·ln(V₂/V₁)` |
| 热力学第一定律 `selective-3-ch3-2` | 能量守恒 + 单原子内能 | `ΔU=W+Q` 任意组合都成立；W/Q/ΔU 三根能量条实时配平；放热多于做功时温度下降 |
| 光的折射与全反射 `selective-1-ch4-1` | 斯涅尔定律 + 菲涅尔公式 | `n₁sinθ₁=n₂sinθ₂`；`θ_c=arcsin(n₂/n₁)`，入射角自动扫到 89°；越过临界角折射光消失、反射率跃至 100% |
| 双缝干涉 `selective-1-ch4-3` | 光强分布 `I=I₀cos²(πδ/λ)` | `Δx=Lλ/d`：波长越长条纹越疏、缝距越大条纹越密；屏上彩色条纹与 I–y 曲线一一对应 |
| 光电效应 `selective-3-ch4-2` | 爱因斯坦光电方程 | `E_k=hν−W₀`、`U_c=E_k/e`；`λ₀=hc/W₀`；光强只改变电流，不改变最大初动能与遏止电压 |

其余模型为 `planned`，不在目录树中展示（避免 46 条不可用条目干扰课堂）。

---

## 图表联动（数据驱动）

在 `models.json` 里声明即可，不需要写 UI 代码：

```json
{
  "id": "vy-t",
  "title": "竖直分速度 vy — t（两球重合）",
  "x": "t",
  "series": ["vyA", "vyB"],
  "yLabel": "vy (m/s)",
  "colors": ["#1e9e50", "#f07a24"],
  "window": 8
}
```

- `x` 与 `series` 必须是该模型 `observables` 里声明过的键，注册表启动时校验；
- `window`（秒）为滚动窗口，周期运动用它把波形压在可视范围内；
- `ChartSampler` 持有数据数组，Chart.js 的 `dataset.data` 直接引用同一数组，每帧只 push 不拷贝；同一时刻重复采样自动跳过，时间轴回退（重置）自动清空；
- 切换模型时 `ChartPanel.mount()` 先 `unmount()`，逐个 `chart.destroy()` 并重建 canvas；静态计数器 `ChartPanel.live / created / destroyed` 可用于断言无泄漏。

---

## 外部物理引擎

`src/core/CollisionWorld.js` 是唯一与 cannon-es 打交道的地方：

- `await import('cannon-es')` 动态加载，Vite 拆成独立 `physics-vendor` chunk，只有打开碰撞模型才下载；
- 引擎负责刚体积分与相交检测（`beginContact` 给出接触时刻），**冲量由解析解施加**——引擎原生冲量受求解器穿透修正影响，实测会把有效恢复系数从 0.6 抬到约 0.78，对教学不可接受；
- `dispose()` 逐个 `removeBody` 并解绑事件，切换模型不留残影。

---

## 新增一个模型

1. 建目录 `src/models/<topic>/<model-id>/`，`index.js` 里 `export default class XxxModel extends BaseModel`。
2. 纯物理公式写进同目录 `physics.js`（不要 import three）。
3. 在 `models.json` 登记 `id`、`module`、教材引用、参数、预设、观测、显示开关、`charts`，按需加 `camera`。
4. 场景对象加进 `this.root`，`init()` 末尾 `this.resources.track(this.root)` 接管 GPU 资源。
5. 用 `setViewOptions()` 响应开关，`getState()` 返回数值型观测（界面与图表自动消费）。
6. `node scripts/verify-models.mjs` 校验物理与生命周期。

接口细节见 `public/docs/model-protocol.md` 与 `public/docs/model-authoring.md`。

---

## 坐标与单位

- 单位一律 SI；界面角度用「度」，进入求解器前转弧度。
- 世界坐标 Y 轴竖直向上（与 Three.js 一致）。
- 重力加速度默认 9.8 m/s²，可在参数面板调整（1–20）。
- 单摆机械能按真实势能 `mgL(1−cosθ)` 显示，会留下 O(θ₀⁴) 的小角近似残差；`physics.js` 另提供 `smallAngleEnergy()`（二次势能），该式严格守恒，可用于课堂对比。

---

# 商业化部署指南

## 0. 产物特征（决定部署方式）

- **纯静态**：`pnpm build` 输出 `dist/`，只有 HTML/CSS/JS/字体图标，无 Node 服务端、无数据库、无环境变量。
- **零外部依赖**：Three.js / Chart.js / cannon-es / lil-gui 全部打包进 `dist/assets`，不请求任何 CDN，适合内网与校园网。
- **路由只用查询串**：`?model=xxx`。静态服务器无需配置 SPA fallback 即可正确响应深链接。
- **`base: './'`**：资源用相对路径，可部署在域名根目录，也可部署在 `/physics/` 这类子路径。
- **按需分包**：`three-vendor` 约 545 kB（gzip 139 kB）、`chart-vendor` 152 kB、`physics-vendor` 122 kB（仅碰撞模型加载）、`validation-vendor` 136 kB。

构建前建议跑一遍：

```sh
pnpm install --frozen-lockfile
pnpm verify                      # = node scripts/verify-models.mjs，676 项断言
pnpm covers                      # 重新提取六册教材封面（需本地自备教材 PDF，见下）
pnpm build
pnpm start                       # 本地确认 dist 正常（http://127.0.0.1:5000）
```

---

## 1. 部署到 Vercel（最快，适合对外演示）

### 方式 A：CLI

```sh
npm i -g vercel
vercel login

# 在项目根目录
vercel            # 预览环境，返回一个临时域名
vercel --prod     # 生产环境
```

首次执行会问几个问题，按下面回答即可：

| 提问 | 选择 |
| --- | --- |
| Set up and deploy? | `Y` |
| Which scope? | 选择你的账号/团队 |
| Link to existing project? | `N` |
| Project name? | 自定义，如 `physics-sandbox` |
| In which directory is your code located? | `./` |
| Want to modify these settings? | `N`（仓库里已有 `vercel.json`） |

### 方式 B：Git 集成

1. 把仓库推到 GitHub / GitLab；
2. Vercel 控制台 → **Add New → Project** → 选择仓库；
3. Framework 会自动识别为 Vite，Build Command `npm run build`，Output Directory `dist`，直接 Deploy。

### 仓库内已附 `vercel.json`

```json
{
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/index.html",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }]
    }
  ]
}
```

> 没有写 `rewrites`：本项目路由走查询串，静态托管天然支持。将来若改成 `/model/xxx` 这类路径路由，再加 `{ "source": "/(.*)", "destination": "/index.html" }`。

### 自定义域名

Vercel 项目 → **Settings → Domains** → 添加域名 → 按提示在 DNS 添加 `CNAME` 指向 `cname.vercel-dns.com`。HTTPS 证书自动签发。

---

## 2. 部署到腾讯云静态网站托管（国内访问更快）

推荐 **CloudBase 静态托管**（自带 CDN、HTTPS、自定义域名）。

```sh
# 1) 安装 CLI 并登录（会打开浏览器授权）
npm i -g @cloudbase/cli
tcb login

# 2) 初始化（若已有环境可跳过；envId 在控制台「环境」页复制）
tcb init

# 3) 构建
npm run build

# 4) 上传 dist 到静态托管根目录
tcb hosting deploy dist -e <你的envId>

# 也可以只传单个文件 / 指定云端目录
tcb hosting deploy dist -e <你的envId> -p /
```

控制台对应操作：**云开发控制台 → 环境 → 静态网站托管 → 文件管理 → 上传文件夹**，把 `dist` 里的内容传到根目录（不是 `dist` 文件夹本身）。

要拿到可分享的链接：

1. 静态托管页复制默认域名（形如 `xxx-xxx.tcloudbaseapp.com`）；
2. 需要自有域名时 → **设置 → 自定义域名** → 绑定已备案域名 → 开启 HTTPS（证书可申请免费证书或上传）。

> COS + CDN 也可行：`coscmd upload -r dist/ /`（需先 `coscmd config`），然后在 CDN 控制台把源站指向该存储桶、开启静态网站功能，默认首页 `index.html`。

---

## 3. 部署到自建 Nginx（校内服务器，最可控）

```sh
npm run build
rsync -avz --delete dist/ user@server:/var/www/physics-sandbox/
```

```nginx
server {
    listen 80;
    server_name physics.example.edu.cn;
    root /var/www/physics-sandbox;
    index index.html;

    # 带 hash 的静态资源长缓存
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;
}
```

HTTPS 用 `certbot --nginx -d physics.example.edu.cn` 一行签发即可。

---

## 4. 部署到 GitHub Pages / 对象存储子目录

`vite.config.js` 里 `base: './'` 已适配子路径，直接把 `dist` 内容推到 Pages 分支即可：

```sh
npm run build
npx gh-pages -d dist
```

若用 COS / OSS 的静态网站功能，把 `dist` 内容上传到根目录，默认首页设为 `index.html`，错误文档也设为 `index.html`。

---

## 5. 上线检查清单

- [ ] Node 版本 ≥ 20.19（Vite 7 要求）
- [ ] `node scripts/verify-models.mjs` 全绿
- [ ] `npm run build` 无报错；`dist/index.html` 里资源路径是 `./assets/...`
- [ ] 用真实浏览器打开部署地址，确认没有控制台报错
- [ ] 直接访问 `?model=selective-1-ch2-3` 能落到对应模型（分享链接可用）
- [ ] 打开一个含图表的模型，播放 3 秒确认曲线在增长
- [ ] 点「导出图片」能下载 PNG，且 3D 画面不是黑图
- [ ] 点「专注模式」能全屏、`Esc` 能退出
- [ ] 移动端/低分屏至少不塌（≥ 360px 宽可用，主要面向投影与桌面）
- [ ] 自定义域名已备案（国内服务器/国内 CDN 必须）

## 6. 缓存与版本

资源文件名带内容哈希，可放心长缓存；`index.html` 必须 `no-cache`（上面各方案均已配置）。发版后若用户仍看到旧版本，通常是 CDN 缓存了 `index.html`，在 CDN 控制台刷新该 URL 即可。


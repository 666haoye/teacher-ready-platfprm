# 物理沙盒 · Agent 调用手册（`window.PhysicsLab`）

> 本文件是**写给大模型看的工具说明书**，可以直接作为系统提示词（System Prompt）使用。
> 你通过执行 JavaScript 表达式来操作一个已经运行在浏览器里的 3D 物理演示沙盒：
> 载入模型、调参数、控制时间轴、读取物理量，并把结果讲给学生听。

---

## 0. 三十秒上手

```js
// 1) 看清有哪些模型、每个参数是什么（第一次必须先调用）
const models = PhysicsLab.getModels();

// 2) 载入一个模型，并同时给参数（参数名逐字照抄 getModels 返回的 key）
await PhysicsLab.loadModel('horizontal-projectile', { parameters: { height: 20, speedA: 10 } });

// 3) 让它动起来：要么快进到关键时刻，要么正常播放
PhysicsLab.advance(2.02);          // 快进 2.02 秒（模拟时间），立刻到达落地时刻
// 或 PhysicsLab.control('play');   // 正常播放，之后用 getCurrentState() 轮询

// 4) 读回物理量，用来讲解 / 校验
const s = PhysicsLab.getCurrentState();
console.log(s.observables.y, s.readout);
```

三条最重要的规则：

1. **先查后调**：参数名、模型 id、预设 id 都来自 `getModels()` 的返回值，**不要凭记忆拼写**。拼错会抛异常。
2. **改参数会重置时间**：`loadModel` 和 `setParams` 都会把模拟时间归零、清空曲线。所以顺序永远是"先设参数，再 advance/play"。
3. **没有自动播放**：除非你显式传 `autoPlay: true` 或调用 `control('play')`，否则场景是静止的。

---

## 1. 运行环境与约定

| 项目 | 约定 |
| --- | --- |
| 调用方式 | 页面里的 JavaScript 表达式。`await`、`try/catch`、`JSON.stringify` 都可用 |
| 全局对象 | `window.PhysicsLab`（页面加载完成后才存在，见 §2） |
| 单位制 | 全部国际单位制 SI：长度 m、质量 kg、时间 s、力 N、能量 J、速度 m/s、角度用「度」 |
| 角度 | 参数里的角度一律是**度**（例如 `angle: 30` 表示 30°），不是弧度 |
| 正方向 | 水平模型：+x 向右；竖直模型：+y 向上；一维碰撞：向右为正（可传负值表示向左） |
| 时间 | `simTime` 是**模拟时间**，不是你等待的真实时间；倍速只影响真实播放，不影响 `advance` |
| 数值精度 | `observables` 是原始浮点数；`readout[].display` 是右侧面板上显示的文字（四舍五入后） |
| 返回结构 | 所有方法返回**纯数据**（可 JSON 序列化），绝不返回 Three.js 对象 |

页面还没加载完时 `window.PhysicsLab` 是 `undefined`。宿主一般会先等这个事件：

```js
await new Promise((resolve) => {
  if (window.PhysicsLab) return resolve();
  window.addEventListener('physicslab:ready', resolve, { once: true });
});
```

---

## 2. 方法速查表

| 方法 | 同步/异步 | 作用 | 返回值 |
| --- | --- | --- | --- |
| `getModels(modelId?)` | 同步 | 模型清单 / 单个模型详情（含每个参数的说明） | 数组 或 单个对象 |
| `getModelSchema(modelId)` | 同步 | 该模型参数的 JSON Schema | JSON Schema 对象 |
| `loadModel(modelId, options?)` | **异步** | 载入模型并复位，可顺带设参数 | 状态快照 |
| `setParams(parameters, options?)` | 同步 | 改若干参数并复位（不换模型） | 状态快照 |
| `applyPreset(preset, options?)` | **异步** | 套用教学预设（跨模型会自动载入） | 状态快照 |
| `control(action, value?)` | 同步 | 播放 / 暂停 / 单步 / 复位 / 倍速 | `{ action, playing, speed, simTime }` |
| `advance(seconds)` | 同步 | 快进指定的**模拟秒数**（逐帧积分并采样曲线） | 状态快照 |
| `getCurrentState()` | 同步 | 读取当前状态快照 | 状态快照 |
| `setViewOptions(options)` | 同步 | 切换显示开关（只影响画面） | `{ viewOptions }` |
| `getToolCatalog()` | 同步 | 完整工具包（与 `/agent-tools.json` 同源） | 工具包对象 |

---

## 3. 状态快照（几乎所有方法都返回它）

```jsonc
{
  "modelId": "compulsory-2-ch6-6",   // 当前模型 id；没有载入模型时为 null
  "modelName": "汽车过拱形桥",
  "status": "running",               // created / ready / running / ended / idle
  "playing": false,                  // 时钟是否在走
  "speed": 1,                        // 倍速 0.25~2
  "simTime": 1.233,                  // 模拟时间（秒），保留 6 位小数
  "parameters": { "radius": 10, "speed": 12, "mass": 1200, "gravity": 9.8, "concave": false },
  "viewOptions": { "forceVectors": true, "velocityVector": true, "trail": true, "centerline": true },
  "observables": {                   // 原始数值，键与 getModels().observables 完全一致
    "t": 1.233, "speed": 12, "x": 4.2, "y": 5.1,
    "normal": 0, "ratio": 0, "kappa": 0.1, "critical": 9.899, "flight": 0.42
  },
  "readout": [                       // 与右侧"实时观测"面板逐行一致，可直接念给学生
    { "key": "t", "label": "时间", "value": 1.233, "display": "1.23 s", "unit": "s" }
  ],
  "charts": [                        // 曲线采样进度，points > 0 说明图表真的在画
    { "id": "ratio-t", "title": "支持力 N/mg — t（掉到 0 就是腾空）", "points": 78 }
  ]
}
```

**如何用它做判断**：讲课时优先看 `observables`（物理量），要核对"界面是否同步"就看 `readout` 与 `charts`。

---

## 4. 逐个方法详解

### 4.1 `getModels(modelId?)`

返回**可演示模型**的清单（`status: "planned"` 的模型不会出现在里面，因为它们还没有 3D 场景）。

```js
const all = PhysicsLab.getModels();                 // → 数组，22 个模型
const one = PhysicsLab.getModels('spring-oscillator'); // → 单个对象
```

每个模型对象的字段：

| 字段 | 说明 |
| --- | --- |
| `id` | 模型 id，`loadModel` 的唯一合法入参 |
| `name` / `summary` / `tags` | 中文名称、一句话场景说明、标签 |
| `book` | 教材位置，如「必修第二册 · 第 6 章 圆周运动」 |
| `parameters[]` | 参数数组：`key`、`label`、`type`、`unit`、`default`、`min`、`max`、`desc`（面向你的完整说明） |
| `presets[]` | 教学预设：`id`（形如 `模型id/预设id`）、`name`、`parameters` |
| `observables[]` | 观测量：`key`、`label`、`unit`（这些 key 就是 `snapshot.observables` 的键） |
| `charts[]` | 图表：`id`、`title`、横轴 `x`、曲线 `series` |
| `viewOptions[]` | 显示开关：`key`、`label` |
| `parameterSchema` | 该模型参数的完整 JSON Schema |

`type` 只有三种：`number`（数字，带 `min`/`max`/`step`）、`boolean`（`true`/`false`）、`enum`（只能取 `options` 里的值）。

### 4.2 `getModelSchema(modelId)`

返回该模型参数的独立 JSON Schema（`type: "object"`，`additionalProperties: false`，`required: []`）。

```js
const schema = PhysicsLab.getModelSchema('compulsory-2-ch6-6');
// schema.properties.speed → { type:'number', minimum:2, maximum:20, default:9, description:'...' }
```

用途：把它塞进你自己的工具定义里，或者在生成参数前做一次本地校验。

### 4.3 `loadModel(modelId, options?)` — 异步

载入模型到 3D 场景并**复位**：模拟时间归零、曲线清空、参数回到默认值。

```js
// 只载入
await PhysicsLab.loadModel('inclined-plane');

// 载入 + 直接给参数（推荐：一步到位）
await PhysicsLab.loadModel('inclined-plane', { parameters: { angle: 25, kineticFriction: 0.2 } });

// 载入并立即播放
await PhysicsLab.loadModel('spring-oscillator', { parameters: { stiffness: 20 }, autoPlay: true });
```

| 选项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `parameters` | object | 无 | 要覆盖的参数，未给出的用默认值 |
| `autoPlay` | boolean | `false` | 载入后是否立即播放 |

注意：

- **重复载入同一个模型 = 复位**（参数回默认、时间归零）。想保留参数只重置时间，请用 `control('reset')`。
- 载入会更新页面地址（`?model=...`），刷新后仍停在这个模型，但**参数不会保存**。
- 成功后请核对 `snapshot.modelId === modelId`；如果不等，说明载入没成功。

### 4.4 `setParams(parameters, options?)` — 同步

在不换模型的前提下改参数并复位。**只需传要改的键**，其余保持当前值。

```js
PhysicsLab.setParams({ speed: 12 });                       // 只改车速
PhysicsLab.setParams({ speed: 12, concave: true });        // 一次改多个
PhysicsLab.setParams({ speed: 12 }, { autoPlay: true });   // 改完直接播放
```

规则：

- 值必须是**数字 / 布尔**。写成字符串 `"12"` 会被宽容地解析成数字，但请直接传数字。
- 越界、类型错误、未知键都会**抛出异常**，异常信息里写明合法范围。请读取异常、修正后再调用，**不要原样重试**。
- 修改后会触发 `chartPanel.reset()`，曲线只剩 t=0 的起点（`charts[].points` 回到 1）。

### 4.5 `applyPreset(preset, options?)` — 异步

套用模型内置的教学预设。预设 id 形如 `模型id/预设id`，取自 `getModels().presets`。

```js
await PhysicsLab.applyPreset('compulsory-2-ch6-6/critical');  // 恰好临界 v=√(gR)
await PhysicsLab.applyPreset('selective-1-ch1-1/perfectly-inelastic');
```

- 预设属于**别的模型**时，会自动先 `loadModel` 那个模型（所以一次调用就能"切模型 + 设参数"）。
- 预设只包含它关心的少数参数，其余保持当前值（等价于 `setParams(preset.parameters)`）。

### 4.6 `control(action, value?)` — 同步

| action | 说明 |
| --- | --- |
| `'play'` | 开始 / 继续播放（按真实帧率推进，`simTime` 会随真实时间增长） |
| `'pause'` | 暂停，停在当前时刻 |
| `'toggle'` | 播放 / 暂停切换 |
| `'step'` | 单步前进 1/120 s（0.0083 s），用于逐帧观察 |
| `'reset'` | 回到 0 时刻，**参数不变**，曲线清空 |
| `'speed'` | 设置倍速，`value` 取 0.25~2（例如 `control('speed', 1.5)`） |

```js
PhysicsLab.control('play');
// ……过一会儿（真实时间）……
PhysicsLab.control('pause');
PhysicsLab.getCurrentState().simTime;   // 已经推进的模拟时间
```

模型播放到结束（例如小球落地、火箭落回发射台）会**自动暂停**，并在快照里体现 `status: "ended"`。要继续演示请先 `control('reset')`。

### 4.7 `advance(seconds)` — 同步（推荐用于"跳到关键时刻"）

把模拟时间**精确**推进 N 个模拟秒：逐 1/120 s 积分，并按 30 Hz 采样曲线，结果与真实播放完全一致。

```js
PhysicsLab.advance(2.02);   // 平抛 20 m 落地：√(2h/g) = 2.02 s
```

- 不受真实帧率、倍速、页面是否可见影响 —— 这是 Agent 最可靠的时间控制方式。
- 单次上限 60 s（超过按 60 s 处理）。
- **模型结束时提前停止**：返回的 `simTime` 是实际到达的时刻。例如 `advance(5)` 让平抛模型落地，`simTime` 会是 2.02 而不是 5。
- 模型已经结束时再 `advance` 不会推进；要重播请 `control('reset')` 或 `setParams(...)`。

### 4.8 `getCurrentState()`

返回状态快照（结构见 §3）。没有载入模型时返回 `modelId: null` 并附带 `hint`，**不会抛异常**，所以可以放心在任何时刻调用。

### 4.9 `setViewOptions(options)`

切换显示开关，只影响画面，不影响物理结果。键取自 `getModels().viewOptions`。

```js
PhysicsLab.setViewOptions({ trail: false });            // 关掉轨迹
PhysicsLab.setViewOptions({ forceVectors: true, strobe: true });
```

未知的键会抛异常，并在异常信息里列出该模型可用的开关。

### 4.10 `getToolCatalog()`

返回与构建产物 `/agent-tools.json` 完全同源的工具包（`tools` 通用工具 + `modelTools` 每个模型一个快捷工具 + `models` 说明卡片）。宿主要动态注册工具时用它，不要在本地再维护一份。

---

## 5. 错误处理

所有错误都是 `Error` 实例，带 `name: 'PhysicsLabError'` 和 `code`：

| `code` | 触发场景 | 你该怎么改 |
| --- | --- | --- |
| `INVALID_ARGUMENT` | 参数类型/取值不合法、action 不认识 | 按异常信息里的提示改调用形式 |
| `INVALID_PARAMETERS` | 物理参数越界、类型错、未知键 | 按异常信息里的「合法范围」修正数值 |
| `UNKNOWN_MODEL` | `modelId` 不存在 | 从 `getModels()` 里挑一个 id（异常信息也给了候选） |
| `MODEL_NOT_READY` | 模型还没开发完（`planned`/`developing`） | 换成可演示的模型 |
| `NO_ACTIVE_MODEL` | 还没载入模型就改参数 | 先 `loadModel(modelId)` |
| `UNKNOWN_PRESET` | 预设 id 不存在 | 用 `getModels()` 里的 `presets[].id` |
| `LOAD_FAILED` | 模型模块没能就绪 | 重新 `loadModel`，或换模型 |

标准写法：

```js
try {
  PhysicsLab.setParams({ speed: 30 });
} catch (error) {
  console.error(error.code, error.message);
  // → INVALID_PARAMETERS 参数不合法：车速 v 不能大于 20 m/s。修正参考 → speed（车速 v）= 数字，2~20 m/s，默认 9。
}
```

**遇到 `INVALID_PARAMETERS` 时不要再猜**：异常信息第三段已经写出了该参数的名称、类型、范围和默认值。

---

## 6. 模型速查表

<!-- MODELS:BEGIN -->

| modelId | 名称 | 教材章节 | 参数（默认值） | 预设 |
| --- | --- | --- | --- | --- |
| `compulsory-1-ch1-1` | 质点与参考系 | 必修第一册 · 第 1 章 运动的描述 | frameSpeed=8 m/s、objectSpeed=12 m/s、objectAccel=0 m/s²、duration=8 s | 3 |
| `compulsory-1-ch1-2` | 打点计时器测速与测加速度 | 必修第一册 · 第 1 章 运动的描述 | frequency=50 Hz、acceleration=2 m/s²、initialSpeed=0.5 m/s、dotCount=30 1 | 3 |
| `compulsory-1-ch1-3` | 频闪照片与匀变速判据 | 必修第一册 · 第 1 章 运动的描述 | strobeInterval=0.1 s、acceleration=2 m/s²、initialSpeed=1 m/s、frameCount=30 1 | 3 |
| `compulsory-1-ch2-1` | 小车在重物牵引下的匀加速 | 必修第一册 · 第 2 章 匀变速直线运动的研究 | cartMass=1 kg、hangingMass=0.2 kg、friction=0 1、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch2-2` | 自由落体 / 牛顿管 | 必修第一册 · 第 2 章 匀变速直线运动的研究 | air=false、featherTerminal=1.2 m/s、height=1.8 m、gravity=9.8 m/s²、strobeInterval=0.08 s | 3 |
| `compulsory-1-ch2-3` | 伽利略斜面实验与 x∝t² | 必修第一册 · 第 2 章 匀变速直线运动的研究 | angle=15 °、distanceMarks=4 m、gravity=9.8 m/s²、friction=0 1 | 3 |
| `compulsory-1-ch3-1` | 弹簧弹力与形变量（胡克定律） | 必修第一册 · 第 3 章 相互作用——力 | stiffness=25 N/m、amplitude=0.3 m、mass=1 kg、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch3-2` | 摩擦力（静摩擦→滑动摩擦） | 必修第一册 · 第 3 章 相互作用——力 | mass=4 kg、staticFriction=0.5、kineticFriction=0.35、pullRate=6 N/s、pullMax=40 N、boardLength=3 m、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch3-3` | 力的合成与分解（提水桶 / 吊灯） | 必修第一册 · 第 3 章 相互作用——力 | force=50 N、angle=90 °、mass=5 kg、gravity=9.8 m/s² | 3 |
| `inclined-plane` | 斜面受力与滑动 | 必修第一册 · 第 3 章 相互作用——力 | mass=2 kg、angle=30 °、staticFriction=0.4、kineticFriction=0.3、gravity=9.8 m/s²、strobeInterval=0.15 s | 1 |
| `compulsory-1-ch3-5` | 共点力的平衡与拉密定理 | 必修第一册 · 第 3 章 相互作用——力 | weight=40 N、angleA=30 °、angleB=50 °、rotation=0 °、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch3-6` | 作用力与反作用力（牛顿第三定律） | 必修第一册 · 第 3 章 相互作用——力 | force=30 N、massA=2 kg、massB=4 kg、friction=0.1 1、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch4-1` | 伽利略理想斜面实验与惯性 | 必修第一册 · 第 4 章 运动和力的关系 | height=3 m、angle1=30 °、angle2=30 °、friction=0 1、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch4-2` | 探究加速度与力、质量的关系 | 必修第一册 · 第 4 章 运动和力的关系 | force=10 N、mass=2 kg、friction=0.1 1、gravity=9.8 m/s²、mode=0 0/1 | 3 |
| `compulsory-1-ch4-3` | 冰壶在冰面滑行与刹车距离 | 必修第一册 · 第 4 章 运动和力的关系 | speed=8 m/s、friction=0.03 1、mass=20 kg、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch4-4` | 滑雪者沿山坡下滑与终端速度 | 必修第一册 · 第 4 章 运动和力的关系 | angle=25 °、friction=0.1 1、mass=60 kg、drag=0.05 kg/m、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch4-5` | 电梯中的超重与失重 | 必修第一册 · 第 4 章 运动和力的关系 | mass=60 kg、accel=1.5 m/s²、motion=up、travelHeight=8 m、gravity=9.8 m/s² | 3 |
| `compulsory-1-ch4-6` | 蹦极、火箭发射与完全失重 | 必修第一册 · 第 4 章 运动和力的关系 | mass=60 kg、ropeLength=20 m、stiffness=100 N/m、gravity=9.8 m/s²、height=50 m | 3 |
| `block-on-board` | 滑块—木板模型 | 必修第一册 · 第 4 章 运动和力的关系 | massBlock=1 kg、massBoard=2 kg、initialSpeed=4 m/s、friction=0.3、groundFriction=0.05、gravity=9.8 m/s² | 4 |
| `compulsory-1-ch4-7` | 水平传送带 | 必修第一册 · 第 4 章 运动和力的关系 | mass=2 kg、beltSpeed=3 m/s、initialSpeed=0 m/s、friction=0.2、gravity=9.8 m/s² | 4 |
| `compulsory-2-ch5-1` | 曲线运动的速度方向 | 必修第二册 · 第 5 章 抛体运动 | radius=3 m、speed=6 m/s、tangentialAccel=0 m/s²、startAngle=0 ° | 3 |
| `compulsory-2-ch5-2` | 蜡块在玻璃管中的运动合成 | 必修第二册 · 第 5 章 抛体运动 | tubeSpeed=1 m/s、riseSpeed=0.8 m/s、tubeLength=4 m、tubeHeight=2 m | 3 |
| `horizontal-projectile` | 平抛运动 | 必修第二册 · 第 5 章 抛体运动 | height=10 m、speedA=5 m/s、speedB=0 m/s、gravity=9.8 m/s²、strobeInterval=0.1 s | 2 |
| `compulsory-2-ch5-4` | 斜抛运动 | 必修第二册 · 第 5 章 抛体运动 | v0=20 m/s、angle=45 °、height=0 m、gravity=9.8 m/s²、strobeInterval=0.1 s | 3 |
| `compulsory-2-ch5-5` | 跳水运动员的斜抛轨迹 | 必修第二册 · 第 5 章 抛体运动 | initialSpeed=6 m/s、launchAngle=45 °、platformHeight=10 m、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-1` | 皮带与齿轮传动的角速度关系 | 必修第二册 · 第 6 章 圆周运动 | radiusA=0.3 m、radiusB=0.6 m、omegaA=6 rad/s、mode=0 0/1 | 3 |
| `compulsory-2-ch6-2` | 绳拴沙袋在竖直面内转动 | 必修第二册 · 第 6 章 圆周运动 | length=1.2 m、mass=0.5 kg、angularSpeed=4 rad/s、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-3` | 圆锥摆 | 必修第二册 · 第 6 章 圆周运动 | length=1.2 m、angle=40 °、mass=0.2 kg、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-4` | 飞椅转盘的绳角与张力 | 必修第二册 · 第 6 章 圆周运动 | pivotRadius=1 m、ropeLength=2 m、angularSpeed=2 rad/s、mass=60 kg、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-5` | 火车转弯（内外轨高度差） | 必修第二册 · 第 6 章 圆周运动 | speed=30 m/s、radius=200 m、banking=10 °、mass=40000 kg、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-6` | 汽车过拱形桥 | 必修第二册 · 第 6 章 圆周运动 | radius=10 m、speed=9 m/s、mass=1200 kg、gravity=9.8 m/s²、concave=false | 4 |
| `compulsory-2-ch6-8` | 离心运动与静摩擦临界 | 必修第二册 · 第 6 章 圆周运动 | radius=0.8 m、angularSpeed=6 rad/s、friction=0.3 1、mass=1 kg、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-9` | 汽车水平路面转弯与侧滑 | 必修第二册 · 第 6 章 圆周运动 | speed=15 m/s、radius=50 m、friction=0.6 1、mass=1200 kg、gravity=9.8 m/s² | 3 |
| `compulsory-2-ch6-10` | 航天器中的完全失重 | 必修第二册 · 第 6 章 圆周运动 | altitude=400000 m、earthRadius=6370000 m、surfaceGravity=9.8 m/s²、mass=1000 kg | 3 |
| `compulsory-2-ch7-1` | 开普勒行星运动三定律 | 必修第二册 · 第 7 章 万有引力与宇宙航行 | semiMajor=1 AU、eccentricity=0.55、mass=1 太阳质量 | 4 |
| `compulsory-2-ch7-2` | 月地检验与平方反比律 | 必修第二册 · 第 7 章 万有引力与宇宙航行 | distanceRatio=60 1、surfaceGravity=9.8 m/s²、moonPeriodDays=27.3 d、earthRadius=6370000 m | 3 |
| `compulsory-2-ch7-3` | 牛顿大炮与宇宙速度 | 必修第二册 · 第 7 章 万有引力与宇宙航行 | launchSpeed=7.9 km/s、earthRadius=6370000 m、surfaceGravity=9.8 m/s²、mountainHeight=100000 m、mass=100 kg | 3 |
| `compulsory-2-ch7-4` | 人造卫星与同步卫星 | 必修第二册 · 第 7 章 万有引力与宇宙航行 | periodHours=24 h、earthRadius=6370000 m、surfaceGravity=9.8 m/s²、mass=2000 kg | 3 |
| `compulsory-2-ch7-5` | 椭圆轨道上的速率变化 | 必修第二册 · 第 7 章 万有引力与宇宙航行 | semiMajor=10 10⁶ m、eccentricity=0.5 1、gravitationalParameter=3.986 10¹⁴ m³/s²、mass=1000 kg | 3 |
| `compulsory-2-ch8-1` | 推箱子做功与机械效率 | 必修第二册 · 第 8 章 机械能守恒定律 | force=80 N、angle=30 °、friction=0.2 1、mass=10 kg | 3 |
| `compulsory-2-ch8-2` | 汽车爬坡与额定功率 | 必修第二册 · 第 8 章 机械能守恒定律 | power=60000 W、slopeAngle=10 °、mass=1500 kg、friction=0.05 1 | 3 |
| `compulsory-2-ch8-3` | 重力做功与路径无关 | 必修第二册 · 第 8 章 机械能守恒定律 | height=5 m、pathLength=12 m、friction=0.1 1、mass=2 kg | 3 |
| `compulsory-2-ch8-4` | 子弹射穿木板与能量损失 | 必修第二册 · 第 8 章 机械能守恒定律 | bulletMass=0.02 kg、blockMass=1 kg、speed=400 m/s、resistance=2000 N、thickness=0.1 m | 3 |
| `compulsory-2-ch8-5` | 任意形状轨道上的机械能守恒 | 必修第二册 · 第 8 章 机械能守恒定律 | height=4 m、friction=0 1、shape=0 0/1/2、mass=2 kg | 3 |
| `compulsory-2-ch8-6` | 气垫导轨验证机械能守恒 | 必修第二册 · 第 8 章 机械能守恒定律 | angle=12 °、mass=0.5 kg、start=2.2 m、gravity=9.8 m/s² | 4 |
| `compulsory-2-ch8-7` | 自由落体验证机械能守恒 | 必修第二册 · 第 8 章 机械能守恒定律 | height=20 m、mass=2 kg、gravity=9.8 m/s²、drag=0 1/s | 3 |
| `selective-1-ch1-1` | 两球对心碰撞 | 选择性必修第一册 · 第 1 章 动量守恒定律 | massA=1 kg、massB=1 kg、speedA=4 m/s、speedB=0 m/s、restitution=1 | 4 |
| `selective-1-ch1-2` | 台球的二维斜碰 | 选择性必修第一册 · 第 1 章 动量守恒定律 | speed=4 m/s、impactParam=0.5 1、restitution=1 1、ballRadius=0.05 m | 3 |
| `selective-1-ch1-3` | 弹性碰撞与非弹性碰撞 | 选择性必修第一册 · 第 1 章 动量守恒定律 | massA=2 kg、massB=1 kg、speedA=4 m/s、speedB=0 m/s、restitution=1、trackLength=8 m | 4 |
| `selective-1-ch1-4` | 火箭炸裂与质心运动 | 选择性必修第一册 · 第 1 章 动量守恒定律 | totalMass=100 kg、massRatio=0.4 1、initialSpeed=50 m/s、explosionEnergy=20000 J | 3 |
| `selective-1-ch1-5` | 反冲现象（火箭） | 选择性必修第一册 · 第 1 章 动量守恒定律 | totalMass=0.3 kg、fuelMass=0.1 kg、exhaustSpeed=40 m/s、burnRate=0.1 kg/s、gravity=9.8 m/s² | 3 |
| `selective-1-ch1-6` | 验证动量守恒实验 | 选择性必修第一册 · 第 1 章 动量守恒定律 | massA=1 kg、massB=2 kg、speedA=4 m/s、speedB=0 m/s、restitution=1 1 | 3 |
| `spring-oscillator` | 水平弹簧振子 | 选择性必修第一册 · 第 2 章 机械振动 | mass=1 kg、stiffness=10 N/m、initialDisplacement=1 m、initialVelocity=0 m/s、strobeInterval=0.1 s | 3 |
| `selective-1-ch2-2` | 竖直弹簧振子 | 选择性必修第一册 · 第 2 章 机械振动 | stiffness=50 N/m、mass=1 kg、amplitude=0.2 m、gravity=9.8 m/s² | 3 |
| `selective-1-ch2-3` | 单摆 | 选择性必修第一册 · 第 2 章 机械振动 | length=1 m、gravity=9.8 m/s²、initialAngle=12 °、mass=0.2 kg、strobeInterval=0.1 s | 4 |
| `selective-1-ch2-4` | 沙摆与墨汁摆动图样 | 选择性必修第一册 · 第 2 章 机械振动 | length=1 m、amplitude=0.2 m、paperSpeed=0.5 m/s、gravity=9.8 m/s² | 3 |
| `selective-1-ch2-5` | 用单摆测重力加速度 | 选择性必修第一册 · 第 2 章 机械振动 | length=1 m、cycles=20 1、timingError=0.2 s、gravity=9.8 m/s² | 3 |
| `selective-1-ch2-6` | 阻尼振动 | 选择性必修第一册 · 第 2 章 机械振动 | mass=1 kg、springConstant=20 N/m、damping=0.4 N·s/m、initialAmplitude=0.6 m | 3 |
| `selective-1-ch2-7` | 受迫振动与稳态振幅 | 选择性必修第一册 · 第 2 章 机械振动 | driveFrequency=2 Hz、damping=0.5 1/s、driveAmplitude=1 N/kg、mass=1 kg、stiffness=40 N/m | 3 |
| `selective-1-ch2-8` | 共振 | 选择性必修第一册 · 第 2 章 机械振动 | driverLength=0.6 m、detune=0 %、damping=0.12 1/s、driveAmplitude=0.02 m、gravity=9.8 m/s² | 3 |
| `selective-1-ch2-9` | 共振的应用与防止 | 选择性必修第一册 · 第 2 章 机械振动 | naturalFrequency=5 Hz、damping=0.2 1/s、driveFrequency=5 Hz、driveAmplitude=1 N/kg | 3 |
| `selective-1-ch3-1` | 绳波的形成与传播 | 选择性必修第一册 · 第 3 章 机械波 | tension=0.5 N、linearDensity=0.125 kg/m、frequency=1 Hz、amplitude=0.12 m、stringLength=4 m | 3 |
| `selective-1-ch3-2` | 水波与水面纸屑 | 选择性必修第一册 · 第 3 章 机械波 | amplitude=0.3 m、wavelength=2 m、frequency=1 Hz、probeX=2 m | 3 |
| `selective-1-ch3-3` | 波的衍射与缝宽条件 | 选择性必修第一册 · 第 3 章 机械波 | slitWidth=1 m、wavelength=1 m、screenDistance=5 m、angle=0 ° | 3 |
| `selective-1-ch3-4` | 波的干涉与加强减弱条件 | 选择性必修第一册 · 第 3 章 机械波 | wavelength=1 m、sourceSeparation=2 m、probeX=1 m、screenDistance=5 m | 3 |
| `selective-1-ch3-5` | 多普勒效应 | 选择性必修第一册 · 第 3 章 机械波 | sourceSpeed=2 m/s、waveSpeed=4 m/s、emitFrequency=2 Hz | 3 |
| `compulsory-3-ch9-2` | 库仑定律与电场叠加 | 必修第三册 · 第 9 章 静电场及其应用 | q1=1.5 μC、q2=1.5 μC、mode=like、separation=0.5 m、mass=200 g | 3 |
| `compulsory-3-ch10-5` | 带电粒子在平行板间的偏转 | 必修第三册 · 第 10 章 静电场中的能量 | particle=electron、voltage=60 V、gap=20 mm、length=50 mm、v0=10 ×10⁶ m/s | 3 |
| `compulsory-3-ch12-2` | 闭合电路的欧姆定律 | 必修第三册 · 第 12 章 电能　能量守恒定律 | emf=12 V、internalResistance=1 Ω、maxResistance=20 Ω | 3 |
| `selective-2-ch1-3` | 带电粒子在匀强磁场中的运动 | 选择性必修第二册 · 第 1 章 安培力与洛伦兹力 | particle=proton、speed=1 ×10⁶ m/s、field=0.5 T、direction=0 ° | 3 |
| `selective-2-ch2-1` | 导体棒切割磁感线（楞次定律） | 选择性必修第二册 · 第 2 章 电磁感应 | field=0.8 T、length=0.5 m、resistance=1.2 Ω、mass=0.2 kg、initialSpeed=2 m/s、appliedForce=0 N | 3 |
| `selective-2-ch3-1` | 交变电流的产生 | 选择性必修第二册 · 第 3 章 交变电流 | turns=100 匝、field=0.5 T、area=0.02 m²、frequency=0.5 Hz、resistance=10 Ω | 3 |
| `selective-3-ch2-2` | 气体实验定律 | 选择性必修第三册 · 第 2 章 气体、固体和液体 | process=isothermal、amount=0.05 mol、startTemperature=300 K、startVolume=10 L、ratio=2 倍 | 3 |
| `selective-3-ch1-1` | 分子热运动与气体压强 | 选择性必修第三册 · 第 1 章 分子动理论 | temperature=300 K、particleCount=150 个、volume=10 L、molarMass=28 g/mol | 3 |
| `selective-3-ch3-2` | 热力学第一定律 | 选择性必修第三册 · 第 3 章 热力学定律 | amount=0.1 mol、startTemperature=300 K、startVolume=5 L、heat=150 J、work=80 J | 4 |
| `selective-1-ch4-1` | 光的折射与全反射 | 选择性必修第一册 · 第 4 章 光 | index1=1.5、index2=1 | 4 |
| `selective-1-ch4-3` | 双缝干涉 | 选择性必修第一册 · 第 4 章 光 | wavelength=550 nm、slitSeparation=0.2 mm、screenDistance=1 m、screenWidth=40 mm | 4 |
| `selective-3-ch4-2` | 光电效应 | 选择性必修第三册 · 第 4 章 原子结构和波粒二象性 | workFunction=2.29 eV、relativeIntensity=5 | 4 |
| `incline-projectile` | 斜面平抛与类平抛几何 | 必修第二册 · 第 5 章 抛体运动 | speed=8 m/s、angle=30 °、acceleration=9.8 m/s²、strobeInterval=0.1 s | 3 |
| `bounded-magnetic-field` | 有界磁场与磁聚焦 | 选择性必修第二册 · 第 1 章 安培力与洛伦兹力 | field=0.5 T、speed=3 10⁶ m/s、sizeRatio=1.5 R/r、incidence=0 r、shape=circle、charge=proton、beamCount=3 个 | 3 |
| `twin-rod-rails` | 双杆导轨与含容电路 | 选择性必修第二册 · 第 2 章 电磁感应 | field=0.5 T、length=1 m、resistance=2 Ω、capacitance=0.5 F、mass=1 kg、speedA=6 m/s、speedB=0 m/s、circuit=resistor、force=0 N | 3 |
| `transformer-transmission` | 理想变压器与远距离输电 | 选择性必修第二册 · 第 3 章 交变电流 | sourceVoltage=220 V、turnsRatio=10 倍、power=10000 W、lineResistance=10 Ω、frequency=50 Hz | 3 |
| `inclined-conveyor-belt` | 倾斜传送带与 μ–tanθ 判据 | 必修第一册 · 第 4 章 运动和力的关系 | angle=20 °、beltSpeed=3 m/s、initialSpeed=0 m/s、friction=0.5、mass=1 kg、gravity=9.8 m/s² | 3 |
| `connected-bodies` | 连接体与关联速度 | 必修第一册 · 第 4 章 运动和力的关系 | force=12 N、massA=2 kg、massB=3 kg、angle=30 °、ropeSpeed=2 m/s、friction=0 | 3 |
| `binary-star-lagrange` | 双星系统与拉格朗日点 | 必修第二册 · 第 7 章 万有引力与宇宙航行 | massA=2、massB=1、separation=6、gravity=1、strobeInterval=0.2 s | 3 |
| `vertical-circular-motion` | 竖直圆周运动的临界条件 | 必修第二册 · 第 6 章 圆周运动 | initialSpeed=9 m/s、radius=1.5 m、mass=1 kg、gravity=9.8 m/s²、constraint=string、strobeInterval=0.1 s | 3 |
| `chase-and-meet` | 追及相遇与 v–t 图像 | 必修第一册 · 第 2 章 匀变速直线运动的研究 | initialGap=20 m、speedA=6 m/s、speedB=12 m/s、accelB=-2 m/s²、strobeInterval=0.2 s | 3 |
| `fluid-impact` | 变质量流体冲击与称米机 | 选择性必修第一册 · 第 1 章 动量守恒定律 | density=1000 kg/m³、area=0.002 m²、speed=8 m/s、fallHeight=2 m、gravity=9.8 m/s²、mode=wall | 3 |
| `gas-column-piston` | 理想气体三类计算（液柱 / 活塞 / 充气） | 选择性必修第三册 · 第 2 章 气体、固体和液体 | mode=piston、temperature=300 K、amount=0.5 mol、pistonMass=2 kg、pistonArea=0.01 m²、liquidHeight=0.2 m、atmPressure=101 kPa | 3 |
| `equivalent-gravity-oscilloscope` | 等效重力场与示波器 / 交变电场 | 必修第三册 · 第 10 章 静电场中的能量 | voltage=100 V、plateLength=0.05 m、gap=0.04 m、speed=10 10⁶ m/s、particle=electron、waveform=dc、frequency=50 Hz | 3 |
| `three-charge-equilibrium` | 三点电荷平衡与等势面 | 必修第三册 · 第 9 章 静电场及其应用 | chargeA=4 μC、chargeB=1 μC、chargeC=4 μC、separation=1 m、ratio=0.5 1、mode=balance | 3 |
| `fiber-total-reflection` | 光纤中的多次全反射 | 选择性必修第一册 · 第 4 章 光 | coreIndex=1.5 1、cladIndex=1.4 1、incidence=10 °、bendRadius=4 1、rayCount=3 条、mode=straight | 3 |
| `modern-physics-six` | 近代物理六项（能级 / 光电 / 衰变 / 核反应 / 波粒 / 质能） | 选择性必修第三册 · 第 4 章 原子结构和波粒二象性 | topic=energy-level、wavelength=500 nm、workFunction=2.3 eV、transitionLevel=3 n、halfLife=2 s、nucleiCount=200 个 | 3 |

<!-- MODELS:END -->

---

## 7. 常见教学任务配方（照抄即可）

### 配方 A：平抛与自由落体"同时落地"

```js
await PhysicsLab.loadModel('horizontal-projectile', {
  parameters: { height: 20, speedA: 10, speedB: 0 },   // 乙球水平初速 0 = 自由落体
});
PhysicsLab.advance(2.05);                               // √(2×20/9.8) ≈ 2.02 s 后落地
const s = PhysicsLab.getCurrentState();
// 讲解要点：s.observables.y ≈ 0（两球同时着地）；xA ≠ 0 而 xB = 0（水平位移只由初速决定）
// 再验证"射程 ∝ 初速"：setParams({ speedA: 20 }) → advance 同样时间后 xA 翻倍
```

### 配方 B：汽车过拱形桥的临界速度与腾空

```js
const s0 = await PhysicsLab.loadModel('compulsory-2-ch6-6', { parameters: { radius: 10, speed: 9 } });
s0.observables.critical;        // ≈ 9.899 = √(gR)：先把这个数讲给学生
PhysicsLab.advance(2.5);        // 车压着桥面走完全程
PhysicsLab.getCurrentState().observables.ratio;   // > 0，且桥顶最小

PhysicsLab.setParams({ speed: 12 });    // 超过临界速度
PhysicsLab.advance(2.5);
PhysicsLab.getCurrentState().observables.flight;  // > 0 → 已经腾空、做斜抛

PhysicsLab.setParams({ concave: true }); // 换成凹形桥：N = mg + mv²/R 永远 > mg，永不起飞
```

### 配方 C：完全非弹性碰撞——动量守恒、动能损失

```js
await PhysicsLab.loadModel('selective-1-ch1-1', {
  parameters: { massA: 2, massB: 1, speedA: 6, speedB: 0, restitution: 0 },
});
PhysicsLab.advance(1.5);
const s = PhysicsLab.getCurrentState();
// 预期：v1 === v2（碰后共速 = 4 m/s）、pTotal 始终 = 12 kg·m/s、kineticLoss 最大
// 对照：setParams({ restitution: 1 }) → 弹性碰撞，动能不损失
```

### 配方 D：圆锥摆——摆角越大，转得越快

```js
await PhysicsLab.loadModel('compulsory-2-ch6-3', { parameters: { length: 1.2, angle: 30 } });
const slow = PhysicsLab.getCurrentState().observables.period;
PhysicsLab.setParams({ angle: 60 });
const fast = PhysicsLab.getCurrentState().observables.period;
// 预期：fast < slow；同时 tension 变大（T绳 = mg/cosθ）
```

### 配方 E：开普勒第二定律——面积速度恒定

```js
await PhysicsLab.loadModel('compulsory-2-ch7-1', { parameters: { semiMajor: 1, eccentricity: 0.6, mass: 1 } });
PhysicsLab.advance(1);
const a1 = PhysicsLab.getCurrentState().observables.areal;
PhysicsLab.advance(1);
const a2 = PhysicsLab.getCurrentState().observables.areal;
// 预期：a1 === a2（近日点附近转过更大角度、远日点附近更慢）
// 第三定律对照：setParams({ semiMajor: 1.3 }) → period 变长；setParams({ mass: 2 }) → period 变短
```

### 配方 F：单摆的等时性

```js
await PhysicsLab.loadModel('selective-1-ch2-3', { parameters: { length: 1, mass: 0.2, initialAngle: 5 } });
const p0 = PhysicsLab.getCurrentState().observables.period;
PhysicsLab.setParams({ mass: 1 });     // 只改质量 → 周期不变（等时性与质量无关）
PhysicsLab.setParams({ length: 4 });   // 摆长 4 倍 → 周期约 2 倍（T ∝ √L）
```

### 配方 G：传送带上的划痕与摩擦生热

```js
await PhysicsLab.loadModel('compulsory-1-ch4-7', {
  parameters: { beltSpeed: 4, initialSpeed: 0, friction: 0.2, mass: 2 },
});
PhysicsLab.advance(3);   // 足够长，让物块追上带速
const s = PhysicsLab.getCurrentState();
// 预期：v 最终 = 4（与带同速，摩擦力归零）；slip > 0 是划痕长度；heat > 0 是摩擦生热
// 讲解：改变 initialSpeed 让物块初速大于带速，摩擦力方向反过来，划痕出现在另一侧
```

### 配方 H：火箭反冲——喷气速度决定高度

```js
await PhysicsLab.loadModel('selective-1-ch1-5', {
  parameters: { totalMass: 0.3, fuelMass: 0.1, exhaustSpeed: 40, burnRate: 0.1 },
});
PhysicsLab.advance(2);
const s = PhysicsLab.getCurrentState();
// 预期：thrust = u·μ = 4 N，weight = m₀g ≈ 2.94 N，净加速度向上 → altitude 增长
// 对照：setParams({ exhaustSpeed: 18 }) → u·μ < m₀g，推重比不足，火箭压在发射台上不动
```

---

## 8. 参数怎么给才不会错

1. **只给要改的键**。`setParams({ speed: 12 })` 比把 5 个参数全写一遍更安全（其余保持当前值）。
2. **数值就是数值**，不要写单位：写 `{ height: 20 }`，不要写 `{ height: "20 m" }`。
3. **角度用度**：`{ angle: 30 }` 是 30°，不是 0.52。
4. **布尔用 true/false**：`{ concave: true }`，不要写 `"凹形"`。
5. **先看 `min`/`max`**：`getModels()` 里每个数值参数都写了范围，越界一定抛异常。
6. **两个参数互相牵扯时注意顺序**：斜面模型要求 `kineticFriction ≤ staticFriction`，一次调用里同时给出即可（不要先只改一个导致校验失败）。

---

## 9. 调用后自检清单

每次关键调用后，用 `getCurrentState()` 核对这几项，再向学生讲结论：

- [ ] `snapshot.modelId` 等于你想要的模型 id？
- [ ] `snapshot.parameters.xxx` 等于你刚设的值？（不是你设的值 → 说明被校验拦下或拼错了键）
- [ ] `snapshot.simTime` 是否符合预期？（改参数后应为 0；`advance` 后应等于推进量，或等于模型结束时刻）
- [ ] `snapshot.observables` 里的关键物理量是否符合物理定律？（能量守恒、动量守恒、周期公式……）
- [ ] `snapshot.charts[].points > 0`？（曲线在采样，说明界面同步了）

---

## 10. 不要做的事

| 不要 | 原因 | 正确做法 |
| --- | --- | --- |
| 载入模型后立刻读"运动结果" | 时间还是 0，一切都在初始状态 | 先 `advance(...)` 或 `control('play')` |
| 用 `setTimeout` 等真实时间代替 `advance` | 真实帧率不稳定，模拟时间推不准 | 用 `advance(秒)` |
| 反复 `play` 后轮询 | 慢、且受帧率影响 | 先 `advance` 到关键时刻，再 `play` 讲动画 |
| 改参数后假设动画继续 | 改参数会复位并暂停 | 需要动画就再 `control('play')` |
| 凭记忆写参数名 / 模型 id | 拼错直接抛异常 | 先用 `getModels()` 查 |
| 传 `"12"`、`"true"` 这类字符串 | 虽然会被宽容解析，但容易掩盖错误 | 传数字 / 布尔 |
| 使用 `status: "planned"` 的模型 | 它们还没有 3D 场景 | 只用 `getModels()` 返回的模型 |
| 一次 `advance` 很长（>60 s） | 会被截断到 60 s | 分段 advance，或在模型结束时读取结果 |

---

## 11. 给宿主的对接说明（不是给模型看的）

- **通用工具**：`getModels`、`loadModel`、`setParams`、`control`、`getCurrentState`、`applyPreset`、`advance`、`setViewOptions` —— 8 个，直接对应上面的方法。
- **模型快捷工具**：`run_<模型id>`（例如 `run_horizontal-projectile`），把"载入 + 设参数"压成一次调用，适合只允许单函数的宿主。
- **机器可读产物**：`public/agent-tools.json`（`npm run schema` 重新生成），包含 `tools` / `modelTools` / `models[]`（每模型一份入参 JSON Schema）。
- **实现同源**：`src/agent/PhysicsLab.js` 负责运行时，`src/agent/toolSchema.js` 负责 schema，两者共用 `models.json` 的同一份 `desc`，因此文档、schema、运行时不会漂移。
- **提示词建议**：把本文件第 0~10 章作为系统提示词，把 `tools`（或 `modelTools`）作为函数定义；工具返回的快照可直接回灌给模型。

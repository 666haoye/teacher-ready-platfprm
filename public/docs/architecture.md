# 项目架构

本项目使用 Vite、Three.js 和原生 JavaScript，作为高中物理课堂演示沙盒。

## 层次

- `src/core`：统一渲染器、模拟时钟、模型加载、生命周期、事件、资源释放、外部引擎适配。
- `src/models`：按主题组织的模型模块（`<topic>/<model-id>/{physics.js,index.js}`）。每个模块提供一个默认导出的 `BaseModel` 子类。
- `src/ui`：与物理无关的界面组件。`ChartPanel` 管理 Chart.js 实例，`chartSampler` 是纯数据层（可在 Node 中单测）。
- `src/data/models.json`：模型目录、教材索引、参数、教学预设、观测量、图表描述与显示开关。
- `src/utils`：通用 Three.js 渲染工具（矢量箭头、频闪点池、轨迹线、十字准星）、数值格式与参数校验。

共享资源通过 `AssetManager.acquire(key, loader)` 申请租约，调用租约的 `release()` 放弃使用。最后一个租约释放后，管理器销毁对应 GPU 资源。模型私有资源由 `ResourceTracker` 管理。

## 运行规则

整个应用只有一个 Three.js renderer 和一个动画循环。模拟时间以 1/120 秒固定步长推进；浏览器标签进入后台时自动暂停。课堂使用的物理时间与显示帧率彼此独立。

## 数据流

```
models.json ──▶ ModelRegistry（schema 校验 + glob 懒加载）
                     │
        ┌────────────┴─────────────┐
        ▼                          ▼
   App 参数面板/目录树         ChartPanel（按 charts 建图）
        │                          ▲
        ▼                          │ sample(getState())
   ModelManager ──▶ BaseModel ─────┘
        │                │
        ▼                ▼
   Engine 场景与时钟   update(dt) 同步 Three.js 对象
```

模型只负责「算出数值 + 摆好场景」，界面与曲线全部由配置消费，因此新增模型不用改 UI。

## 第三方引擎

`src/core/CollisionWorld.js` 把 cannon-es 关在一个对象里：动态 import（独立 chunk，按需下载）、
负责位置积分与相交检测、`dispose()` 时逐个 `removeBody` 并解绑事件。模型层只依赖这个抽象，
换引擎（rapier / ammo）时模型代码不需要改。

教材 PDF 留在项目资料目录，不通过 `public` 发布。`public/docs` 只放置自编说明。

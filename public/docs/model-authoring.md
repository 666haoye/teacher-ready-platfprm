# 模型开发指南

1. 在 `src/models/<topic>/<model-id>/index.js` 导出 `BaseModel` 子类。
2. 纯物理公式放到该模型的 `physics.js`，使其不依赖 DOM 或 Three.js（可在 Node 中直接单测）。
3. 在 `src/data/models.json` 添加教材引用、假设、参数、预设、观测量、显示开关和 `charts`。
4. 用 `status: "developing"` 联调；教师验收公式、符号、单位和近似条件后改为 `ready`。
5. 通过 `this.resources.track(resource)` 管理模型独有的 GPU 资源。移除场景节点不能代替调用 `dispose()`。
6. `update(dt)` 只推进模拟状态并同步自己的场景对象；公共时钟负责帧循环与统一渲染。
7. 需要图表时只写配置，不写 UI：`charts` 里的 `x` 与 `series` 必须是本模型 `observables` 声明过的键。

## 求解方式的选择

| 场景 | 做法 | 参考实现 |
| --- | --- | --- |
| 有解析解（抛体、简谐、单摆小角） | 直接按公式重算状态，不做积分累加，避免累积误差 | `horizontal-projectile`、`spring-oscillator`、`simple-pendulum` |
| 分段动力学（含摩擦临界） | 状态机 + 固定步长积分 | `inclined-plane` |
| 需要第三方引擎（碰撞检测） | 通过 `src/core/CollisionWorld.js` 适配，动态 import，冲量仍用解析解 | `central-collision` |

接入外部引擎时不要把它泄漏到模型之外：模型只持有适配器，`dispose()` 里调用适配器的
`dispose()`，引擎包必须用动态 import 保证只在该模型加载时才下载。

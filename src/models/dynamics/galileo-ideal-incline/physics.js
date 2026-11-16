/**
 * 伽利略理想斜面实验与惯性（物理内核：纯函数，不依赖 three / DOM）
 *
 * 左斜面：L₁ = h/sinθ₁，a₁ = g(sinθ₁ − μcosθ₁)，到底 v₀ = √(2a₁L₁)，t₁ = v₀/a₁
右斜面：a₂ = g(sinθ₂ + μcosθ₂)，最大路程 s₂ = v₀²/(2a₂)
回收高度 h₂ = s₂·sinθ₂；理想情形 μ=0 时 h₂ = h（与 θ₂ 无关）
摩擦损耗 W_f = μmg(L₁cosθ₁ + s₂cosθ₂)；θ₂→0 时 s₂→∞ 即惯性运动
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：height, angle1, angle2, friction, gravity */
export function parameterKeys() {
  return ['height', 'angle1', 'angle2', 'friction', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { height, angle1, angle2, friction, gravity } = p;
  const th1 = clamp(angle1, 5, 80) * Math.PI / 180;
  const th2 = clamp(angle2, 1, 80) * Math.PI / 180;
  const sn1 = Math.sin(th1), cs1 = Math.cos(th1);
  const sn2 = Math.sin(th2), cs2 = Math.cos(th2);
  const L1 = height / Math.max(sn1, 1e-6);
  const a1 = Math.max(0, gravity * (sn1 - friction * cs1));
  const v0 = Math.sqrt(2 * a1 * L1);
  const t1 = v0 / Math.max(a1, 1e-6);
  const a2 = Math.max(gravity * (sn2 + friction * cs2), 1e-6);
  const s2 = v0 * v0 / (2 * a2);
  const h2 = s2 * sn2;
  const energyLoss = friction * gravity * (cs1 * L1 + cs2 * s2);
  let x, y, v, phase;
  if (tc <= t1) {
    const d = 0.5 * a1 * tc * tc;
    x = (d - L1) * cs1;
    y = (L1 - d) * sn1;
    v = a1 * tc;
    phase = 0;
  } else {
    const dt = tc - t1;
    const d = Math.max(0, v0 * dt - 0.5 * a2 * dt * dt);
    x = d * cs2;
    y = d * sn2;
    v = Math.max(0, v0 - a2 * dt);
    phase = 1;
  }
  return { x, y, speed: v, heightNow: y, maxHeight: height,
    travelDistance: L1 + Math.abs(x), energyLoss,
    reachedHeight: h2, bottomSpeed: v0, phase,
    angle2Now: angle2 };
}

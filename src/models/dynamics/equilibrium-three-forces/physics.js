/**
 * 共点力的平衡与拉密定理（物理内核：纯函数，不依赖 three / DOM）
 *
 * 水平：T_A·sinα = T_B·sinβ
竖直：T_A·cosα + T_B·cosβ = W = mg
联立 / 拉密定理：T_A = W·sinβ/sin(α+β)，T_B = W·sinα/sin(α+β)
即 T_A/sinβ = T_B/sinα = W/sin(α+β)
ΣF_x = −T_A sinα + T_B sinβ = 0；ΣF_y = T_A cosα + T_B cosβ − W = 0
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：weight, angleA, angleB, rotation, gravity */
export function parameterKeys() {
  return ['weight', 'angleA', 'angleB', 'rotation', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { weight, angleA, angleB, rotation, gravity } = p;
  const alpha = clamp(angleA, 1, 89) * Math.PI / 180;
  const beta = clamp(angleB + rotation * Math.min(1, tc / 8), 1, 89) * Math.PI / 180;
  const denom = Math.sin(alpha + beta);
  const sgn = denom >= 0 ? 1 : -1;
  const safeDenom = sgn * Math.max(Math.abs(denom), 1e-6);
  const TA = weight * Math.sin(beta) / safeDenom;
  const TB = weight * Math.sin(alpha) / safeDenom;
  const sumX = -TA * Math.sin(alpha) + TB * Math.sin(beta);
  const sumY = TA * Math.cos(alpha) + TB * Math.cos(beta) - weight;
  return {
    alphaNow: alpha * 180 / Math.PI, betaNow: beta * 180 / Math.PI,
    tensionA: TA, tensionB: TB, sumX, sumY,
    resultant: Math.hypot(sumX, sumY),
    lamiRatio: TA / Math.max(Math.sin(beta), 1e-6),
    weight, massEquivalent: weight / Math.max(gravity, 1e-6),
  };
}

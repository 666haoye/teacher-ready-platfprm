/**
 * 力的合成与分解（提水桶 / 吊灯）（物理内核：纯函数，不依赖 three / DOM）
 *
 * 两等大拉力 F、夹角 θ：合力 R = 2F·cos(θ/2)（沿角平分线）
正交分解：F_x = F·sin(θ/2)，F_y = F·cos(θ/2)；两水平分量等大反向
平衡条件：2F·cos(θ/2) = mg  →  F_req = mg/(2cos(θ/2))
不平衡量 = R − mg
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：force, angle, mass, gravity */
export function parameterKeys() {
  return ['force', 'angle', 'mass', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { force, angle, mass, gravity } = p;
  const theta = clamp(angle * (0.25 + 0.75 * Math.min(1, tc / 8)), 5, 175) * Math.PI / 180;
  const half = theta / 2;
  const ch = Math.cos(half);
  const sh = Math.sin(half);
  const W = mass * gravity;
  const resultant = 2 * force * ch;
  const needed = W / (2 * Math.max(ch, 1e-6));
  return {
    thetaNow: theta * 180 / Math.PI, resultant,
    horizontal: force * sh, vertical: force * ch,
    neededForce: needed, imbalance: resultant - W,
    tensionEach: force, weight: W, cosHalf: ch,
    forceRatio: needed / Math.max(force, 1e-6),
  };
}

/**
 * 汽车爬坡与额定功率（物理内核：纯函数，不依赖 three / DOM）
 *
 * F阻=mg(sinθ+μcosθ)；P=F牵·v；v匀=P/F阻；a=(P/v−F阻)/m；η=P有用/P额定
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：power, slopeAngle, mass, friction */
export function parameterKeys() {
  return ['power', 'slopeAngle', 'mass', 'friction'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { power, slopeAngle, mass, friction } = p;
  const G = 9.8, th = slopeAngle * Math.PI / 180, m = Math.max(mass, 1e-6);
  const Fres = m * G * (Math.sin(th) + friction * Math.cos(th));
  const vCruise = power / Math.max(Fres, 1e-6);
  const v = Math.max(0.5, vCruise * (0.15 + 0.85 * Math.min(1, tc / 8)));
  const Ftrac = power / Math.max(v, 1e-6);
  const Pout = Fres * v;
  return { velocity: v, traction: Ftrac, resistance: Fres,
    acceleration: (Ftrac - Fres) / m, cruiseSpeed: vCruise,
    powerOutput: Pout, efficiency: Math.min(1, Pout / Math.max(power, 1e-6)),
    kinetic: 0.5 * m * v * v, slopeHeight: v * tc * Math.sin(th), powerNow: power };
}

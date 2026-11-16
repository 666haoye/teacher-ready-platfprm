/**
 * 探究加速度与力、质量的关系（物理内核：纯函数，不依赖 three / DOM）
 *
 * 牛顿第二定律：a = (F_net)/m = (F − μmg)/m = F/m − μg
固定 m 扫 F：a–F 为直线，斜率 1/m，横轴截距 μmg
固定 F 扫 m：a = F/m − μg，a–m 为双曲线，a–(1/m) 才是直线
合力 F_net = F − μmg；瞬时 v = a·t，x = ½a·t²
 *
 * 单位一律 SI；角度参数以度传入，内部转弧度；Y 轴竖直向上。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** 参数键（供配置审计扫描）：force, mass, friction, gravity, mode */
export function parameterKeys() {
  return ['force', 'mass', 'friction', 'gravity', 'mode'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { force, mass, friction, gravity, mode } = p;
  const u = Math.min(1, tc / 10);
  const sweepMass = mode >= 0.5;
  const Fnow = sweepMass ? force : 1 + Math.max(0, force - 1) * u;
  const mnow = sweepMass ? 0.5 + Math.max(0, mass - 0.5) * u * 1.6 : mass;
  const m = Math.max(mnow, 1e-6);
  const Ff = friction * m * gravity;
  const a = Math.max(0, (Fnow - Ff) / m);
  return {
    scanValue: sweepMass ? mnow : Fnow,
    acceleration: a, velocity: a * tc,
    displacement: 0.5 * a * tc * tc,
    netForce: Fnow - Ff, frictionForce: Ff,
    slope: 1 / m, ratio: Fnow / m,
    currentMass: m, currentForce: Fnow,
    mode: sweepMass ? 1 : 0,
  };
}

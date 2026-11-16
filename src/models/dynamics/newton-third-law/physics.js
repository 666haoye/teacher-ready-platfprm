/**
 * 作用力与反作用力（牛顿第三定律）（物理内核：纯函数，不依赖 three / DOM）
 *
 * 滑动时两物体的加速度相等，由整体与 B 的受力分别求 a 和接触力 N。
 * 静止时取受推物体 A 的静摩擦优先承担外力，超过 A 上限的部分由 B 承担。
 * 两物体的静、动摩擦因数均取 μ。接触力始终在两物体上等大反向。
 */

/** 参数键（供配置审计扫描）：force, massA, massB, friction, gravity */
export function parameterKeys() {
  return ['force', 'massA', 'massB', 'friction', 'gravity'];
}

/** 时刻 t（秒）的完整状态；返回对象中的键即模型的全部观测量。 */
export function stateAt(t, p) {
  const tc = Math.max(0, Number.isFinite(t) ? t : 0);
  const { force, massA, massB, friction, gravity } = p;
  const mA = Math.max(massA, 1e-6);
  const mB = Math.max(massB, 1e-6);
  const M = mA + mB;
  const frictionA = friction * gravity * mA;
  const frictionB = friction * gravity * mB;
  const a = Math.max(0, (force - frictionA - frictionB) / M);
  const contactForce = a > 0 ? mB * a + frictionB : Math.max(0, force - frictionA);
  return {
    contactForce,
    actionReactionDiff: 0,
    accelA: a, accelB: a,
    netA: mA * a, netB: mB * a,
    velocity: a * tc, displacement: 0.5 * a * tc * tc,
    externalForce: force, totalMass: M,
  };
}

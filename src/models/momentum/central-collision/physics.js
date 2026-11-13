/**
 * 两球对心碰撞的解析参考（纯函数）。
 *
 * 一维完全弹性 / 非弹性碰撞的两条基本规律：
 *   1. 动量守恒：m₁u₁ + m₂u₂ = m₁v₁ + m₂v₂
 *   2. 恢复系数：e = (v₂ − v₁) / (u₁ − u₂)
 * 联立解得：
 *   v₁ = [m₁u₁ + m₂u₂ − e·m₂(u₁ − u₂)] / (m₁ + m₂)
 *   v₂ = [m₁u₁ + m₂u₂ + e·m₁(u₁ − u₂)] / (m₁ + m₂)
 *
 * 引擎（cannon-es）只负责积分与相交检测，冲量按这两个式子施加，
 * 因此界面上的数值与教材公式逐位对应。
 */

export function momentumOf(mass, velocity) {
  return mass * velocity;
}

export function kineticEnergyOf(mass, velocity) {
  return 0.5 * mass * velocity * velocity;
}

/** 碰撞后的两球速度（解析解） */
export function collisionAfter(massA, speedA, massB, speedB, restitution) {
  const total = massA + massB;
  const relative = speedA - speedB;
  return {
    vA: (massA * speedA + massB * speedB - restitution * massB * relative) / total,
    vB: (massA * speedA + massB * speedB + restitution * massA * relative) / total,
  };
}

/** 碰撞前的接近速度 u₁ − u₂ */
export function approachSpeed(speedA, speedB) {
  return speedA - speedB;
}

/** 碰撞后的分离速度 v₂ − v₁，应等于 e × 接近速度 */
export function separationSpeed(vA, vB) {
  return vB - vA;
}

/** 动能损失（e = 1 时为 0） */
export function kineticLoss(massA, speedA, massB, speedB, restitution) {
  const { vA, vB } = collisionAfter(massA, speedA, massB, speedB, restitution);
  const before = kineticEnergyOf(massA, speedA) + kineticEnergyOf(massB, speedB);
  const after = kineticEnergyOf(massA, vA) + kineticEnergyOf(massB, vB);
  return before - after;
}

/** 完全非弹性碰撞的共同速度（e = 0 的退化情形，用于界面提示） */
export function commonVelocity(massA, speedA, massB, speedB) {
  return (massA * speedA + massB * speedB) / (massA + massB);
}
